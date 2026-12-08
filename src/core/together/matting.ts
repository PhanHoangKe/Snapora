/**
 * Tinh chỉnh mặt nạ tách người ở độ phân giải thật của ảnh.
 *
 * Vì sao cần module này: mô hình tách nền trả mặt nạ 256×256. Phóng thẳng mặt nạ
 * đó lên ảnh 1400 px là phóng **6 lần** — mép người trở thành một dải mờ rộng
 * vài chục pixel, tóc mất sợi, và màu nền cũ còn sót lại thành quầng quanh đầu.
 * Đó chính là thứ khiến ảnh ghép trông như hình dán.
 *
 * Hai bước, đều là thuật toán đã công bố, không sinh tạo nội dung:
 *
 * 1. **Nội suy có lọc dẫn** (guided filter — He, Sun & Tang, 2010). Mặt nạ thô
 *    được nâng lên độ phân giải đích, rồi lọc lại với **chính ảnh người** làm
 *    ảnh dẫn. Ở vùng ảnh phẳng, kết quả gần như nội suy; ở chỗ có cạnh thật
 *    (sợi tóc, mép vai, khe tay), alpha bám theo cạnh ảnh thay vì theo lưới
 *    256 px. Nhờ vậy mép sắc lại mà không bị răng cưa.
 * 2. **Khử nhiễm màu biên.** Điểm nằm trong dải bán trong suốt vốn là **hỗn
 *    hợp** màu người và màu phòng. Giữ nguyên màu hỗn hợp rồi đặt lên nền mới
 *    sẽ ra viền trắng, viền xanh hoặc quầng sáng quanh tóc. Ở đây màu của vùng
 *    chắc chắn là người được loang dần ra dải biên, thay cho màu hỗn hợp.
 *
 * Toàn bộ là hàm thuần trên `Float32Array`/`Uint8ClampedArray`, không cần
 * canvas, nên kiểm thử được trong Node và dùng chung cho khung ngắm lẫn ảnh
 * cuối — hai bên không thể cắt khác nhau.
 */

import { clamp01, smoothstep } from '../math';

export interface AlphaPlane {
  data: Float32Array;
  width: number;
  height: number;
}

/** Ngưỡng coi một điểm là "chắc chắn thuộc người" — dùng cho khử nhiễm màu. */
const SOLID_ALPHA = 0.985;
/** Ngưỡng dưới: dưới mức này điểm gần như vô hình, sửa màu cũng không ai thấy. */
const VISIBLE_ALPHA = 0.02;

/**
 * Nội suy song tuyến mặt nạ lên kích thước đích.
 *
 * Lấy tâm pixel (`+0.5`) làm mốc, nếu không mặt nạ bị lệch nửa pixel — với mặt
 * nạ 256 px phóng lên 1400 px, nửa pixel nguồn thành ba pixel đích, đủ để mép
 * người lệch hẳn về một phía.
 */
export function resampleAlpha(source: AlphaPlane, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  const { width: sw, height: sh, data } = source;
  if (sw < 1 || sh < 1 || width < 1 || height < 1) return out;

  const scaleX = sw / width;
  const scaleY = sh / height;
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sh - 1, Math.max(0, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sw - 1, Math.max(0, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = sx - x0;
      const top = (data[y0 * sw + x0] as number) * (1 - fx) + (data[y0 * sw + x1] as number) * fx;
      const bottom = (data[y1 * sw + x0] as number) * (1 - fx) + (data[y1 * sw + x1] as number) * fx;
      out[y * width + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

/**
 * Trung bình hộp bán kính `radius`, biên kẹp chỉ số.
 *
 * Dùng cửa sổ trượt hai chiều thay vì ảnh tích phân: cùng độ phức tạp O(N)
 * nhưng chỉ cần thêm một mảng đệm, không cấp phát mảng 64-bit cỡ `(w+1)(h+1)`
 * — với ảnh 1400×1000, ảnh tích phân cho mỗi đại lượng tốn 11 MB, và lọc dẫn
 * cần tới bốn đại lượng.
 */
/**
 * Đệm dùng lại cho các bước trung gian.
 *
 * Mỗi lượt lọc cần sáu lần làm trơn, mỗi lần hai mảng cỡ ảnh. Ở ảnh 1400×1000
 * đó là hơn 60 MB cấp phát mới cho **một** người — bộ dọn rác sẽ chạy giữa lúc
 * đang ghép ảnh và khung ngắm sẽ giật. Giữ lại vài đệm cùng cỡ là đủ, vì các
 * bước chạy tuần tự.
 */
let scratchPool: Float32Array[] = [];
let scratchSize = 0;

function takeBuffer(size: number): Float32Array {
  if (size !== scratchSize) {
    scratchPool = [];
    scratchSize = size;
  }
  const reused = scratchPool.pop();
  return reused && reused.length === size ? reused : new Float32Array(size);
}

function releaseBuffer(buffer: Float32Array): void {
  // Giữ tối đa bốn đệm: nhiều hơn thì chính bộ nhớ đệm thành gánh nặng.
  if (scratchPool.length < 4) scratchPool.push(buffer);
}

/** Giải phóng đệm nháp — gọi khi rời phòng chụp. */
export function releaseMattingScratch(): void {
  scratchPool = [];
  scratchSize = 0;
}

function boxMean(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return Float32Array.from(source);

  const window = 2 * r + 1;
  const inv = 1 / window;
  const lastX = width - 1;
  const lastY = height - 1;

  // Chỉ số kẹp biên tính một lần cho cả hai chiều: mỗi điểm ảnh cần hai phép
  // tra thay vì bốn phép so sánh, và vòng trong không còn rẽ nhánh.
  const dropX = new Int32Array(width);
  const addX = new Int32Array(width);
  for (let x = 0; x < width; x += 1) {
    const drop = x - r;
    const add = x + r + 1;
    dropX[x] = drop < 0 ? 0 : drop;
    addX[x] = add > lastX ? lastX : add;
  }

  // Lượt ngang: cửa sổ trượt trong từng hàng, ghi vào đệm.
  const horizontal = takeBuffer(source.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k += 1) {
      const index = k < 0 ? 0 : k > lastX ? lastX : k;
      sum += source[row + index] as number;
    }
    for (let x = 0; x < width; x += 1) {
      horizontal[row + x] = sum * inv;
      sum += (source[row + (addX[x] as number)] as number) - (source[row + (dropX[x] as number)] as number);
    }
  }

  // Lượt dọc: cộng theo cột bằng một mảng tích luỹ, nên vẫn duyệt kiểu hàng
  // ngang — duyệt theo cột ở ảnh rộng làm mỗi lần đọc trượt một trang bộ nhớ.
  const columnSum = takeBuffer(width);
  for (let k = -r; k <= r; k += 1) {
    const index = k < 0 ? 0 : k > lastY ? lastY : k;
    const row = index * width;
    for (let x = 0; x < width; x += 1) columnSum[x] = (columnSum[x] as number) + (horizontal[row + x] as number);
  }

  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) out[row + x] = (columnSum[x] as number) * inv;

    const drop = y - r;
    const add = y + r + 1;
    const dropRow = (drop < 0 ? 0 : drop) * width;
    const addRow = (add > lastY ? lastY : add) * width;
    for (let x = 0; x < width; x += 1) {
      columnSum[x] = (columnSum[x] as number) + (horizontal[addRow + x] as number) - (horizontal[dropRow + x] as number);
    }
  }
  releaseBuffer(horizontal);
  releaseBuffer(columnSum);
  return out;
}

/** Độ sáng 0..1 của từng pixel — ảnh dẫn cho bộ lọc. */
export function buildGuide(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  const limit = Math.min(out.length, Math.floor(rgba.length / 4));
  for (let index = 0; index < limit; index += 1) {
    const offset = index * 4;
    out[index] =
      (0.2126 * (rgba[offset] as number) +
        0.7152 * (rgba[offset + 1] as number) +
        0.0722 * (rgba[offset + 2] as number)) /
      255;
  }
  return out;
}

/**
 * Lọc dẫn: đầu ra là hàm tuyến tính cục bộ của ảnh dẫn, `q = a·I + b`.
 *
 * Vì `a` và `b` được làm trơn bằng trung bình hộp, kết quả giữ cạnh của `I`
 * nhưng không giữ nhiễu của `p`. Đây đúng là thứ cần: cạnh của ảnh người thì
 * phải theo, còn mặt nạ 256 px thì không được để lộ lưới.
 */
export function guidedFilter(
  guide: Float32Array,
  input: Float32Array,
  width: number,
  height: number,
  radius: number,
  epsilon: number,
): Float32Array {
  const size = width * height;
  if (size === 0 || guide.length < size || input.length < size) return new Float32Array(0);

  const meanGuide = boxMean(guide, width, height, radius);
  const meanInput = boxMean(input, width, height, radius);

  const guideSquared = takeBuffer(size);
  const guideInput = takeBuffer(size);
  for (let index = 0; index < size; index += 1) {
    const g = guide[index] as number;
    guideSquared[index] = g * g;
    guideInput[index] = g * (input[index] as number);
  }
  const corrGuide = boxMean(guideSquared, width, height, radius);
  const corrGuideInput = boxMean(guideInput, width, height, radius);

  const slope = takeBuffer(size);
  const offset = takeBuffer(size);
  const eps = Math.max(1e-6, epsilon);
  for (let index = 0; index < size; index += 1) {
    const mean = meanGuide[index] as number;
    const variance = Math.max(0, (corrGuide[index] as number) - mean * mean);
    const covariance = (corrGuideInput[index] as number) - mean * (meanInput[index] as number);
    const a = covariance / (variance + eps);
    slope[index] = a;
    offset[index] = (meanInput[index] as number) - a * mean;
  }

  const meanSlope = boxMean(slope, width, height, radius);
  const meanOffset = boxMean(offset, width, height, radius);

  const out = new Float32Array(size);
  for (let index = 0; index < size; index += 1) {
    out[index] = (meanSlope[index] as number) * (guide[index] as number) + (meanOffset[index] as number);
  }

  // Các mảng trung gian không còn ai dùng: trả về đệm để lượt sau khỏi cấp phát.
  for (const buffer of [meanGuide, meanInput, guideSquared, guideInput, corrGuide, corrGuideInput, slope, offset, meanSlope, meanOffset]) {
    releaseBuffer(buffer);
  }
  return out;
}

export interface EdgeRefineOptions {
  /** Bán kính lọc dẫn, px ở độ phân giải đích. */
  radius: number;
  /** Ngưỡng nhạy cạnh. Nhỏ hơn thì bám cạnh mạnh hơn nhưng dễ bắt cả nhiễu. */
  epsilon?: number;
  /** 0..1 — trộn kết quả lọc dẫn vào dải biên. 0 là chỉ nội suy. */
  strength?: number;
}

/**
 * Nâng mặt nạ thô lên độ phân giải đích và bám mép theo ảnh thật.
 *
 * Chỉ trộn kết quả lọc ở **dải biên**: vùng chắc chắn là người (alpha > 0,92)
 * và chắc chắn là nền (alpha < 0,08) giữ nguyên bản nội suy. Nếu lọc cả vùng
 * trong, lỗ thủng nhỏ trên áo (khoảng trống giữa cánh tay và thân) có thể bị
 * lấp mất hoặc bị ăn mòn — thứ mà mắt nhìn ra ngay.
 */
export function refineAlphaEdges(
  low: AlphaPlane,
  guide: Float32Array,
  width: number,
  height: number,
  options: EdgeRefineOptions,
): Float32Array {
  const upsampled = resampleAlpha(low, width, height);
  const strength = options.strength ?? 1;
  if (strength <= 0 || width * height === 0) return upsampled;

  const filtered = guidedFilter(
    guide,
    upsampled,
    width,
    height,
    options.radius,
    options.epsilon ?? 4e-3,
  );
  if (filtered.length !== upsampled.length) return upsampled;

  const out = new Float32Array(upsampled.length);
  for (let index = 0; index < out.length; index += 1) {
    const base = upsampled[index] as number;
    // Dải biên là **toàn bộ** vùng alpha trung gian, không phải một vành hẹp
    // quanh 0,5: phóng 6 lần thì mặt nạ trải từ 0 đến 1 trong khoảng sáu pixel,
    // và chính khoảng đó mới là chỗ cần bám cạnh. Chỉ hai đầu (chắc chắn người,
    // chắc chắn nền) được giữ nguyên.
    const band = 1 - smoothstep(0.46, 0.5, Math.abs(base - 0.5));
    const mix = band * strength;
    out[index] = clamp01(base + ((filtered[index] as number) - base) * mix);
  }
  return out;
}

/**
 * Đường bao của vùng alpha ≥ ngưỡng.
 *
 * Đo trên alpha **đã tinh chỉnh** ở độ phân giải đích: đo trên mặt nạ 256 px
 * rồi nhân tỉ lệ sẽ sai vài pixel, và sai vài pixel ở chân người là đủ để mọi
 * người trong ảnh nhóm cao thấp lệch nhau.
 */
export function alphaBounds(
  alpha: Float32Array,
  width: number,
  height: number,
  threshold = 0.5,
): { left: number; top: number; right: number; bottom: number } | null {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if ((alpha[row + x] as number) < threshold) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < left || bottom < top) return null;
  return { left, top, right: right + 1, bottom: bottom + 1 };
}

/**
 * Thay màu hỗn hợp ở dải biên bằng màu người đã biết.
 *
 * Loang từng lớp một: mỗi lượt, điểm chưa chắc chắn lấy trung bình (có trọng số
 * alpha) của các điểm **đã chắc chắn** quanh nó. Sau vài lượt, dải biên rộng
 * vài pixel đã mang màu thật của tóc/áo thay vì màu pha với phòng.
 *
 * Trả về số điểm đã sửa, để bài kiểm chứng biết bước này có thật sự chạy hay
 * không — một con số 0 nghĩa là khử nhiễm không làm gì và không được tính là
 * "đã xử lý".
 */
export function decontaminateEdges(
  rgba: Uint8ClampedArray | Uint8Array,
  alpha: Float32Array,
  width: number,
  height: number,
  passes = 6,
): number {
  const size = width * height;
  if (size === 0 || alpha.length < size) return 0;

  const solid = new Uint8Array(size);
  let band: number[] = [];
  for (let index = 0; index < size; index += 1) {
    const value = alpha[index] as number;
    if (value >= SOLID_ALPHA) solid[index] = 1;
    else if (value > VISIBLE_ALPHA) band.push(index);
  }
  if (band.length === 0) return 0;

  let changed = 0;
  for (let pass = 0; pass < passes && band.length > 0; pass += 1) {
    const next: number[] = [];
    const targets: number[] = [];
    const colours: number[] = [];

    for (const index of band) {
      const x = index % width;
      const y = (index - x) / width;
      let weight = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          const neighbour = ny * width + nx;
          if (solid[neighbour] !== 1) continue;
          const w = alpha[neighbour] as number;
          const offset = neighbour * 4;
          weight += w;
          r += (rgba[offset] as number) * w;
          g += (rgba[offset + 1] as number) * w;
          b += (rgba[offset + 2] as number) * w;
        }
      }
      if (weight <= 0) {
        next.push(index);
        continue;
      }
      targets.push(index);
      colours.push(r / weight, g / weight, b / weight);
    }

    if (targets.length === 0) break;
    for (let k = 0; k < targets.length; k += 1) {
      const index = targets[k] as number;
      const offset = index * 4;
      rgba[offset] = Math.round(colours[k * 3] as number);
      rgba[offset + 1] = Math.round(colours[k * 3 + 1] as number);
      rgba[offset + 2] = Math.round(colours[k * 3 + 2] as number);
      solid[index] = 1;
      changed += 1;
    }
    band = next;
  }
  return changed;
}
