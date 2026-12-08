import type { TemplateFont } from '../templates/types';

export type FontKey = TemplateFont;

const FONT_STACKS: Record<FontKey, string> = {
  display: '"Fraunces Variable", Fraunces, "Iowan Old Style", Georgia, serif',
  sans: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"Roboto Mono", ui-monospace, "SFMono-Regular", Menlo, monospace',
};

/** Tên hiển thị dùng cho UI chọn font của overlay. */
export const FONT_LABEL: Record<FontKey, string> = {
  display: 'Serif',
  sans: 'Sans',
  mono: 'Mono',
};

export function resolveFontString(
  font: FontKey,
  size: number,
  weight = 400,
  italic = false,
): string {
  const family = FONT_STACKS[font];
  const style = italic ? 'italic ' : '';
  // Chữ trên ảnh giữ đúng một độ đậm mảnh; không để trình duyệt giả lập bold.
  const resolvedWeight = font === 'display' ? 400 : weight;
  return `${style}${resolvedWeight} ${Math.max(1, size)}px ${family}`;
}

export interface TextStyle {
  font: FontKey;
  size: number;
  weight?: number;
  italic?: boolean;
  color: string;
  align?: 'left' | 'center' | 'right';
  /** Giãn chữ theo em. */
  tracking?: number;
  lineHeight?: number;
  uppercase?: boolean;
  maxLines?: number;
  opacity?: number;
}

export function measureLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  tracking: number,
  size: number,
): number {
  if (text.length === 0) return 0;
  if (tracking === 0) return ctx.measureText(text).width;
  let width = 0;
  for (const char of text) {
    width += ctx.measureText(char).width + tracking * size;
  }
  return width - tracking * size;
}

/** Vẽ một dòng, hỗ trợ giãn chữ thủ công để giống nhau trên mọi trình duyệt. */
export function drawTrackedLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  size: number,
): void {
  if (tracking === 0) {
    ctx.fillText(text, x, y);
    return;
  }
  let cursor = x;
  for (const char of text) {
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width + tracking * size;
  }
}

function breakLongWord(
  ctx: CanvasRenderingContext2D,
  word: string,
  maxWidth: number,
  tracking: number,
  size: number,
): string[] {
  const parts: string[] = [];
  let current = '';
  for (const char of word) {
    const candidate = current + char;
    if (measureLine(ctx, candidate, tracking, size) > maxWidth && current.length > 0) {
      parts.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

/** Ngắt dòng tham lam theo bề rộng cho trước. */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  tracking: number,
  size: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (measureLine(ctx, candidate, tracking, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current.length > 0) {
        lines.push(current);
        current = '';
      }
      if (measureLine(ctx, word, tracking, size) > maxWidth) {
        const pieces = breakLongWord(ctx, word, maxWidth, tracking, size);
        for (let i = 0; i < pieces.length - 1; i += 1) {
          const piece = pieces[i];
          if (piece !== undefined) lines.push(piece);
        }
        current = pieces[pieces.length - 1] ?? '';
      } else {
        current = word;
      }
    }
    if (current.length > 0) lines.push(current);
  }

  return lines;
}

/**
 * Vẽ khối văn bản trong hộp (x, y, w).
 * Trả về chiều cao thực tế đã vẽ, để layer phía sau có thể bám theo nếu cần.
 */
export function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  x: number,
  y: number,
  width: number,
  style: TextStyle,
): number {
  if (!rawText) return 0;

  const text = style.uppercase ? rawText.toUpperCase() : rawText;
  const tracking = style.tracking ?? 0;
  const lineHeight = (style.lineHeight ?? 1.2) * style.size;
  const align = style.align ?? 'left';

  ctx.save();
  ctx.font = resolveFontString(style.font, style.size, style.weight ?? 400, style.italic ?? false);
  ctx.fillStyle = style.color;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  if (style.opacity !== undefined && style.opacity < 1) {
    ctx.globalAlpha = Math.max(0, style.opacity);
  }

  let lines = wrapText(ctx, text, width, tracking, style.size);
  if (style.maxLines !== undefined && lines.length > style.maxLines) {
    lines = lines.slice(0, style.maxLines);
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined) continue;
    const lineWidth = measureLine(ctx, line, tracking, style.size);
    let startX = x;
    if (align === 'center') startX = x + (width - lineWidth) / 2;
    else if (align === 'right') startX = x + width - lineWidth;
    drawTrackedLine(ctx, line, startX, y + i * lineHeight, tracking, style.size);
  }

  ctx.restore();
  return lines.length * lineHeight;
}

/** Đợi font sẵn sàng trước khi render lần đầu — tránh ảnh xuất bị font dự phòng. */
export async function ensureFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('400 48px "Fraunces Variable"'),
      document.fonts.load('italic 400 48px "Fraunces Variable"'),
      document.fonts.load('400 16px "Inter Variable"'),
      document.fonts.load('600 16px "Inter Variable"'),
      document.fonts.load('400 16px "Roboto Mono"'),
      document.fonts.load('500 16px "Roboto Mono"'),
    ]);
  } catch {
    // Nếu font lỗi, canvas sẽ dùng font dự phòng — không chặn ứng dụng.
  }
}
