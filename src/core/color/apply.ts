import { AppError } from '../errors';
import { hash2d, luma709, smoothstep } from '../math';
import type { CompiledFilter } from './pipeline';

export interface FilterOptions {
  /** Seed cho nhiễu hạt. Cố định để preview và export cho ra hạt giống nhau. */
  seed?: number;
  /** Bỏ qua nhiễu hạt & tối góc (dùng khi cần tốc độ cho preview trực tiếp). */
  skipAtmosphere?: boolean;
}

/**
 * Áp bộ lọc lên ImageData tại chỗ.
 *
 * Đây là hiện thực duy nhất của pipeline màu: preview và export đều đi qua hàm này,
 * nên ảnh xem trước và ảnh xuất không thể lệch màu.
 */
export function applyFilterToImageData(
  data: ImageData,
  filter: CompiledFilter,
  options: FilterOptions = {},
): void {
  const { width: w, height: h } = data;
  if (w === 0 || h === 0) return;

  const px = data.data;
  const { lutR, lutG, lutB } = filter;

  const saturation = filter.saturation;
  const satOn = Math.abs(saturation - 1) > 0.002;

  const grainAmount = options.skipAtmosphere ? 0 : filter.grain * 40;
  const grainOn = grainAmount > 0.4;
  const seed = options.seed ?? 11;

  const vignette = options.skipAtmosphere ? 0 : filter.vignette;
  const vignetteOn = vignette > 0.002;

  const shadow = filter.shadowTint;
  const highlight = filter.highlightTint;
  const shadowOn = shadow !== null && filter.shadowStrength > 0.002;
  const highlightOn = highlight !== null && filter.highlightStrength > 0.002;
  const shadowStrength = filter.shadowStrength;
  const highlightStrength = filter.highlightStrength;

  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const diag = Math.hypot(cx, cy) || 1;
  const invDiag = 1 / diag;

  const stR = shadow ? shadow[0] : 0;
  const stG = shadow ? shadow[1] : 0;
  const stB = shadow ? shadow[2] : 0;
  const hiR = highlight ? highlight[0] : 0;
  const hiG = highlight ? highlight[1] : 0;
  const hiB = highlight ? highlight[2] : 0;

  for (let y = 0; y < h; y += 1) {
    let vignetteRow = 0;
    if (vignetteOn) {
      const dy = (y - cy) * invDiag;
      vignetteRow = dy * dy;
    }

    let p = y * w * 4;
    for (let x = 0; x < w; x += 1) {
      const r0 = px[p] ?? 0;
      const g0 = px[p + 1] ?? 0;
      const b0 = px[p + 2] ?? 0;

      let r = lutR[r0] ?? r0;
      let g = lutG[g0] ?? g0;
      let b = lutB[b0] ?? b0;

      let luma = luma709(r, g, b);

      if (satOn) {
        r = luma + (r - luma) * saturation;
        g = luma + (g - luma) * saturation;
        b = luma + (b - luma) * saturation;
      }

      if (shadowOn || highlightOn) {
        const ln = luma * 0.00392156862745098;
        if (shadowOn) {
          const weight = 1 - smoothstep(0, 0.58, ln);
          if (weight > 0) {
            const amount = weight * shadowStrength;
            r += stR * amount;
            g += stG * amount;
            b += stB * amount;
          }
        }
        if (highlightOn) {
          const weight = smoothstep(0.42, 1, ln);
          if (weight > 0) {
            const amount = weight * highlightStrength;
            r += hiR * amount;
            g += hiG * amount;
            b += hiB * amount;
          }
        }
      }

      if (grainOn) {
        const noise = hash2d(x, y, seed) - 0.5;
        const shade = 1 - (luma * 0.00392156862745098) * 0.55;
        const delta = noise * grainAmount * shade;
        r += delta;
        g += delta;
        b += delta;
      }

      if (vignetteOn) {
        const dx = (x - cx) * invDiag;
        const d = Math.sqrt(dx * dx + vignetteRow);
        const factor = 1 - vignette * 0.75 * smoothstep(0.42, 1.02, d);
        r *= factor;
        g *= factor;
        b *= factor;
      }

      px[p] = r < 0 ? 0 : r > 255 ? 255 : r;
      px[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      px[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      p += 4;
    }
  }
}

/** Tạo canvas 2D với kích thước cho trước. */
export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function get2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new AppError('error.canvasUnavailable');
  return ctx;
}

/**
 * Vẽ nguồn ảnh vào canvas đích rồi áp bộ lọc.
 * Trả về canvas đích để tái sử dụng.
 */
export function renderFiltered(
  source: CanvasImageSource,
  target: HTMLCanvasElement,
  filter: CompiledFilter,
  options: FilterOptions = {},
): HTMLCanvasElement {
  const ctx = get2d(target);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(source, 0, 0, target.width, target.height);

  const imageData = ctx.getImageData(0, 0, target.width, target.height);
  applyFilterToImageData(imageData, filter, options);
  ctx.putImageData(imageData, 0, 0);
  return target;
}

/** Bộ lọc có làm thay đổi điểm ảnh hay không (dùng để bỏ qua bước xử lý). */