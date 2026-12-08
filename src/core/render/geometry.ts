/** Hình học dùng chung cho mọi phép vẽ bố cục. */

export const DEG = Math.PI / 180;

/** Đường dẫn hình chữ nhật bo góc, tương thích cả khi ctx.roundRect không có. */
export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  ctx.beginPath();
  if (r <= 0.01) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/** Tỉ lệ và kích thước để phủ kín (cover) hoặc lọt trong (contain) khung. */
export function fitScale(
  sourceW: number,
  sourceH: number,
  targetW: number,
  targetH: number,
  mode: 'cover' | 'contain',
): number {
  if (sourceW <= 0 || sourceH <= 0) return 1;
  const sx = targetW / sourceW;
  const sy = targetH / sourceH;
  return mode === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
}

/** Đo kích thước hiển thị của một nguồn ảnh bất kỳ. */
export function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return { width: source.width, height: source.height };
  }
  const candidate = source as { width?: number; height?: number };
  return { width: candidate.width ?? 0, height: candidate.height ?? 0 };
}

/**
 * Kích thước hiển thị của template trong một hộp cho trước, giữ đúng tỷ lệ.
 */
export function fitTemplateInBox(
  templateW: number,
  templateH: number,
  boxW: number,
  boxH: number,
): { width: number; height: number } {
  const scale = Math.min(boxW / templateW, boxH / templateH);
  return { width: templateW * scale, height: templateH * scale };
}
