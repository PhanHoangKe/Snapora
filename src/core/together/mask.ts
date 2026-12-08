/**
 * Làm sạch mặt nạ tách người.
 *
 * Mô hình chỉ trả một bản đồ xác suất thô. Dùng trực tiếp ngưỡng 0,5 rồi làm mờ
 * đều như trước thì tóc mảnh bị cắt đứt, còn vùng sáng yếu bị nhiễu. Ở đây ta
 * dùng ba bước thuần toán học, không đổi màu da và không làm mịn khuôn mặt:
 *
 * 1. Lọc trung vị 3×3 để bỏ đốm đơn lẻ nhưng vẫn giữ sợi tóc và mép bàn tay.
 * 2. Chọn ngưỡng bằng Otsu thay vì cố định 0,5 — phòng tối và phòng sáng cho
 *    phân bố xác suất khác nhau.
 * 3. Chuyển xác suất sang alpha bằng `smoothstep` quanh ngưỡng. Vùng chắc chắn
 *    giữ nguyên 0/1, chỉ vùng biên được làm mềm, nên đường tóc không bị xoá.
 *
 * Mọi hàm ở đây thuần và tất định; có thể kiểm thử trong Node không cần canvas.
 */

import { clamp, smoothstep } from '../math';

/** Độ rộng vùng mềm quanh ngưỡng, tính theo giá trị xác suất 0..1. */
export const MASK_SOFTNESS = 0.14;

/** Tính ngưỡng Otsu trên histogram 256 mục. */
export function otsuThreshold(values: ReadonlyArray<number> | Float32Array): number {
  const histogram = new Uint32Array(256);
  for (let index = 0; index < values.length; index += 1) {
    const byte = Math.round(clamp(values[index] as number, 0, 1) * 255);
    histogram[byte] = (histogram[byte] as number) + 1;
  }

  const total = values.length;
  if (total === 0) return 0.5;

  let sumAll = 0;
  for (let level = 0; level < 256; level += 1) sumAll += level * (histogram[level] as number);

  let weightBackground = 0;
  let sumBackground = 0;
  let best = -1;
  let bestCut = 0.5;

  for (let level = 0; level < 256; level += 1) {
    weightBackground += histogram[level] as number;
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;

    sumBackground += level * (histogram[level] as number);
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sumAll - sumBackground) / weightForeground;
    const delta = meanBackground - meanForeground;
    const variance = weightBackground * weightForeground * delta * delta;
    if (variance > best) {
      best = variance;
      // Otsu chỉ tìm **vị trí tách histogram**. Ngưỡng alpha phải nằm giữa hai
      // mức xác suất của hai lớp, nếu không ta sẽ lấy ngay mức nền (0,12) và
      // coi cả nhiễu nhẹ là người.
      bestCut = (meanBackground + meanForeground) / (2 * 255);
    }
  }

  // Ảnh một màu (toàn nền hoặc toàn người): Otsu không có hai lớp để tách.
  return best < 0 ? 0.5 : clamp(bestCut, 0.18, 0.82);
}

/** Lọc trung vị 3×3, xử lý biên bằng cách kẹp chỉ số. */
function median3(values: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(values.length);
  const window = new Float32Array(9);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(width - 1, x + 1);
      let count = 0;
      for (let ny = y0; ny <= y1; ny += 1) {
        for (let nx = x0; nx <= x1; nx += 1) {
          window[count] = values[ny * width + nx] as number;
          count += 1;
        }
      }
      const slice = window.subarray(0, count);
      slice.sort();
      out[y * width + x] = slice[Math.floor(count / 2)] as number;
    }
  }
  return out;
}

export interface RefinedMask {
  data: Float32Array;
  threshold: number;
  /** Đường bao trên alpha ≥ 0,5 — đo trước khi làm mờ để không thổi chiều cao. */
  box: { left: number; top: number; right: number; bottom: number };
}

/**
 * Làm sạch mặt nạ và trả alpha cùng đường bao thật của người.
 *
 * `null` khi mặt nạ không có vùng nào đủ chắc — bên ghép phải rơi về khung mềm
 * mép, không được vẽ một người trong suốt (tức là để họ biến mất khỏi ảnh).
 */
export function refineMask(
  input: Float32Array,
  width: number,
  height: number,
  softness = MASK_SOFTNESS,
): RefinedMask | null {
  if (width < 2 || height < 2 || input.length < width * height) return null;

  const clamped = new Float32Array(width * height);
  for (let index = 0; index < clamped.length; index += 1) {
    const value = input[index] as number;
    clamped[index] = Number.isFinite(value) ? clamp(value, 0, 1) : 0;
  }

  const median = median3(clamped, width, height);
  const threshold = otsuThreshold(median);
  const low = clamp(threshold - softness, 0.02, 0.98);
  const high = clamp(threshold + softness, low + 0.01, 0.99);

  const data = new Float32Array(median.length);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;

  for (let index = 0; index < median.length; index += 1) {
    const alpha = smoothstep(low, high, median[index] as number);
    data[index] = alpha;
    if (alpha < 0.5) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }

  if (right < left || bottom < top) return null;
  return { data, threshold, box: { left, top, right: right + 1, bottom: bottom + 1 } };
}
