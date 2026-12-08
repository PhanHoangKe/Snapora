import { describe, expect, it } from 'vitest';
import {
  applyHarmonization,
  contactShadowColour,
  hexToRgb,
  IDENTITY_PLAN,
  measureSubject,
  planHarmonization,
} from './harmonize';

const DARK_SCENE = { wall: '#2a2622', glow: '#5d4f3f', floor: '#191614' };
const LIGHT_SCENE = { wall: '#d8d2c4', glow: '#f2ede2', floor: '#b9b2a2' };

/** Ảnh một màu, alpha đồng nhất. */
function solid(width: number, height: number, r: number, g: number, b: number, alpha: number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Float32Array(width * height).fill(alpha);
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    rgba[offset] = r;
    rgba[offset + 1] = g;
    rgba[offset + 2] = b;
    rgba[offset + 3] = 255;
  }
  return { rgba, alpha: mask };
}

function meanLuma(rgba: Uint8ClampedArray, width: number, height: number): number {
  let sum = 0;
  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    sum +=
      0.2126 * (rgba[offset] as number) +
      0.7152 * (rgba[offset + 1] as number) +
      0.0722 * (rgba[offset + 2] as number);
  }
  return sum / (width * height) / 255;
}

/** Tông của một khối màu đồng nhất — dùng cho các phép so sánh kế hoạch. */
function toneOf(r: number, g: number, b: number) {
  const { rgba, alpha } = solid(16, 16, r, g, b, 1);
  const tone = measureSubject(rgba, alpha, 16, 16);
  if (!tone) throw new Error('không đo được tông tổng hợp');
  return tone;
}

describe('đọc mã màu', () => {
  it('đọc được dạng đầy đủ và dạng ba ký tự', () => {
    expect(hexToRgb('#2a2622')).toEqual({ r: 42, g: 38, b: 34 });
    expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('màu hỏng trả về xám thay vì NaN', () => {
    expect(hexToRgb('không-phải-màu')).toEqual({ r: 128, g: 128, b: 128 });
  });
});

describe('đo tông chủ thể', () => {
  it('bỏ qua vùng trong suốt', () => {
    const width = 16;
    const height = 16;
    const { rgba, alpha } = solid(width, height, 200, 200, 200, 1);
    // Nửa trái là nền: màu cực đại nhưng alpha 0, không được tham gia phép đo.
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width / 2; x += 1) {
        const offset = (y * width + x) * 4;
        rgba[offset] = 255;
        rgba[offset + 1] = 255;
        rgba[offset + 2] = 255;
        alpha[y * width + x] = 0;
      }
    }
    const tone = measureSubject(rgba, alpha, width, height);
    expect(tone).not.toBeNull();
    expect(tone?.r).toBeCloseTo(200 / 255, 2);
    expect(tone?.samples).toBe(width * height / 2);
  });

  it('không đo được khi không có vùng chắc chắn', () => {
    const { rgba, alpha } = solid(8, 8, 100, 100, 100, 0.4);
    expect(measureSubject(rgba, alpha, 8, 8)).toBeNull();
  });
});

describe('kế hoạch hiệu chỉnh', () => {
  it('độ mạnh 0 là tắt hẳn', () => {
    const { rgba, alpha } = solid(8, 8, 240, 240, 240, 1);
    const tone = measureSubject(rgba, alpha, 8, 8);
    const plan = planHarmonization(tone, DARK_SCENE, 0);
    expect(plan).toEqual(IDENTITY_PLAN);
  });

  it('người sáng trên phông tối bị kéo tối, người tối trên phông sáng được kéo sáng', () => {
    const bright = toneOf(240, 236, 232);
    const dark = toneOf(30, 32, 36);

    const onDark = planHarmonization(bright, DARK_SCENE, 1);
    const onLight = planHarmonization(dark, LIGHT_SCENE, 1);

    expect(onDark.gains[1]).toBeLessThan(0.85);
    expect(onLight.gains[1]).toBeGreaterThan(1.2);
  });

  it('gradient và pha màu tắt khi độ mạnh bằng 0, tăng theo độ mạnh', () => {
    const tone = toneOf(120, 120, 120);
    const weak = planHarmonization(tone, DARK_SCENE, 0.25);
    const strong = planHarmonization(tone, DARK_SCENE, 1);
    expect(weak.gradient).toBeGreaterThan(0);
    expect(strong.gradient).toBeGreaterThan(weak.gradient);
    expect(strong.tint).toBeGreaterThan(weak.tint);
  });
});

describe('áp hiệu chỉnh', () => {
  it('kế hoạch trung tính không đổi điểm ảnh nào', () => {
    const width = 8;
    const height = 8;
    const { rgba, alpha } = solid(width, height, 77, 88, 99, 1);
    const before = Array.from(rgba);
    applyHarmonization(rgba, alpha, width, height, IDENTITY_PLAN);
    expect(Array.from(rgba)).toEqual(before);
  });

  it('kéo độ sáng của người về phía bối cảnh tối', () => {
    const width = 16;
    const height = 16;
    const { rgba, alpha } = solid(width, height, 235, 232, 228, 1);
    const tone = measureSubject(rgba, alpha, width, height);
    const before = meanLuma(rgba, width, height);
    applyHarmonization(rgba, alpha, width, height, planHarmonization(tone, DARK_SCENE, 1));
    const after = meanLuma(rgba, width, height);
    expect(after).toBeLessThan(before * 0.85);
  });

  it('không sửa điểm trong suốt hoàn toàn', () => {
    const width = 8;
    const height = 8;
    const { rgba, alpha } = solid(width, height, 200, 200, 200, 1);
    const offset = (0 * width + 0) * 4;
    rgba[offset] = 10;
    rgba[offset + 1] = 20;
    rgba[offset + 2] = 30;
    alpha[0] = 0;
    const tone = measureSubject(rgba, alpha, width, height);
    applyHarmonization(rgba, alpha, width, height, planHarmonization(tone, DARK_SCENE, 1));
    expect(rgba[offset]).toBe(10);
    expect(rgba[offset + 1]).toBe(20);
    expect(rgba[offset + 2]).toBe(30);
  });

  it('đèn phía trên làm hàng trên sáng hơn hàng dưới', () => {
    const width = 8;
    const height = 8;
    const { rgba, alpha } = solid(width, height, 150, 150, 150, 1);
    const plan = { ...IDENTITY_PLAN, gradient: 0.12 };
    applyHarmonization(rgba, alpha, width, height, plan);
    const top = rgba[2] as number;
    const bottom = rgba[(height - 1) * width * 4 + 2] as number;
    expect(top).toBeGreaterThan(bottom + 15);
  });
});

describe('màu bóng đổ', () => {
  it('lấy từ màu sàn của bối cảnh, không phải màu cố định', () => {
    const warm = contactShadowColour(DARK_SCENE);
    const pale = contactShadowColour(LIGHT_SCENE);
    expect(warm).toMatch(/^rgba\(\d+,\d+,\d+,0\.5\)$/);
    expect(warm).not.toBe(pale);
  });
});

describe('hiệu chỉnh không được làm cháy mặt', () => {
  /**
   * Người mặc áo khoác đen, mặt sáng — đúng ca đã hỏng trên ảnh nhóm thật.
   *
   * Trung bình cả silhouette bị bộ quần áo kéo xuống 0,25 trong khi mặt ở 0,49,
   * nên bộ hiệu chỉnh tưởng người này thiếu sáng và đẩy lên 32 %. Đo trên ảnh
   * ghép thật: độ sáng mặt 124,9 → 166,8 và điểm sáng nhất chạm 255, tức là mất
   * chi tiết da. Bài này khoá lại cả hai điều: mặt không được đẩy quá tay, và
   * không điểm nào được chạm trần.
   */
  function darkCoatSubject(width = 48, height = 48) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    const alpha = new Float32Array(width * height).fill(1);
    const skin: number[] = [];
    for (let index = 0; index < width * height; index += 1) {
      // Chỉ 1/12 số điểm là da sáng. Tỉ lệ này khiến trung bình cả silhouette
      // rơi xuống 0,15 — dưới độ sáng mục tiêu của bối cảnh tối (0,285) — nên
      // bộ hiệu chỉnh đẩy phơi sáng lên hết mức, đúng như ca thật.
      const isSkin = index % 12 === 0;
      if (isSkin) skin.push(index);
      const [r, g, b] = isSkin ? [215, 212, 208] : [24, 22, 20];
      const offset = index * 4;
      rgba[offset] = r;
      rgba[offset + 1] = g;
      rgba[offset + 2] = b;
      rgba[offset + 3] = 255;
    }
    return { rgba, alpha, skin, width, height };
  }

  function skinStats(rgba: Uint8ClampedArray, skin: number[]) {
    let sum = 0;
    let max = 0;
    for (const index of skin) {
      const offset = index * 4;
      const luma =
        0.2126 * (rgba[offset] as number) +
        0.7152 * (rgba[offset + 1] as number) +
        0.0722 * (rgba[offset + 2] as number);
      sum += luma;
      if (luma > max) max = luma;
    }
    return { mean: sum / skin.length, max };
  }

  it('áo tối không kéo mặt lên quá 15 % và không điểm nào chạm trần', () => {
    const { rgba, alpha, skin, width, height } = darkCoatSubject();
    const before = skinStats(rgba, skin);
    const tone = measureSubject(rgba, alpha, width, height);
    expect(tone).not.toBeNull();
    applyHarmonization(rgba, alpha, width, height, planHarmonization(tone, DARK_SCENE, 1));
    const after = skinStats(rgba, skin);

    // Đo được: trước 212,3 → sau 234,0 (×1,10) khi có trần; không có trần thì
    // cả hai đều chạm 255.
    expect(after.mean).toBeLessThan(before.mean * 1.15);
    expect(after.max).toBeLessThan(245);
  });

  it('trần điểm sáng chặn đúng chỗ, không cần thống kê ánh sáng riêng', () => {
    const { rgba, alpha, width, height } = darkCoatSubject();
    const tone = measureSubject(rgba, alpha, width, height);
    if (!tone) throw new Error('không đo được tông');
    // Điểm sáng nhất phải nằm trên độ sáng trung bình — nếu không thì trần
    // điểm sáng chẳng có gì để chặn và bài kiểm trên sẽ vô nghĩa.
    expect(tone.highlight).toBeGreaterThan(tone.luma * 1.5);
    const plan = planHarmonization(tone, DARK_SCENE, 1);
    // Kế hoạch bị kéo về gần "không làm gì" thay vì đẩy mặt tới trần.
    expect(plan.gains[1]).toBeLessThan(1.3);
  });
});
