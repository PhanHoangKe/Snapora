import { describe, expect, it } from 'vitest';
import { fitScale, fitTemplateInBox } from './geometry';

describe('fitScale', () => {
  it('cover phủ kín khung và cắt phần dư', () => {
    // Ảnh 1600x1200 vào khung 400x400 → phải phóng theo cạnh lớn hơn.
    expect(fitScale(1600, 1200, 400, 400, 'cover')).toBeCloseTo(0.3333, 3);
  });

  it('contain lọt trong khung', () => {
    expect(fitScale(1600, 1200, 400, 400, 'contain')).toBeCloseTo(0.25, 4);
  });

  it('khung cùng tỷ lệ cho kết quả bằng nhau ở cả hai chế độ', () => {
    const cover = fitScale(800, 600, 400, 300, 'cover');
    const contain = fitScale(800, 600, 400, 300, 'contain');
    expect(cover).toBeCloseTo(contain, 8);
  });

  it('không chia cho 0 khi nguồn không hợp lệ', () => {
    expect(fitScale(0, 0, 100, 100, 'cover')).toBe(1);
    expect(fitScale(100, 100, 0, 0, 'cover')).toBe(0);
  });
});

describe('fitTemplateInBox', () => {
  it('giữ nguyên tỷ lệ template', () => {
    const box = fitTemplateInBox(600, 1840, 300, 300);
    expect(box.height).toBeCloseTo(300, 4);
    expect(box.width).toBeCloseTo(300 * (600 / 1840), 4);
  });

  it('bị giới hạn bởi chiều rộng khi hộp rộng', () => {
    const box = fitTemplateInBox(1000, 600, 500, 900);
    expect(box.width).toBeCloseTo(500, 4);
    expect(box.height).toBeCloseTo(300, 4);
  });
});
