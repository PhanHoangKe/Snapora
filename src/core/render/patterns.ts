import { hash2d } from '../math';
import { roundedRectPath } from './geometry';
import type { PatternLayer, SprocketLayer } from '../templates/types';

/** Dải lỗ perforation của phim 35mm. */
export function drawSprocket(ctx: CanvasRenderingContext2D, layer: SprocketLayer): void {
  const { x, y, w, h, count, color, orientation } = layer;
  if (count <= 0) return;

  const holeW = layer.holeW ?? 26;
  const holeH = layer.holeH ?? 30;
  const radius = layer.radius ?? 4;

  ctx.save();
  ctx.fillStyle = color;

  if (orientation === 'horizontal') {
    const step = w / count;
    const top = y + (h - holeH) / 2;
    for (let i = 0; i < count; i += 1) {
      const left = x + step * i + (step - holeW) / 2;
      roundedRectPath(ctx, left, top, holeW, holeH, radius);
      ctx.fill();
    }
  } else {
    const step = h / count;
    const left = x + (w - holeW) / 2;
    for (let i = 0; i < count; i += 1) {
      const top = y + step * i + (step - holeH) / 2;
      roundedRectPath(ctx, left, top, holeW, holeH, radius);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Hoa văn nền. Mọi vị trí đều sinh từ hash tất định nên preview và export khớp nhau.
 */
export function drawPattern(ctx: CanvasRenderingContext2D, layer: PatternLayer): void {
  const { x, y, w, h, color, variant } = layer;
  const opacity = layer.opacity ?? 1;
  const spacing = layer.spacing ?? 60;
  const size = layer.size ?? 4;
  const seed = layer.seed ?? 1;
  const colors = layer.colors ?? [color];

  ctx.save();
  ctx.globalAlpha = opacity;

  if (variant === 'grid') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = x; gx <= x + w; gx += spacing) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
    }
    for (let gy = y; gy <= y + h; gy += spacing) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  const cols = Math.ceil(w / spacing);
  const rows = Math.ceil(h / spacing);

  if (variant === 'dots') {
    ctx.fillStyle = color;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        ctx.beginPath();
        ctx.arc(x + col * spacing + spacing / 2, y + row * spacing + spacing / 2, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const r1 = hash2d(col, row, seed);
      const r2 = hash2d(col + 97, row + 31, seed);
      const r3 = hash2d(col + 13, row + 71, seed);

      const cx = x + col * spacing + spacing * (0.15 + r1 * 0.7);
      const cy = y + row * spacing + spacing * (0.15 + r2 * 0.7);

      if (variant === 'snow') {
        ctx.globalAlpha = opacity * (0.35 + r3 * 0.65);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, size * (0.6 + r3 * 0.8), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (variant === 'stars') {
        ctx.globalAlpha = opacity * (0.2 + r3 * 0.8);
        ctx.fillStyle = color;
        const arm = size * (0.8 + r3 * 1.6);
        ctx.beginPath();
        ctx.moveTo(cx, cy - arm);
        ctx.quadraticCurveTo(cx + arm * 0.18, cy - arm * 0.18, cx + arm, cy);
        ctx.quadraticCurveTo(cx + arm * 0.18, cy + arm * 0.18, cx, cy + arm);
        ctx.quadraticCurveTo(cx - arm * 0.18, cy + arm * 0.18, cx - arm, cy);
        ctx.quadraticCurveTo(cx - arm * 0.18, cy - arm * 0.18, cx, cy - arm);
        ctx.fill();
        continue;
      }

      // confetti: mẩu giấy nhỏ xoay ngẫu nhiên
      ctx.globalAlpha = opacity * (0.3 + r3 * 0.7);
      const palette = colors.length > 0 ? colors : [color];
      const chosen = palette[Math.floor(r1 * palette.length) % palette.length] ?? color;
      ctx.fillStyle = chosen;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(r2 * Math.PI * 2);
      const cw = size * (1.2 + r1);
      const ch = size * 0.6;
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }
  }

  ctx.restore();
}
