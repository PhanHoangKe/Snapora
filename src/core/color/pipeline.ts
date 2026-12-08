import { clamp, clamp01, hslToRgb } from '../math';
import type { PhotoAdjustment } from '../types';
import { getPreset } from './presets';
import type { FilmPreset } from './types';

/**
 * Nội suy đơn điệu bậc ba (Fritsch–Carlson).
 *
 * Đường cong tông phải đơn điệu để không tạo vòng xoáy tông (tone reversal) và
 * không gây banding. Nội suy tuyến tính thì rẻ nhưng lộ banding trên gradient trời.
 */
function monotoneCubic(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const x0 = xs[i] ?? 0;
    const x1 = xs[i + 1] ?? 1;
    const y0 = ys[i] ?? 0;
    const y1 = ys[i + 1] ?? 1;
    slopes.push((y1 - y0) / (x1 - x0));
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = slopes[0] ?? 0;
  m[n - 1] = slopes[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i += 1) {
    const prev = slopes[i - 1] ?? 0;
    const next = slopes[i] ?? 0;
    if (prev * next <= 0) {
      m[i] = 0;
    } else {
      const avg = (prev + next) / 2;
      const alpha = avg / (3 * prev);
      const beta = avg / (3 * next);
      const magnitude = alpha * alpha + beta * beta;
      m[i] = magnitude > 1 ? avg / Math.sqrt(magnitude) : avg;
    }
  }

  return (x: number): number => {
    if (x <= (xs[0] ?? 0)) return ys[0] ?? 0;
    if (x >= (xs[n - 1] ?? 1)) return ys[n - 1] ?? 1;
    let i = 0;
    while (i < n - 2 && x > (xs[i + 1] ?? 1)) i += 1;
    const x0 = xs[i] ?? 0;
    const x1 = xs[i + 1] ?? 1;
    const y0 = ys[i] ?? 0;
    const y1 = ys[i + 1] ?? 1;
    const h = x1 - x0;
    const t = (x - x0) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * y0 + h10 * h * (m[i] ?? 0) + h01 * y1 + h11 * h * (m[i + 1] ?? 0);
  };
}

/** Bộ lọc đã biên dịch: LUT 256 mục cho từng kênh + tham số xử lý theo điểm ảnh. */
export interface CompiledFilter {
  lutR: Uint8ClampedArray;
  lutG: Uint8ClampedArray;
  lutB: Uint8ClampedArray;
  saturation: number;
  grain: number;
  vignette: number;
  shadowTint: readonly [number, number, number] | null;
  shadowStrength: number;
  highlightTint: readonly [number, number, number] | null;
  highlightStrength: number;
  /** True khi bộ lọc không làm thay đổi bất kỳ điểm ảnh nào. */
  neutral: boolean;
  /** Khoá cache — hai bộ lọc cùng khoá cho ra kết quả giống hệt nhau. */
  key: string;
}

function isIdentityLut(lut: Uint8ClampedArray): boolean {
  for (let i = 0; i < 256; i += 1) {
    if (lut[i] !== i) return false;
  }
  return true;
}

export interface FilterInputs {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  curve: { shadows: number; mids: number; highlights: number };
  lift: readonly [number, number, number];
  gain: readonly [number, number, number];
  fade: number;
  grain: number;
  vignette: number;
  shadowTint: { hue: number; strength: number };
  highlightTint: { hue: number; strength: number };
}

/** Gộp preset với điều chỉnh của người dùng thành một bộ tham số duy nhất. */
export function mergeInputs(preset: FilmPreset, adjustment?: PhotoAdjustment | null): FilterInputs {
  const adj = adjustment;
  return {
    exposure: clamp(preset.exposure + (adj?.brightness ?? 0) * 1.5, -2.5, 2.5),
    contrast: clamp(preset.contrast + (adj?.contrast ?? 0), -0.95, 0.95),
    saturation: clamp(preset.saturation * (1 + (adj?.saturation ?? 0)), 0, 2.5),
    temperature: clamp(preset.temperature + (adj?.temperature ?? 0), -1, 1),
    tint: clamp(preset.tint, -1, 1),
    curve: preset.curve,
    lift: preset.lift,
    gain: preset.gain,
    fade: clamp(preset.fade + (adj?.fade ?? 0), 0, 0.9),
    grain: clamp(preset.grain + (adj?.grain ?? 0), 0, 1),
    vignette: preset.vignette,
    shadowTint: preset.shadowTint,
    highlightTint: preset.highlightTint,
  };
}

function buildChannelLut(inputs: FilterInputs, channel: 0 | 1 | 2): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);

  const curveFn = monotoneCubic(
    [0, 0.22, 0.5, 0.78, 1],
    [
      0,
      clamp01(0.22 + inputs.curve.shadows * 0.1),
      clamp01(0.5 + inputs.curve.mids * 0.075),
      clamp01(0.78 + inputs.curve.highlights * 0.09),
      1,
    ],
  );

  const exposureGain = Math.pow(2, inputs.exposure);
  const contrastK = 1 + inputs.contrast;
  const fadeOffset = inputs.fade * 0.14;
  const lift = inputs.lift[channel];
  const gain = inputs.gain[channel];

  // Nhiệt độ & sắc thái màu: quy về hệ số kênh để giữ chi phí xử lý ở mức một phép nhân.
  let channelGain = 1;
  if (channel === 0) channelGain = 1 + inputs.temperature * 0.16 + inputs.tint * 0.05;
  else if (channel === 2) channelGain = 1 - inputs.temperature * 0.15 + inputs.tint * 0.05;
  else channelGain = 1 - Math.abs(inputs.temperature) * 0.015 - inputs.tint * 0.11;

  for (let v = 0; v < 256; v += 1) {
    let x = v / 255;
    x = clamp01(x * exposureGain);
    x = clamp01((x - 0.5) * contrastK + 0.5);
    x = clamp01(curveFn(x));
    x = fadeOffset + x * (1 - fadeOffset);
    x = x * gain + lift * (1 - x);
    x = x * channelGain;
    lut[v] = Math.round(clamp01(x) * 255);
  }

  return lut;
}

function tintVector(setting: { hue: number; strength: number }): readonly [number, number, number] | null {
  if (setting.strength <= 0.001) return null;
  const rgb = hslToRgb(setting.hue, 0.72, 0.5);
  return [rgb.r, rgb.g, rgb.b];
}

const cache = new Map<string, CompiledFilter>();
const CACHE_LIMIT = 96;

/** Biên dịch preset + điều chỉnh thành bộ lọc dùng được ngay. Có cache theo tham số. */
export function compileFilter(
  preset: FilmPreset,
  adjustment?: PhotoAdjustment | null,
): CompiledFilter {
  const inputs = mergeInputs(preset, adjustment);
  const key = [
    preset.id,
    inputs.exposure.toFixed(4),
    inputs.contrast.toFixed(4),
    inputs.saturation.toFixed(4),
    inputs.temperature.toFixed(4),
    inputs.fade.toFixed(4),
    inputs.grain.toFixed(4),
  ].join('|');

  const cached = cache.get(key);
  if (cached) return cached;

  const lutR = buildChannelLut(inputs, 0);
  const lutG = buildChannelLut(inputs, 1);
  const lutB = buildChannelLut(inputs, 2);
  const shadowTint = tintVector(inputs.shadowTint);
  const highlightTint = tintVector(inputs.highlightTint);

  const neutral =
    isIdentityLut(lutR) &&
    isIdentityLut(lutG) &&
    isIdentityLut(lutB) &&
    Math.abs(inputs.saturation - 1) < 0.002 &&
    inputs.grain < 0.002 &&
    inputs.vignette < 0.002 &&
    shadowTint === null &&
    highlightTint === null;

  const compiled: CompiledFilter = {
    lutR,
    lutG,
    lutB,
    saturation: inputs.saturation,
    grain: inputs.grain,
    vignette: inputs.vignette,
    shadowTint,
    shadowStrength: inputs.shadowTint.strength * 0.22,
    highlightTint,
    highlightStrength: inputs.highlightTint.strength * 0.22,
    neutral,
    key,
  };

  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, compiled);

  return compiled;
}

export function compileFilterById(
  filterId: string,
  adjustment?: PhotoAdjustment | null,
): CompiledFilter {
  return compileFilter(getPreset(filterId), adjustment);
}

/** Xoá cache — dùng trong test hoặc khi hot-reload preset. */