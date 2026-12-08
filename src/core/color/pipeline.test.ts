import { describe, expect, it } from 'vitest';
import { applyFilterToImageData } from './apply';
import { compileFilter, compileFilterById, mergeInputs } from './pipeline';
import { FILM_PRESETS, getPreset } from './presets';

function makeImage(width: number, height: number, fill: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fill(x, y);
      const p = (y * width + x) * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }
  return { width, height, data } as unknown as ImageData;
}

describe('color pipeline', () => {
  it('preset Original là hoàn toàn trung tính', () => {
    const filter = compileFilterById('original');
    expect(filter.neutral).toBe(true);
    for (let i = 0; i < 256; i += 1) {
      expect(filter.lutR[i]).toBe(i);
      expect(filter.lutG[i]).toBe(i);
      expect(filter.lutB[i]).toBe(i);
    }
  });

  it('không làm thay đổi điểm ảnh khi bộ lọc trung tính', () => {
    const image = makeImage(16, 16, (x, y) => [x * 16, y * 16, (x + y) * 8]);
    const before = Uint8ClampedArray.from(image.data);
    applyFilterToImageData(image, compileFilterById('original'));
    expect(Array.from(image.data)).toEqual(Array.from(before));
  });

  it('mọi preset đều tạo LUT đơn điệu không giảm', () => {
    for (const preset of FILM_PRESETS) {
      const filter = compileFilter(preset);
      for (const lut of [filter.lutR, filter.lutG, filter.lutB]) {
        for (let i = 1; i < 256; i += 1) {
          expect(lut[i] ?? 0).toBeGreaterThanOrEqual(lut[i - 1] ?? 0);
        }
      }
    }
  });

  it('preset đen trắng cho ra ba kênh bằng nhau', () => {
    const image = makeImage(8, 8, (x) => [40 + x * 20, 120, 220 - x * 10]);
    applyFilterToImageData(image, compileFilterById('mono'));
    for (let p = 0; p < image.data.length; p += 4) {
      const r = image.data[p] ?? 0;
      const g = image.data[p + 1] ?? 0;
      const b = image.data[p + 2] ?? 0;
      // Cho phép lệch nhỏ do split toning ở vùng tối/sáng.
      expect(Math.abs(r - g)).toBeLessThanOrEqual(14);
      expect(Math.abs(g - b)).toBeLessThanOrEqual(14);
    }
  });

  it('nhiễu hạt là tất định giữa hai lần render', () => {
    const a = makeImage(32, 32, () => [128, 128, 128]);
    const b = makeImage(32, 32, () => [128, 128, 128]);
    const filter = compileFilter(getPreset('disposable'));
    applyFilterToImageData(a, filter, { seed: 5 });
    applyFilterToImageData(b, filter, { seed: 5 });
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
  });

  it('nhiễu hạt khác seed cho kết quả khác', () => {
    const a = makeImage(32, 32, () => [128, 128, 128]);
    const b = makeImage(32, 32, () => [128, 128, 128]);
    const filter = compileFilter(getPreset('disposable'));
    applyFilterToImageData(a, filter, { seed: 5 });
    applyFilterToImageData(b, filter, { seed: 6 });
    expect(Array.from(a.data)).not.toEqual(Array.from(b.data));
  });

  it('điều chỉnh độ sáng làm ảnh sáng hơn một cách đơn điệu', () => {
    const base = compileFilterById('original');
    const brighter = compileFilterById('original', {
      brightness: 0.4,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      fade: 0,
      grain: 0,
    });
    expect(brighter.lutG[128] ?? 0).toBeGreaterThan(base.lutG[128] ?? 0);
  });

  it('gộp điều chỉnh giữ nguyên giá trị gốc khi điều chỉnh bằng 0', () => {
    const preset = getPreset('cinema');
    const merged = mergeInputs(preset, {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      fade: 0,
      grain: 0,
    });
    expect(merged.exposure).toBeCloseTo(preset.exposure, 6);
    expect(merged.saturation).toBeCloseTo(preset.saturation, 6);
    expect(merged.grain).toBeCloseTo(preset.grain, 6);
  });

  it('cache trả về cùng một thực thể cho cùng tham số', () => {
    const a = compileFilterById('portra');
    const b = compileFilterById('portra');
    expect(a).toBe(b);
  });

  it('preset không tồn tại quay về Original thay vì ném lỗi', () => {
    expect(getPreset('khong-ton-tai').id).toBe('original');
  });
});
