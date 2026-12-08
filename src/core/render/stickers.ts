import type { StickerShape } from '../types';

/** Vẽ sticker vector tại tâm (cx, cy) với bề rộng `size`. Không dùng emoji. */
export function drawSticker(
  ctx: CanvasRenderingContext2D,
  shape: StickerShape,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (shape) {
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.bezierCurveTo(-r * 1.28, -r * 0.12, -r * 0.62, -r * 1.02, 0, -r * 0.36);
      ctx.bezierCurveTo(r * 0.62, -r * 1.02, r * 1.28, -r * 0.12, 0, r * 0.72);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 === 0 ? r : r * 0.44;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'sparkle': {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
      ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
      ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
      ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
      ctx.fill();
      break;
    }
    case 'arrow': {
      ctx.lineWidth = Math.max(1.5, size * 0.12);
      ctx.beginPath();
      ctx.moveTo(-r, r * 0.5);
      ctx.lineTo(r * 0.82, -r * 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.9, -r * 0.56);
      ctx.lineTo(r * 0.28, -r * 0.6);
      ctx.moveTo(r * 0.9, -r * 0.56);
      ctx.lineTo(r * 0.66, r * 0.04);
      ctx.stroke();
      break;
    }
    case 'sun': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, size * 0.09);
      for (let i = 0; i < 8; i += 1) {
        const angle = (Math.PI / 4) * i;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * r * 0.62, Math.sin(angle) * r * 0.62);
        ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
        ctx.stroke();
      }
      break;
    }
    case 'moon': {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(r * 0.46, -r * 0.22, r * 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'dot': {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'tape': {
      ctx.globalAlpha *= 0.62;
      ctx.fillRect(-r, -r * 0.26, size, r * 0.52);
      break;
    }
    case 'underline': {
      ctx.lineWidth = Math.max(2, size * 0.16);
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
      break;
    }
    default:
      break;
  }

  ctx.restore();
}
