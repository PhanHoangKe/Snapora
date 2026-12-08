/**
 * Bộ đo chất lượng cắt nền, chạy trong trình duyệt thật.
 *
 * Tách khỏi bài kiểm thử để dùng lại cho ảnh tĩnh và cho khung hình video: cả
 * hai đều đi qua đúng một phép so sánh, nên con số của hai nguồn đo được đặt
 * cạnh nhau mà không phải giải thích khác biệt do cách đo.
 *
 * Bài đo **không** dựa vào việc thuật toán chạy xong. Nó so hai đầu ra trên
 * cùng một vùng ảnh:
 *
 * - `legacy`: mặt nạ 256 px phóng thẳng lên khung đích rồi làm mờ đều — đúng
 *   cách bản trước đây làm.
 * - `current`: `cutoutFrom` của sản phẩm (lọc dẫn + khử nhiễm màu biên).
 *
 * Hai đại lượng:
 * - `sharpness` — trung bình |∇α| trong dải biên. Càng lớn, mép càng dốc.
 * - `fringe` — độ lệch màu trung bình giữa điểm biên và vùng chắc chắn quanh
 *   nó. Điểm còn mang màu phòng cũ sẽ lệch nhiều.
 */

import { cutoutFrom, segmentPerson, segmentationReady } from '../src/core/together/studio';
import { refineMask } from '../src/core/together/mask';

export interface CutoutMetrics {
  /** Trung bình |∇α| trong dải biên. */
  sharpness: number;
  /**
   * Phân vị 95 của |∇α| trong dải biên.
   *
   * Trung bình bị pha loãng bởi hàng nghìn điểm alpha rất thấp quanh sợi tóc;
   * phân vị 95 mô tả đúng "lõi" của mép — chỗ mắt nhìn thấy độ sắc.
   */
  sharpnessP95: number;
  fringe: number;
  bandPixels: number;
  covered: number;
  total: number;
}

export interface ComparisonResult {
  legacy: CutoutMetrics;
  current: CutoutMetrics;
  /** Ảnh ghép bốn ô: gốc | cũ trên xanh | mới trên xanh | mới trên tím. */
  sheet: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Mặt nạ đã làm sạch ở độ phân giải mô hình (≤256 px). */
async function maskOf(source: CanvasImageSource, width: number, height: number) {
  const probeW = Math.min(256, width);
  const probeH = Math.max(1, Math.round((probeW * height) / width));
  const probe = canvasOf(probeW, probeH);
  probe.getContext('2d')?.drawImage(source, 0, 0, probeW, probeH);
  const raw = await segmentPerson(probe);
  if (!raw) return null;
  return { refined: refineMask(raw.data, raw.width, raw.height), maskW: raw.width, maskH: raw.height };
}

/**
 * Cắt một vùng quanh người để mô phỏng ảnh buồng chụp: chủ thể chiếm phần lớn
 * khung. Ảnh mẫu có người đứng xa; đo trên toàn khung sẽ nói về ảnh phong cảnh
 * chứ không nói về ảnh chân dung.
 */
export async function cropAroundSubject(
  source: CanvasImageSource,
  width: number,
  height: number,
  padding = 0.28,
): Promise<HTMLCanvasElement> {
  const mask = await maskOf(source, width, height);
  if (!mask?.refined) throw new Error('mô hình không tìm thấy người để cắt quanh');

  const scaleX = width / mask.maskW;
  const scaleY = height / mask.maskH;
  const boxW = (mask.refined.box.right - mask.refined.box.left) * scaleX;
  const boxH = (mask.refined.box.bottom - mask.refined.box.top) * scaleY;
  const x = Math.max(0, mask.refined.box.left * scaleX - boxW * padding);
  const y = Math.max(0, mask.refined.box.top * scaleY - boxH * padding);
  const w = Math.min(width - x, boxW * (1 + padding * 2));
  const h = Math.min(height - y, boxH * (1 + padding * 2));

  const crop = canvasOf(w, h);
  crop.getContext('2d')?.drawImage(source, x, y, w, h, 0, 0, crop.width, crop.height);
  return crop;
}

/** Đo độ sắc mép và độ nhiễm màu nền của một mảnh cắt. */
export function measureCutout(canvas: HTMLCanvasElement): CutoutMetrics {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('không đọc được canvas');
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const w = canvas.width;
  const h = canvas.height;
  const alpha = new Float32Array(w * h);
  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = (pixels[index * 4 + 3] as number) / 255;
  }

  let gradientSum = 0;
  let bandPixels = 0;
  let covered = 0;
  const gradients: number[] = [];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const index = y * w + x;
      const a = alpha[index] as number;
      if (a >= 0.5) covered += 1;
      if (a <= 0.05 || a >= 0.95) continue;
      bandPixels += 1;
      const gx = (alpha[index + 1] as number) - (alpha[index - 1] as number);
      const gy = (alpha[index + w] as number) - (alpha[index - w] as number);
      const magnitude = Math.hypot(gx, gy);
      gradientSum += magnitude;
      gradients.push(magnitude);
    }
  }

  let fringeSum = 0;
  let fringeCount = 0;
  const radius = 4;
  for (let y = radius; y < h - radius; y += 1) {
    for (let x = radius; x < w - radius; x += 1) {
      const index = y * w + x;
      const a = alpha[index] as number;
      if (a <= 0.15 || a >= 0.85) continue;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let solid = 0;
      for (let ny = y - radius; ny <= y + radius; ny += 1) {
        for (let nx = x - radius; nx <= x + radius; nx += 1) {
          const neighbour = ny * w + nx;
          if ((alpha[neighbour] as number) < 0.97) continue;
          const offset = neighbour * 4;
          sumR += pixels[offset] as number;
          sumG += pixels[offset + 1] as number;
          sumB += pixels[offset + 2] as number;
          solid += 1;
        }
      }
      if (solid === 0) continue;
      const offset = index * 4;
      fringeSum +=
        (Math.abs((pixels[offset] as number) - sumR / solid) +
          Math.abs((pixels[offset + 1] as number) - sumG / solid) +
          Math.abs((pixels[offset + 2] as number) - sumB / solid)) /
        3;
      fringeCount += 1;
    }
  }

  gradients.sort((a, b) => a - b);
  const p95 = gradients.length > 0 ? (gradients[Math.floor(gradients.length * 0.95)] ?? 0) : 0;

  return {
    sharpness: bandPixels > 0 ? gradientSum / bandPixels : 0,
    sharpnessP95: p95,
    fringe: fringeCount > 0 ? fringeSum / fringeCount : 0,
    bandPixels,
    covered,
    total: w * h,
  };
}

/** Dựng lại đúng cách cắt cũ: mặt nạ 256 px phóng lên rồi làm mờ đều. */
function legacyCutout(source: CanvasImageSource, width: number, height: number, target: number) {
  return maskOf(source, width, height).then((mask) => {
    if (!mask?.refined) return null;
    const outWidth = Math.max(1, Math.round(target * (width / height)));
    const outHeight = Math.round(target);

    const low = canvasOf(mask.maskW, mask.maskH);
    const lowCtx = low.getContext('2d');
    if (!lowCtx) return null;
    const image = lowCtx.createImageData(mask.maskW, mask.maskH);
    for (let index = 0; index < image.data.length / 4; index += 1) {
      const offset = index * 4;
      image.data[offset] = 255;
      image.data[offset + 1] = 255;
      image.data[offset + 2] = 255;
      image.data[offset + 3] = Math.round(
        Math.min(1, Math.max(0, (mask.refined.data[index] ?? 0) as number)) * 255,
      );
    }
    lowCtx.putImageData(image, 0, 0);

    const alpha = canvasOf(outWidth, outHeight);
    const alphaCtx = alpha.getContext('2d');
    if (!alphaCtx) return null;
    alphaCtx.filter = `blur(${Math.max(0.6, outWidth * 0.0018).toFixed(1)}px)`;
    alphaCtx.imageSmoothingQuality = 'high';
    alphaCtx.drawImage(low, 0, 0, outWidth, outHeight);

    const cut = canvasOf(outWidth, outHeight);
    const ctx = cut.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, outWidth, outHeight);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(alpha, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return cut;
  });
}

/**
 * So sánh hai pipeline trên cùng một nguồn ảnh.
 *
 * `target` là chiều cao mảnh cắt — dùng cỡ của ảnh cuối (khoảng 1000 px cho một
 * người trong tấm 2400×1500) để phép đo phản ánh đúng điều kiện sử dụng.
 */
export async function compareCutouts(
  source: CanvasImageSource,
  width: number,
  height: number,
  target: number,
): Promise<ComparisonResult> {
  const legacy = await legacyCutout(source, width, height, target);
  if (!legacy) throw new Error('bản cũ không dựng được để đối chứng');

  // `harmonize: 0` để phép so sánh chỉ nói về mặt nạ, không lẫn đổi màu.
  const current = await cutoutFrom(source, width, height, target, { harmonize: 0, quality: 'final' });
  if (!current) throw new Error('pipeline hiện tại không trả mảnh cắt');

  const outWidth = legacy.width;
  const outHeight = legacy.height;

  const sheet = canvasOf(outWidth * 4, outHeight);
  const sheetCtx = sheet.getContext('2d');
  if (!sheetCtx) throw new Error('không tạo được canvas so sánh');
  sheetCtx.imageSmoothingQuality = 'high';
  sheetCtx.drawImage(source, 0, 0, outWidth, outHeight);
  sheetCtx.fillStyle = '#00c853';
  sheetCtx.fillRect(outWidth, 0, outWidth, outHeight);
  sheetCtx.drawImage(legacy, outWidth, 0);
  sheetCtx.fillStyle = '#00c853';
  sheetCtx.fillRect(outWidth * 2, 0, outWidth, outHeight);
  sheetCtx.drawImage(current.canvas, outWidth * 2, 0);
  sheetCtx.fillStyle = '#c2185b';
  sheetCtx.fillRect(outWidth * 3, 0, outWidth, outHeight);
  sheetCtx.drawImage(current.canvas, outWidth * 3, 0);

  return {
    legacy: measureCutout(legacy),
    current: measureCutout(current.canvas),
    sheet: sheet.toDataURL('image/png'),
    width: outWidth,
    height: outHeight,
    sourceWidth: Math.round(width),
    sourceHeight: Math.round(height),
  };
}

export { segmentationReady };
