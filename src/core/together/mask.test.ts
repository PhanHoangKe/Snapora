import { describe, expect, it } from 'vitest';
import { otsuThreshold, refineMask } from './mask';

function synthetic(width: number, height: number, foreground: number, background: number): Float32Array {
  const values = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      values[y * width + x] = x >= width * 0.3 && x < width * 0.7 && y >= height * 0.2
        ? foreground
        : background;
    }
  }
  return values;
}

describe('ngưỡng Otsu', () => {
  it('chọn ngưỡng giữa hai vùng rõ ràng, không cố định ở 0,5', () => {
    const bright = otsuThreshold(synthetic(32, 32, 0.85, 0.12));
    const dark = otsuThreshold(synthetic(32, 32, 0.48, 0.08));
    expect(bright).toBeGreaterThan(0.4);
    expect(bright).toBeLessThan(0.75);
    expect(dark).toBeLessThan(0.32);
  });

  it('ảnh một màu vẫn có ngưỡng an toàn', () => {
    expect(otsuThreshold(new Float32Array(64).fill(0.3))).toBe(0.5);
    expect(otsuThreshold(new Float32Array(0))).toBe(0.5);
  });
});

describe('làm sạch mặt nạ', () => {
  it('loại đốm nhiễu đơn lẻ nhưng giữ thân người', () => {
    const values = synthetic(40, 40, 0.9, 0.05);
    values[2 * 40 + 2] = 0.95; // một điểm sáng lạc đề ở góc nền
    values[20 * 40 + 20] = 0.1; // một lỗ nhỏ trong người
    const result = refineMask(values, 40, 40);
    expect(result).not.toBeNull();
    const mask = result as NonNullable<typeof result>;
    expect(mask.data[2 * 40 + 2]).toBe(0);
    expect(mask.data[20 * 40 + 20]).toBeGreaterThan(0.9);
    expect(mask.box.left).toBeGreaterThanOrEqual(10);
    expect(mask.box.right).toBeLessThanOrEqual(30);
  });

  it('chỉ làm mềm vùng biên, giữ nguyên vùng chắc chắn', () => {
    const width = 30;
    const values = new Float32Array(width * 20);
    for (let y = 0; y < 20; y += 1) {
      for (let x = 0; x < width; x += 1) {
        values[y * width + x] = x < 15 ? 0.95 : x === 15 ? 0.5 : 0.05;
      }
    }
    const mask = refineMask(values, width, 20);
    expect(mask).not.toBeNull();
    const refined = (mask as NonNullable<typeof mask>).data;
    expect(refined[10 * width + 5]).toBeGreaterThan(0.99);
    expect(refined[10 * width + 25]).toBe(0);
    const edge = refined[10 * width + 15] as number;
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });

  it('từ chối mặt nạ rỗng thay vì trả người trong suốt', () => {
    expect(refineMask(new Float32Array(400).fill(0), 20, 20)).toBeNull();
    expect(refineMask(new Float32Array(400).fill(Number.NaN), 20, 20)).toBeNull();
  });

  it('tất định — cùng một đầu vào cho cùng một đầu ra', () => {
    const values = synthetic(24, 24, 0.8, 0.1);
    const a = refineMask(values, 24, 24);
    const b = refineMask(values, 24, 24);
    expect(a).toEqual(b);
  });
});
