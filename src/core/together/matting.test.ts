import { describe, expect, it } from 'vitest';
import {
  buildGuide,
  decontaminateEdges,
  guidedFilter,
  refineAlphaEdges,
  resampleAlpha,
} from './matting';

/** Ảnh xám tổng hợp: cột bên phải sáng, cột bên trái tối, cạnh dọc sắc. */
function edgeImage(width: number, height: number, split: number, dark = 0, light = 255): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = x >= split ? light : dark;
      const offset = (y * width + x) * 4;
      rgba[offset] = value;
      rgba[offset + 1] = value;
      rgba[offset + 2] = value;
      rgba[offset + 3] = 255;
    }
  }
  return rgba;
}

/** Số điểm trong một hàng nằm ở vùng chuyển tiếp — càng ít thì mép càng sắc. */
function transitionWidth(alpha: Float32Array, width: number, row: number): number {
  let count = 0;
  for (let x = 0; x < width; x += 1) {
    const value = alpha[row * width + x] as number;
    if (value > 0.02 && value < 0.98) count += 1;
  }
  return count;
}

/** Bước nhảy alpha lớn nhất giữa hai điểm kề nhau — thước đo độ sắc của mép. */
function sharpestStep(alpha: Float32Array, width: number, row: number): number {
  let best = 0;
  for (let x = 1; x < width; x += 1) {
    const delta = Math.abs((alpha[row * width + x] as number) - (alpha[row * width + x - 1] as number));
    if (delta > best) best = delta;
  }
  return best;
}

describe('nội suy mặt nạ', () => {
  it('giữ nguyên mặt nạ hằng số', () => {
    const data = new Float32Array(64).fill(0.42);
    const out = resampleAlpha({ data, width: 8, height: 8 }, 24, 24);
    for (const value of out) expect(value).toBeCloseTo(0.42, 5);
  });

  it('không lệch nửa pixel khi phóng to', () => {
    // Nửa trái 0, nửa phải 1 ở mặt nạ 4×4; phóng lên 16×16 thì cạnh phải rơi
    // đúng vào giữa ảnh đích, không lệch sang một bên.
    const width = 4;
    const data = new Float32Array(16);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) data[y * width + x] = x < 2 ? 0 : 1;
    }
    const out = resampleAlpha({ data, width: 4, height: 4 }, 16, 16);
    const row = 8;
    expect(out[row * 16 + 5]).toBeLessThan(0.02);
    expect(out[row * 16 + 10]).toBeGreaterThan(0.98);
    const left = out[row * 16 + 7] as number;
    const right = out[row * 16 + 8] as number;
    // Hai điểm kề cạnh phải đối xứng quanh 0,5 — nếu lệch nửa pixel thì một
    // bên gần 0 và bên kia gần 1.
    expect(Math.abs(left - 0.5)).toBeLessThan(0.15);
    expect(Math.abs(right - 0.5)).toBeLessThan(0.15);
    expect(Math.abs(left - 0.5 - (0.5 - right))).toBeLessThan(0.02);
  });
});

describe('lọc dẫn', () => {
  it('bám cạnh của ảnh dẫn thay vì giữ mặt nạ mờ', () => {
    const width = 64;
    const height = 64;
    const rgba = edgeImage(width, height, 32);
    const guide = buildGuide(rgba, width, height);

    // Mặt nạ thô 16×16, cũng có cạnh ở giữa — nhưng phóng lên thành dải mờ.
    const lowData = new Float32Array(16 * 16);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) lowData[y * 16 + x] = x < 8 ? 0 : 1;
    }
    const low = { data: lowData, width: 16, height: 16 };

    const plain = resampleAlpha(low, width, height);
    const refined = refineAlphaEdges(low, guide, width, height, { radius: 8, epsilon: 4e-3 });

    // Phóng 4 lần: mặt nạ phẳng cho bước nhảy tối đa 0,25 mỗi pixel. Bám cạnh
    // ảnh thật thì alpha phải nhảy dốc hơn hẳn ở đúng chỗ có cạnh.
    const plainStep = sharpestStep(plain, width, 32);
    const refinedStep = sharpestStep(refined, width, 32);
    expect(plainStep).toBeLessThan(0.3);
    expect(refinedStep).toBeGreaterThan(plainStep * 1.8);
    expect(transitionWidth(refined, width, 32)).toBeLessThanOrEqual(transitionWidth(plain, width, 32));

    // Vùng chắc chắn vẫn phải giữ nguyên trạng thái.
    expect(refined[32 * width + 12]).toBeLessThan(0.05);
    expect(refined[32 * width + 52]).toBeGreaterThan(0.95);
  });

  it('ảnh phẳng thì gần như không đổi (không tự bịa cạnh)', () => {
    const width = 32;
    const height = 32;
    const rgba = new Uint8ClampedArray(width * height * 4).fill(180);
    const guide = buildGuide(rgba, width, height);
    const data = new Float32Array(8 * 8);
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) data[y * 8 + x] = x < 4 ? 0 : 1;
    }
    const low = { data, width: 8, height: 8 };
    const plain = resampleAlpha(low, width, height);
    const refined = refineAlphaEdges(low, guide, width, height, { radius: 4 });

    let worst = 0;
    for (let index = 0; index < plain.length; index += 1) {
      worst = Math.max(worst, Math.abs((plain[index] as number) - (refined[index] as number)));
    }
    // Không có cạnh ảnh để bám thì lọc dẫn không được kéo alpha đi quá xa.
    expect(worst).toBeLessThan(0.25);
  });

  it('strength 0 trả đúng bản nội suy', () => {
    const guide = new Float32Array(16 * 16).fill(0.5);
    const data = new Float32Array(4 * 4).fill(0.5);
    const out = refineAlphaEdges({ data, width: 4, height: 4 }, guide, 16, 16, {
      radius: 2,
      strength: 0,
    });
    const plain = resampleAlpha({ data, width: 4, height: 4 }, 16, 16);
    expect(Array.from(out)).toEqual(Array.from(plain));
  });

  it('không sinh giá trị ngoài 0..1', () => {
    const width = 32;
    const height = 32;
    const rgba = edgeImage(width, height, 16, 10, 250);
    const guide = buildGuide(rgba, width, height);
    const data = new Float32Array(8 * 8).fill(0.5);
    const out = refineAlphaEdges({ data, width: 8, height: 8 }, guide, width, height, { radius: 3 });
    for (const value of out) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });
});

describe('khử nhiễm màu biên', () => {
  it('thay màu hỗn hợp ở dải biên bằng màu người', () => {
    const width = 16;
    const height = 16;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const alpha = new Float32Array(width * height);

    // Nền đen, một ô trắng 8×8 ở giữa; viền một pixel quanh ô có alpha 0,5 và
    // màu xám — đúng là màu hỗn hợp của trắng với nền đen.
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x;
        const offset = index * 4;
        const inSquare = x >= 4 && x < 12 && y >= 4 && y < 12;
        const onRing = x >= 3 && x < 13 && y >= 3 && y < 13 && !inSquare;
        const value = inSquare ? 255 : onRing ? 128 : 0;
        rgba[offset] = value;
        rgba[offset + 1] = value;
        rgba[offset + 2] = value;
        rgba[offset + 3] = 255;
        alpha[index] = inSquare ? 1 : onRing ? 0.5 : 0;
      }
    }

    const changed = decontaminateEdges(rgba, alpha, width, height, 3);
    expect(changed).toBeGreaterThan(0);

    const ringOffset = (7 * width + 3) * 4;
    expect(rgba[ringOffset]).toBeGreaterThan(240);

    // Vùng chắc chắn và nền xa không bị sửa.
    const insideOffset = (7 * width + 7) * 4;
    expect(rgba[insideOffset]).toBe(255);
    const farOffset = (1 * width + 1) * 4;
    expect(rgba[farOffset]).toBe(0);
  });

  it('mặt nạ không có dải biên thì không sửa gì', () => {
    const width = 8;
    const height = 8;
    const rgba = new Uint8ClampedArray(width * height * 4).fill(90);
    const alpha = new Float32Array(width * height).fill(1);
    expect(decontaminateEdges(rgba, alpha, width, height, 4)).toBe(0);
  });

  it('mặt nạ rỗng trả về 0 thay vì lỗi', () => {
    const rgba = new Uint8ClampedArray(16);
    expect(decontaminateEdges(rgba, new Float32Array(4), 2, 2, 2)).toBe(0);
  });
});

describe('guidedFilter', () => {
  it('trả mảng rỗng khi đầu vào sai kích thước', () => {
    expect(guidedFilter(new Float32Array(4), new Float32Array(4), 8, 8, 2, 1e-3).length).toBe(0);
  });

  it('ảnh dẫn hằng số cho ra trung bình của đầu vào', () => {
    const width = 16;
    const height = 16;
    const guide = new Float32Array(width * height).fill(0.5);
    const input = new Float32Array(width * height);
    for (let index = 0; index < input.length; index += 1) input[index] = index % 2 === 0 ? 0 : 1;
    const out = guidedFilter(guide, input, width, height, 3, 1e-3);
    const mean = out.reduce((sum, value) => sum + value, 0) / out.length;
    expect(mean).toBeGreaterThan(0.35);
    expect(mean).toBeLessThan(0.65);
  });
});
