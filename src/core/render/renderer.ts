import { AppError } from '../errors';
import { compileFilter } from '../color/pipeline';
import { getPreset } from '../color/presets';
import type { FilmPreset } from '../color/types';
import { DEFAULT_LOCALE, formatDate, presetName, shotsLabel } from '../../i18n';
import type { Locale } from '../../i18n';
import { countSlots } from '../templates/types';
import type {
  EllipseLayer,
  Layer,
  LineLayer,
  PatternLayer,
  RectLayer,
  SlotLayer,
  SprocketLayer,
  Template,
  TextLayer,
} from '../templates/types';
import type { BackgroundSpec, FrameSpec, Overlay, PhotoId, PhotoLayer, SlotContent, SnaporaDocument } from '../types';
import { createCanvas } from '../color/apply';
import { FilterCache } from './filterCache';
import { DEG, fitScale, roundedRectPath } from './geometry';
import { drawPattern, drawSprocket } from './patterns';
import { drawSticker } from './stickers';
import { drawTextBlock, drawTrackedLine, measureLine, resolveFontString } from './text';

export interface RenderOptions {
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  filterCache?: FilterCache;
  /** Hiện dấu cho các khung chưa có ảnh. */
  showEmptySlots?: boolean;
  /** Mốc thời gian dùng cho binding 'date'. Mặc định là doc.updatedAt. */
  date?: number;
  /**
   * Cạnh dài tối đa của bitmap sau khi lọc. Mặc định gần như giữ nguyên độ phân giải
   * gốc để preview và export dùng chung một bitmap.
   */
  filterMaxEdge?: number;
  /** Ngôn ngữ cho các nhãn được vẽ trực tiếp vào ảnh (ngày, tên phim, số khung). */
  locale?: Locale;
}

interface InternalContext {
  template: Template;
  doc: SnaporaDocument;
  preset: FilmPreset;
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  cache: FilterCache;
  showEmptySlots: boolean;
  date: number;
  filterMaxEdge: number;
  locale: Locale;
}

// ---------------------------------------------------------------- background

/**
 * Vẽ nền theo BackgroundSpec.
 *
 * Nếu `kind === 'template'` thì dùng màu nền của template (đã được vẽ trước đó).
 * Transparent trả về sớm để không phủ gì lên.
 */
function drawBackground(
  ctx: CanvasRenderingContext2D,
  bg: BackgroundSpec,
  w: number,
  h: number,
  photos: ReadonlyMap<PhotoId, CanvasImageSource>,
  cache: FilterCache,
  filterMaxEdge: number,
): void {
  if (bg.kind === 'template' || bg.kind === 'transparent') return;

  ctx.save();

  if (bg.kind === 'solid') {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, w, h);
  } else if (bg.kind === 'gradient') {
    // Chuyển đổi góc độ CSS → toạ độ điểm bắt đầu/kết thúc
    const angleDeg = bg.gradientAngle ?? 135;
    const angleRad = angleDeg * DEG;
    // Từ trung tâm theo hướng vector pháp
    const cx = w / 2;
    const cy = h / 2;
    const len = Math.sqrt(w * w + h * h) / 2;
    const x0 = cx - Math.cos(angleRad) * len;
    const y0 = cy - Math.sin(angleRad) * len;
    const x1 = cx + Math.cos(angleRad) * len;
    const y1 = cy + Math.sin(angleRad) * len;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, bg.gradientFrom ?? bg.color);
    grad.addColorStop(1, bg.gradientTo ?? bg.color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (bg.kind === 'image' && bg.photoId) {
    const source = photos.get(bg.photoId);
    if (source) {
      // Dùng preset 'original' (trung tính) để nền không bị áp film của document
      const bgFilter = compileFilter(getPreset('original'), {
        brightness: 0, contrast: 0, saturation: 0, temperature: 0, fade: 0, grain: 0,
      });
      const resolved = cache.resolve(bg.photoId, source, bgFilter, filterMaxEdge);
      const mode = bg.fit ?? 'cover';
      const scale = fitScale(resolved.width, resolved.height, w, h, mode);
      const dw = resolved.width * scale;
      const dh = resolved.height * scale;
      const dx = (w - dw) / 2;
      const dy = (h - dh) / 2;
      if (bg.blur && bg.blur > 0) {
        ctx.filter = `blur(${bg.blur * (w / 600)}px)`;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(resolved.image, dx, dy, dw, dh);
      ctx.filter = 'none';
    }
  }

  // Lớp phủ tối lên nền ảnh để chữ dễ đọc hơn
  if (bg.dim && bg.dim > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, bg.dim)})`;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

// ---------------------------------------------------------------- photo layers

/**
 * Vẽ một lớp ảnh tự do (PhotoLayer).
 *
 * Hỗ trợ các hình cắt: rect, rounded, circle, arch, oval, cutout.
 * `cutout` nghĩa là ảnh đã được tách nền — chỉ vẽ trực tiếp lên canvas
 * vì mặt nạ alpha đã được nhúng vào bitmap tại bước segmentation.
 */
function drawPhotoLayer(
  ctx: CanvasRenderingContext2D,
  layer: PhotoLayer,
  internal: InternalContext,
): void {
  const source = internal.photos.get(layer.photoId);
  if (!source) return;

  const filter = compileFilter(internal.preset, layer.adjustment);
  const resolved = internal.cache.resolve(layer.photoId, source, filter, internal.filterMaxEdge);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));

  // Dịch chuyển tới tâm layer, xoay, rồi vẽ
  ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
  if (layer.rotation) ctx.rotate(layer.rotation * DEG);

  // Bóng đổ
  if (layer.shadow > 0) {
    const shadowBlur = layer.shadow * 36 * (layer.w / 600);
    const shadowOffset = layer.shadow * 12 * (layer.w / 600);
    ctx.shadowColor = `rgba(0,0,0,${layer.shadow * 0.45})`;
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetY = shadowOffset;
  }

  // Áp đường cắt theo hình dạng
  const lx = -layer.w / 2;
  const ly = -layer.h / 2;
  const lw = layer.w;
  const lh = layer.h;

  applyPhotoClip(ctx, layer, lx, ly, lw, lh);

  // Tắt shadow trước khi vẽ ảnh để bóng đổ không bị vẽ 2 lần
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Tính vị trí vẽ ảnh bên trong khung
  const t = layer.transform;
  const base = fitScale(resolved.width, resolved.height, lw, lh, layer.fit ?? 'cover');
  const scale = base * t.zoom;

  ctx.translate(t.offsetX * lw, t.offsetY * lh);
  if (t.rotate) ctx.rotate(t.rotate * DEG);
  if (t.flipX || t.flipY) ctx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    resolved.image,
    (-resolved.width * scale) / 2,
    (-resolved.height * scale) / 2,
    resolved.width * scale,
    resolved.height * scale,
  );

  ctx.restore();

  // Viền quanh layer — vẽ sau clip để không bị clip
  if (layer.border.width > 0) {
    ctx.save();
    ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    if (layer.rotation) ctx.rotate(layer.rotation * DEG);
    applyPhotoClip(ctx, layer, lx, ly, lw, lh);
    ctx.strokeStyle = layer.border.color;
    ctx.lineWidth = layer.border.width * 2; // *2 vì nửa ra ngoài bị clip
    ctx.stroke();
    ctx.restore();
  }
}

/** Áp clipping path theo hình dạng của PhotoLayer. */
function applyPhotoClip(
  ctx: CanvasRenderingContext2D,
  layer: PhotoLayer,
  lx: number,
  ly: number,
  lw: number,
  lh: number,
): void {
  ctx.beginPath();
  switch (layer.shape) {
    case 'circle': {
      const r = Math.min(lw, lh) / 2;
      ctx.ellipse(0, 0, r, r, 0, 0, Math.PI * 2);
      break;
    }
    case 'oval':
      ctx.ellipse(0, 0, lw / 2, lh / 2, 0, 0, Math.PI * 2);
      break;
    case 'arch': {
      const radius = lw / 2;
      ctx.moveTo(lx, ly + radius);
      ctx.arcTo(lx, ly, lx + radius, ly, radius);
      ctx.arcTo(lx + lw, ly, lx + lw, ly + radius, radius);
      ctx.lineTo(lx + lw, ly + lh);
      ctx.lineTo(lx, ly + lh);
      ctx.closePath();
      break;
    }
    case 'rounded':
      roundedRectPath(ctx, lx, ly, lw, lh, layer.radius ?? Math.min(lw, lh) * 0.08);
      break;
    case 'cutout':
      // Ảnh đã có alpha kênh; vẽ toàn bộ khung hình chữ nhật
      ctx.rect(lx, ly, lw, lh);
      break;
    case 'rect':
    default:
      ctx.rect(lx, ly, lw, lh);
      break;
  }
  ctx.clip();
}

// ---------------------------------------------------------------- frame

/**
 * Vẽ viền ngoài cùng lên trên mọi thứ.
 *
 * `inset` cho phép viền lùi vào bên trong thay vì bám sát mép canvas.
 */
function drawFrame(
  ctx: CanvasRenderingContext2D,
  frame: FrameSpec,
  w: number,
  h: number,
): void {
  if (!frame.enabled || frame.width <= 0) return;

  ctx.save();
  const inset = frame.inset ?? 0;
  const x = inset;
  const y = inset;
  const fw = w - inset * 2;
  const fh = h - inset * 2;

  roundedRectPath(ctx, x, y, fw, fh, frame.radius ?? 0);
  ctx.strokeStyle = frame.color;
  ctx.lineWidth = frame.width;
  ctx.stroke();
  ctx.restore();
}

/**
 * Định dạng ngày in trên khung.
 *
 * Dùng `Intl` với ngôn ngữ đang chọn thay vì locale của máy, nên ảnh xuất ra
 * giống hệt nhau trên mọi thiết bị và khớp với ngôn ngữ của giao diện.
 */
export function formatTemplateDate(timestamp: number, locale: Locale = DEFAULT_LOCALE): string {
  return formatDate(locale, timestamp, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function resolveBinding(layer: TextLayer, internal: InternalContext): string {
  switch (layer.binding) {
    case 'caption':
      return internal.doc.caption;
    case 'date':
      return formatTemplateDate(internal.date, internal.locale);
    case 'filterName':
      return presetName(internal.locale, internal.preset.id, internal.preset.name);
    case 'slotCount':
      return shotsLabel(internal.locale, countSlots(internal.template));
    default:
      return layer.text ?? '';
  }
}

function drawSlotLayer(
  ctx: CanvasRenderingContext2D,
  layer: SlotLayer,
  internal: InternalContext,
): void {
  const { w, h } = layer;
  const content: SlotContent | undefined = internal.doc.slots[layer.index];

  ctx.save();
  ctx.translate(layer.x + w / 2, layer.y + h / 2);
  if (layer.rotate) ctx.rotate(layer.rotate * DEG);
  roundedRectPath(ctx, -w / 2, -h / 2, w, h, layer.radius ?? 0);
  ctx.clip();

  ctx.fillStyle = layer.emptyColor ?? '#E8E6DF';
  ctx.fillRect(-w / 2, -h / 2, w, h);

  const photoId = content?.photoId ?? null;
  const source = photoId ? internal.photos.get(photoId) : undefined;

  if (photoId && source && content) {
    const filter = compileFilter(internal.preset, content.adjustment);
    const resolved = internal.cache.resolve(photoId, source, filter, internal.filterMaxEdge);
    const t = content.transform;
    const base = fitScale(resolved.width, resolved.height, w, h, layer.fit ?? 'cover');
    const scale = base * t.zoom;

    ctx.translate(t.offsetX * w, t.offsetY * h);
    if (t.rotate) ctx.rotate(t.rotate * DEG);
    if (t.flipX || t.flipY) ctx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      resolved.image,
      (-resolved.width * scale) / 2,
      (-resolved.height * scale) / 2,
      resolved.width * scale,
      resolved.height * scale,
    );
  } else if (internal.showEmptySlots) {
    const mark = Math.min(w, h) * 0.06;
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)';
    ctx.lineWidth = Math.max(1, mark * 0.16);
    ctx.beginPath();
    ctx.moveTo(-mark, 0);
    ctx.lineTo(mark, 0);
    ctx.moveTo(0, -mark);
    ctx.lineTo(0, mark);
    ctx.stroke();
  }

  ctx.restore();
}

function drawRectLayer(ctx: CanvasRenderingContext2D, layer: RectLayer): void {
  ctx.save();
  if (layer.opacity !== undefined) ctx.globalAlpha = layer.opacity;
  if (layer.rotate) {
    ctx.translate(layer.x + layer.w / 2, layer.y + layer.h / 2);
    ctx.rotate(layer.rotate * DEG);
    ctx.translate(-(layer.x + layer.w / 2), -(layer.y + layer.h / 2));
  }
  roundedRectPath(ctx, layer.x, layer.y, layer.w, layer.h, layer.radius ?? 0);
  if (layer.fill) {
    ctx.fillStyle = layer.fill;
    ctx.fill();
  }
  if (layer.stroke) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = layer.strokeWidth ?? 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawLineLayer(ctx: CanvasRenderingContext2D, layer: LineLayer): void {
  ctx.save();
  if (layer.opacity !== undefined) ctx.globalAlpha = layer.opacity;
  ctx.strokeStyle = layer.color;
  ctx.lineWidth = layer.width ?? 1;
  if (layer.dash) ctx.setLineDash(layer.dash);
  ctx.beginPath();
  ctx.moveTo(layer.x1, layer.y1);
  ctx.lineTo(layer.x2, layer.y2);
  ctx.stroke();
  ctx.restore();
}

function drawEllipseLayer(ctx: CanvasRenderingContext2D, layer: EllipseLayer): void {
  ctx.save();
  if (layer.opacity !== undefined) ctx.globalAlpha = layer.opacity;
  ctx.beginPath();
  ctx.ellipse(
    layer.x + layer.w / 2,
    layer.y + layer.h / 2,
    Math.abs(layer.w / 2),
    Math.abs(layer.h / 2),
    0,
    0,
    Math.PI * 2,
  );
  if (layer.fill) {
    ctx.fillStyle = layer.fill;
    ctx.fill();
  }
  if (layer.stroke) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = layer.strokeWidth ?? 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  internal: InternalContext,
): void {
  const content = resolveBinding(layer, internal);
  if (!content) return;

  const y = layer.anchor === 'middle' ? layer.y - layer.size / 2 : layer.y;

  ctx.save();
  if (layer.rotate) {
    ctx.translate(layer.x + layer.w / 2, layer.y);
    ctx.rotate(layer.rotate * DEG);
    ctx.translate(-(layer.x + layer.w / 2), -layer.y);
  }
  drawTextBlock(ctx, content, layer.x, y, layer.w, {
    font: layer.font,
    size: layer.size,
    weight: layer.weight,
    italic: layer.italic,
    color: layer.color,
    align: layer.align,
    tracking: layer.tracking,
    lineHeight: layer.lineHeight,
    uppercase: layer.uppercase,
    maxLines: layer.maxLines,
    opacity: layer.opacity,
  });
  ctx.restore();
}

function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer, internal: InternalContext): void {
  switch (layer.kind) {
    case 'slot':
      drawSlotLayer(ctx, layer, internal);
      break;
    case 'text':
      drawTextLayer(ctx, layer, internal);
      break;
    case 'rect':
      drawRectLayer(ctx, layer);
      break;
    case 'line':
      drawLineLayer(ctx, layer);
      break;
    case 'ellipse':
      drawEllipseLayer(ctx, layer);
      break;
    case 'sprocket':
      drawSprocket(ctx, layer as SprocketLayer);
      break;
    case 'pattern':
      drawPattern(ctx, layer as PatternLayer);
      break;
    default:
      break;
  }
}

function drawOverlay(ctx: CanvasRenderingContext2D, overlay: Overlay): void {
  ctx.save();
  ctx.translate(overlay.x, overlay.y);
  if (overlay.rotation) ctx.rotate(overlay.rotation * DEG);
  ctx.globalAlpha = overlay.opacity;

  if (overlay.kind === 'text') {
    const text = overlay.uppercase ? overlay.text.toUpperCase() : overlay.text;
    if (text) {
      ctx.font = resolveFontString(overlay.font, overlay.size, 400, false);
      ctx.fillStyle = overlay.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const lines = text.split('\n');
      const lineHeight = overlay.size * 1.18;
      const total = lines.length * lineHeight;
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        const lineWidth = measureLine(ctx, line, overlay.tracking, overlay.size);
        let startX = 0;
        if (overlay.align === 'center') startX = -lineWidth / 2;
        else if (overlay.align === 'right') startX = -lineWidth;
        drawTrackedLine(
          ctx,
          line,
          startX,
          -total / 2 + lineHeight * (i + 0.5),
          overlay.tracking,
          overlay.size,
        );
      }
    }
  } else {
    drawSticker(ctx, overlay.shape, 0, 0, overlay.size, overlay.color);
  }

  ctx.restore();
}

/**
 * Vẽ toàn bộ bố cục lên canvas.
 *
 * Thứ tự vẽ:
 *   1. Nền template (màu cứng của khung) — nền dự phòng khi background = 'template'
 *   2. Background tự dựng (solid / gradient / image) — đè lên nền template
 *   3. Template layers (slot + text + rect + ...) — bố cục cứng của khung
 *   4. Photo layers (ảnh tự do, có thể cutout) — ảnh người dùng thêm ngoài slot
 *   5. Overlay (text + sticker) — lớp trang trí trên cùng
 *   6. Frame (viền ngoài cùng) — luôn trên mọi lớp
 *
 * Canvas phải có kích thước đúng tỷ lệ template; tỉ lệ phóng được suy ra từ
 * `canvas.width / template.width` nên mọi phép biến đổi đều nhất quán.
 */
export function paintDocument(
  canvas: HTMLCanvasElement,
  doc: SnaporaDocument,
  template: Template,
  options: RenderOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AppError('error.canvasUnavailable');

  const scale = canvas.width / template.width;
  const cache = options.filterCache ?? new FilterCache();
  const internal: InternalContext = {
    template,
    doc,
    preset: getPreset(doc.filterId),
    photos: options.photos,
    cache,
    showEmptySlots: options.showEmptySlots ?? true,
    date: options.date ?? doc.updatedAt,
    filterMaxEdge: options.filterMaxEdge ?? 2600,
    locale: options.locale ?? DEFAULT_LOCALE,
  };

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 1. Nền template — dự phòng và cơ sở khi background.kind = 'template'
  ctx.fillStyle = template.background;
  ctx.fillRect(0, 0, template.width, template.height);

  // 2. Background tự dựng (bỏ qua nếu kind = 'template')
  if (doc.background) {
    drawBackground(
      ctx,
      doc.background,
      template.width,
      template.height,
      options.photos,
      cache,
      internal.filterMaxEdge,
    );
  }

  // 3. Template layers (slot, text, rect, v.v.)
  for (const layer of template.layers) {
    drawLayer(ctx, layer, internal);
  }

  // 4. Photo layers — ảnh tự do người dùng thêm vào (có thể cutout, có viền, có bóng)
  if (doc.photoLayers && doc.photoLayers.length > 0) {
    for (const photoLayer of doc.photoLayers) {
      drawPhotoLayer(ctx, photoLayer, internal);
    }
  }

  // 5. Overlay — text và sticker
  for (const overlay of doc.overlays) {
    drawOverlay(ctx, overlay);
  }

  // 6. Frame — viền ngoài cùng, luôn trên mọi lớp
  if (doc.frame) {
    drawFrame(ctx, doc.frame, template.width, template.height);
  }

  ctx.restore();
}

/** Render ra một canvas mới với bề rộng cho trước. */
export function renderToCanvas(
  doc: SnaporaDocument,
  template: Template,
  targetWidth: number,
  options: RenderOptions,
): HTMLCanvasElement {
  const scale = targetWidth / template.width;
  const canvas = createCanvas(template.width * scale, template.height * scale);
  paintDocument(canvas, doc, template, options);
  return canvas;
}
