import type { Overlay, TextOverlay } from '../../core/types';
import { measureLine, resolveFontString } from '../../core/render/text';

let context: CanvasRenderingContext2D | null = null;

function getContext(): CanvasRenderingContext2D | null {
  if (context) return context;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  context = canvas.getContext('2d');
  return context;
}

const cache = new Map<string, { width: number; height: number }>();

/** Kích thước bao của overlay, dùng để đặt vùng bấm và khung chọn. */
export function overlayBounds(overlay: Overlay): { width: number; height: number } {
  if (overlay.kind === 'sticker') {
    return { width: overlay.size, height: overlay.size };
  }

  const text = overlay as TextOverlay;
  const key = `${text.text}|${text.size}|${text.font}|${text.tracking}|${text.uppercase}|${text.align}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = getContext();
  if (!ctx) return { width: text.size * 4, height: text.size * 1.2 };

  ctx.font = resolveFontString(text.font, text.size, 400, false);
  const content = text.uppercase ? text.text.toUpperCase() : text.text;
  const lines = content.split('\n');
  let width = 0;
  for (const line of lines) {
    width = Math.max(width, measureLine(ctx, line, text.tracking, text.size));
  }
  const height = lines.length * text.size * 1.18;

  const result = { width: Math.max(width, text.size * 0.6), height };
  if (cache.size > 200) cache.clear();
  cache.set(key, result);
  return result;
}
