/**
 * Ghép ảnh nhóm.
 *
 * Đây là phần quyết định sản phẩm có giống "năm người trong cùng một studio" hay
 * chỉ là "năm ô video xếp cạnh nhau". Bốn việc được làm, theo thứ tự:
 *
 * 1. **Cắt khung** mỗi người theo một quy tắc duy nhất (neo về phía khuôn mặt),
 *    nên mọi người có cùng tỉ lệ đầu–thân.
 * 2. **Cân bằng sáng** từng khung: đo độ sáng và màu trung bình rồi kéo về một
 *    đích chung. Người ngồi trong phòng tối và người ngồi cạnh cửa sổ sẽ có cùng
 *    độ phơi và cùng tông — đây là điều tạo cảm giác "cùng một phòng".
 * 3. **Mặt nạ mềm**: mép tấm mờ dần và chân tan vào vùng sáng, nên không có
 *    đường viền cứng của một khung hình chữ nhật.
 * 4. **Pha màu nền** vào rìa mỗi tấm, rồi **áp một bộ phim duy nhất** lên toàn
 *    bộ tấm ảnh — hậu cảnh riêng của từng người chìm vào nền chung.
 *
 * Toàn bộ phép tính là tất định: cùng một bộ khung vào, cùng một tấm ảnh ra.
 * Nhờ vậy mỗi máy trong phòng tự ghép ảnh từ đúng những byte nó nhận được và
 * mọi người có cùng một tấm ảnh, không cần máy chủ nào tổng hợp hộ.
 */

import { applyFilterToImageData, createCanvas, get2d } from '../color/apply';
import { compileFilterById } from '../color/pipeline';
import { clamp, smoothstep } from '../math';
import { resolveFontString } from '../render/text';
import { formatDate } from '../../i18n';
import type { Locale } from '../../i18n';
import { AppError } from '../errors';
import { computePanels, getGroupLayout, paintOrder, stripMetrics } from './layout';
import type { GroupLayout, PanelShape, PanelSpec } from './layout';
import type { MissingPerson } from './recovery';

/** Neo cắt khung: 0 là mép trên, 1 là mép dưới. 0.42 giữ trọn đầu và vai. */
const FOCUS_Y = 0.42;

export interface GroupFrame {
  peerId: string;
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Một chỗ trong ảnh nhóm: có thể trống.
 *
 * Vị trí được tính theo **số người dự kiến**, không theo số khung nhận được.
 * Nhờ vậy nếu một người mất khung, mọi người khác vẫn đứng nguyên chỗ — thay vì
 * cả nhóm xích lại và mỗi máy ra một bố cục khác nhau.
 */
export type GroupSlot = GroupFrame | null;

export interface ComposeOptions {
  layoutId: string;
  filterId: string;
  /** Dòng chữ in ở chân ảnh — đã được tầng giao diện dịch sẵn. */
  caption: string;
  date: number;
  locale: Locale;
  /** Mỗi phần tử là khung của mọi người trong một lần chụp, đúng thứ tự. */
  shots: GroupSlot[][];
  /** Chỗ không có khung nào để phục hồi — vẽ ô có tên, không vẽ ảnh tưởng tượng. */
  missing?: readonly MissingPerson[];
}

export interface ComposeResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

// --------------------------------------------------------------- toán thuần

export interface ToneSample {
  r: number;
  g: number;
  b: number;
  luma: number;
}

/**
 * Hệ số khuếch đại mỗi kênh để đưa một khung về đích sáng chung.
 *
 * Hai bước: kéo độ sáng trung bình về `target`, rồi bù màu (white balance) một
 * phần — bù hết sẽ làm mất sắc thái ánh sáng của từng phòng, nên chỉ bù 65%.
 * Giới hạn hai đầu để không làm cháy vùng sáng hay bệt vùng tối.
 */
export function computeNormalization(
  sample: ToneSample,
  target = 0.52,
): [number, number, number] {
  const luma = Math.max(sample.luma, 0.05);
  const exposure = clamp(target / luma, 0.72, 1.6);
  const gray = Math.max((sample.r + sample.g + sample.b) / 3, 0.02);
  const balance = (channel: number): number =>
    clamp(Math.pow(gray / Math.max(channel, 0.02), 0.65), 0.9, 1.12);
  return [
    clamp(exposure * balance(sample.r), 0.6, 1.8),
    clamp(exposure * balance(sample.g), 0.6, 1.8),
    clamp(exposure * balance(sample.b), 0.6, 1.8),
  ];
}

/** Có cần cân bằng không — tránh một lượt đọc/ghi điểm ảnh vô ích. */
export function needsNormalization(gains: readonly [number, number, number]): boolean {
  return gains.some((gain) => Math.abs(gain - 1) > 0.02);
}

// ------------------------------------------------------------------ tiện ích

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean;
  const value = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(value)) return `rgba(0,0,0,${alpha})`;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Hình khối của một tấm: vòm nhà nguyện, chữ nhật bo góc, hoặc bầu dục. */
function shapePath(
  ctx: CanvasRenderingContext2D,
  shape: PanelShape,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (shape === 'oval') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
    return;
  }
  if (shape === 'arch') {
    const r = Math.min(w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.arc(x + r, y + r, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    return;
  }
  roundRectPath(ctx, x, y, w, h, Math.min(w, h) * 0.035);
}

function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'right',
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  let total = -tracking;
  for (const char of chars) total += ctx.measureText(char).width + tracking;
  let cursor = align === 'right' ? x - total : x;
  for (const char of chars) {
    ctx.fillText(char, cursor, y);
    cursor += ctx.measureText(char).width + tracking;
  }
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

export async function decodeImage(blob: Blob): Promise<DecodedImage | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      return null;
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('decode-failed'));
      element.src = url;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

// ------------------------------------------------------------------ bối cảnh

export function paintBackdrop(ctx: CanvasRenderingContext2D, layout: GroupLayout): void {
  const { width: w, height: h } = layout;
  const backdrop = layout.backdrop;

  ctx.fillStyle = backdrop.base;
  ctx.fillRect(0, 0, w, h);

  const gx = backdrop.glowCenter[0] * w;
  const gy = backdrop.glowCenter[1] * h;
  const radius = backdrop.glowRadius * Math.max(w, h);
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius);
  glow.addColorStop(0, withAlpha(backdrop.glow, 0.96));
  glow.addColorStop(0.42, withAlpha(backdrop.glow, 0.46));
  glow.addColorStop(1, withAlpha(backdrop.glow, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  if (backdrop.floor) {
    const floorY = backdrop.floorY * h;
    const band = h * 0.07;
    const floor = ctx.createLinearGradient(0, floorY - band, 0, h);
    floor.addColorStop(0, withAlpha(backdrop.floor, 0));
    floor.addColorStop(0.38, withAlpha(backdrop.floor, 0.8));
    floor.addColorStop(1, withAlpha(backdrop.floor, 1));
    ctx.fillStyle = floor;
    ctx.fillRect(0, floorY - band, w, h - floorY + band);
  }

  if (backdrop.vignette > 0) {
    const vignette = ctx.createRadialGradient(
      w / 2,
      h * 0.44,
      Math.min(w, h) * 0.32,
      w / 2,
      h * 0.44,
      Math.max(w, h) * 0.8,
    );
    vignette.addColorStop(0, 'rgba(22,18,13,0)');
    vignette.addColorStop(1, `rgba(22,18,13,${backdrop.vignette})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }
}

// ------------------------------------------------------------------ một tấm

function measureTone(ctx: CanvasRenderingContext2D): ToneSample | null {
  const sample = createCanvas(24, 24);
  const sampleCtx = get2d(sample);
  sampleCtx.drawImage(ctx.canvas, 0, 0, 24, 24);
  let pixels: Uint8ClampedArray;
  try {
    pixels = sampleCtx.getImageData(0, 0, 24, 24).data;
  } catch {
    return null;
  }
  let r = 0;
  let g = 0;
  let b = 0;
  let luma = 0;
  const count = 24 * 24;
  for (let i = 0; i < pixels.length; i += 4) {
    const pr = (pixels[i] ?? 0) / 255;
    const pg = (pixels[i + 1] ?? 0) / 255;
    const pb = (pixels[i + 2] ?? 0) / 255;
    r += pr;
    g += pg;
    b += pb;
    luma += 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;
  }
  sample.width = 0;
  sample.height = 0;
  return { r: r / count, g: g / count, b: b / count, luma: luma / count };
}

function normalizeExposure(ctx: CanvasRenderingContext2D): void {
  const sample = measureTone(ctx);
  if (!sample) return;
  const gains = computeNormalization(sample);
  if (!needsNormalization(gains)) return;

  const [gainR, gainG, gainB] = gains;
  const { width: w, height: h } = ctx.canvas;
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clamp((data[i] ?? 0) * gainR, 0, 255);
    data[i + 1] = clamp((data[i + 1] ?? 0) * gainG, 0, 255);
    data[i + 2] = clamp((data[i + 2] ?? 0) * gainB, 0, 255);
  }
  ctx.putImageData(image, 0, 0);
}

/** Mặt nạ mềm: mép mờ dần, chân tan vào vùng sáng của sàn. */
function applySoftMask(canvas: HTMLCanvasElement, layout: GroupLayout): void {
  const ctx = get2d(canvas);
  const w = canvas.width;
  const h = canvas.height;
  const feather = Math.max(2, w * layout.feather);

  const mask = createCanvas(w, h);
  const maskCtx = get2d(mask);
  maskCtx.fillStyle = '#ffffff';
  maskCtx.filter = `blur(${feather.toFixed(1)}px)`;
  const inset = feather * 1.7;
  shapePath(maskCtx, layout.shape, inset, inset, w - inset * 2, h * 0.74);
  maskCtx.fill();

  maskCtx.filter = 'none';
  const fadeTop = h * 0.72;
  const fade = maskCtx.createLinearGradient(0, fadeTop, 0, h);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.55, 'rgba(255,255,255,0.72)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  maskCtx.fillStyle = fade;
  maskCtx.fillRect(0, fadeTop, w, h - fadeTop);

  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  mask.width = 0;
  mask.height = 0;
}

/** Pha màu nền chung vào rìa tấm để hậu cảnh riêng của mỗi người chìm đi. */
function blendEdges(ctx: CanvasRenderingContext2D, layout: GroupLayout): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const centerY = h * 0.4;
  const inner = Math.min(w, h) * 0.22;
  const outer = Math.max(w, h) * 0.68;
  const wash = ctx.createRadialGradient(w / 2, centerY, inner, w / 2, centerY, outer);
  const tint = layout.backdrop.base;
  wash.addColorStop(0, withAlpha(tint, 0));
  wash.addColorStop(0.55, withAlpha(tint, 0.14));
  wash.addColorStop(1, withAlpha(tint, 0.52));

  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

function renderPanel(
  image: DecodedImage,
  width: number,
  height: number,
  layout: GroupLayout,
): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);

  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    image.source,
    (width - drawWidth) / 2,
    (height - drawHeight) * FOCUS_Y,
    drawWidth,
    drawHeight,
  );

  normalizeExposure(ctx);
  applySoftMask(canvas, layout);
  blendEdges(ctx, layout);

  return canvas;
}

function drawPanel(
  ctx: CanvasRenderingContext2D,
  surface: HTMLCanvasElement,
  panel: PanelSpec,
  layout: GroupLayout,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const w = surface.width;
  const h = surface.height;
  const cx = panel.cx * canvasWidth;
  const top = panel.top * canvasHeight;

  ctx.save();
  ctx.translate(cx, top + h / 2);
  ctx.rotate((panel.rotate * Math.PI) / 180);

  // Bóng đổ: một hình mờ phía sau, hơi thấp hơn, tạo cảm giác tấm đứng trước nền.
  const inset = w * 0.09;
  ctx.save();
  ctx.filter = `blur(${(w * 0.075).toFixed(1)}px)`;
  ctx.fillStyle = 'rgba(26,21,15,0.26)';
  shapePath(ctx, layout.shape, -w / 2 + inset, -h / 2 + inset + h * 0.015, w - inset * 2, h * 0.9);
  ctx.fill();
  ctx.restore();

  ctx.drawImage(surface, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/**
 * Ô thay thế khi một người không gửi được khung.
 *
 * Không dùng ảnh của người khác và không vẽ một bóng người giả làm ảnh thật:
 * ô này mang tên và nhãn rõ ràng, vẫn đứng đúng chỗ nên ảnh không bị xô lệch.
 */
function paintMissingPanel(
  ctx: CanvasRenderingContext2D,
  panel: PanelSpec,
  layout: GroupLayout,
  label: string,
): void {
  const w = panel.width * layout.width;
  const h = panel.height * layout.height;
  if (w < 16 || h < 16) return;
  const cx = panel.cx * layout.width;
  const top = panel.top * layout.height;

  ctx.save();
  ctx.translate(cx, top + h / 2);
  ctx.rotate((panel.rotate * Math.PI) / 180);
  ctx.fillStyle = 'rgba(247,245,239,0.09)';
  ctx.strokeStyle = 'rgba(247,245,239,0.45)';
  ctx.lineWidth = Math.max(1, w * 0.004);
  shapePath(ctx, layout.shape, -w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.stroke();

  const size = Math.max(10, Math.round(h * 0.045));
  ctx.font = resolveFontString('mono', size);
  ctx.fillStyle = 'rgba(247,245,239,0.82)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const maxWidth = w * 0.84;
  let text = label;
  while (text.length > 4 && ctx.measureText(text).width > maxWidth) {
    text = `${text.slice(0, -2)}…`;
  }
  ctx.fillText(text, 0, 0, maxWidth);
  ctx.restore();
}

function paintScene(
  layout: GroupLayout,
  slots: readonly GroupSlot[],
  images: readonly (DecodedImage | null)[],
  missing: readonly MissingPerson[],
): HTMLCanvasElement {
  const canvas = createCanvas(layout.width, layout.height);
  const ctx = get2d(canvas);
  paintBackdrop(ctx, layout);

  // Bố cục tính theo số chỗ, không theo số ảnh thật sự có.
  const panels = computePanels(layout, slots.length);
  for (const index of paintOrder(panels)) {
    const panel = panels[index];
    const image = images[index];
    if (!panel || !image) continue;
    const width = Math.round(panel.width * layout.width);
    const height = Math.round(panel.height * layout.height);
    if (width < 16 || height < 16) continue;

    const surface = renderPanel(image, width, height, layout);
    drawPanel(ctx, surface, panel, layout, layout.width, layout.height);
    surface.width = 0;
    surface.height = 0;
  }

  for (const person of missing) {
    if (slots[person.index]) continue;
    const panel = panels[person.index];
    if (panel) paintMissingPanel(ctx, panel, layout, person.label);
  }

  return canvas;
}

// ------------------------------------------------------------------ dải ảnh

function paintStripChrome(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  top: number,
  margin: number,
  options: ComposeOptions,
): void {
  const holeWidth = Math.round(margin * 0.34);
  const holeHeight = Math.round(holeWidth * 0.7);
  const step = holeHeight * 2.2;
  ctx.fillStyle = 'rgba(247,245,239,0.9)';
  for (let y = top * 0.55; y < height - margin * 0.4; y += step) {
    roundRectPath(ctx, margin * 0.5 - holeWidth / 2, y, holeWidth, holeHeight, holeHeight * 0.3);
    ctx.fill();
    roundRectPath(
      ctx,
      width - margin * 0.5 - holeWidth / 2,
      y,
      holeWidth,
      holeHeight,
      holeHeight * 0.3,
    );
    ctx.fill();
  }

  const labelSize = Math.round(height * 0.011);
  ctx.font = resolveFontString('mono', labelSize);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(247,245,239,0.62)';
  drawTracked(ctx, 'SNAPORA', margin, top * 0.55, labelSize * 0.42, 'left');
  drawTracked(
    ctx,
    formatDate(options.locale, options.date, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    width - margin,
    top * 0.55,
    labelSize * 0.42,
    'right',
  );

  ctx.fillStyle = 'rgba(247,245,239,0.82)';
  drawTracked(ctx, options.caption.toUpperCase(), margin, height - margin * 0.52, labelSize * 0.42, 'left');
}

// ------------------------------------------------------------------ xuất ảnh

/**
 * Bảo đảm luôn có đủ số lần chụp mà bố cục yêu cầu.
 *
 * Nếu một lần chụp mất trắng (mạng đứt đúng lúc), lặp lại lần gần nhất thay vì
 * ghép ra một tấm thiếu khung — kích thước ảnh cũng nhờ vậy luôn khớp với khung
 * ảnh ẩn dùng khi lưu.
 */
function normalizeShots(shots: readonly GroupSlot[][], required: number): GroupSlot[][] {
  const rows = shots.filter((shot) => shot.length > 0).map((shot) => [...shot]);
  if (rows.length === 0) return rows;
  while (rows.length < required) {
    rows.push([...(rows[rows.length - 1] as GroupSlot[])]);
  }
  return rows.slice(0, Math.max(required, 1));
}

/**
 * Xếp khung đã nhận vào đúng chỗ của từng người.
 *
 * Đầu vào là **thứ tự chỗ ngồi đã chốt** và bản đồ khung theo lần chụp. Đầu ra
 * luôn có đúng `order.length` phần tử cho mỗi lần chụp, chỗ trống là `null`.
 *
 * Đây là hàm thuần tách khỏi phần vẽ, để kiểm chứng được rằng thiếu một khung
 * **không** làm xô lệch vị trí của những người còn lại.
 */
export function arrangeSlots(
  order: readonly string[],
  byShot: ReadonlyMap<number, ReadonlyMap<string, GroupFrame>>,
  shots: number,
): GroupSlot[][] {
  const rows: GroupSlot[][] = [];
  for (let shot = 0; shot < Math.max(1, shots); shot += 1) {
    const bucket = byShot.get(shot);
    rows.push(order.map((id) => bucket?.get(id) ?? null));
  }
  return rows;
}

/**
 * Ghép toàn bộ khung hình thành một tấm ảnh nhóm.
 *
 * Trả về canvas ở độ phân giải thiết kế của bố cục (không phải kích thước hiển
 * thị), nên ảnh tải về đủ nét để in.
 */
export async function composeGroupPhoto(options: ComposeOptions): Promise<ComposeResult> {
  const layout = getGroupLayout(options.layoutId);
  const shots = normalizeShots(options.shots, layout.shots);
  const first = shots[0];
  if (!first) throw new AppError('error.unknown');

  const decoded = await Promise.all(
    shots.map((shot) =>
      Promise.all(
        shot.map((frame) => (frame ? decodeImage(frame.blob) : Promise.resolve(null))),
      ),
    ),
  );

  try {
    const scenes = shots.map((shot, index) =>
      paintScene(layout, shot, decoded[index] ?? [], options.missing ?? []),
    );

    let canvas: HTMLCanvasElement;
    if (layout.shots > 1 && scenes.length > 1) {
      const metrics = stripMetrics(layout);
      const { margin, gap, top, width, height } = metrics;

      canvas = createCanvas(width, height);
      const ctx = get2d(canvas);
      ctx.fillStyle = '#121110';
      ctx.fillRect(0, 0, width, height);

      scenes.forEach((scene, index) => {
        const y = top + index * (layout.height + gap);
        ctx.drawImage(scene, margin, y, layout.width, layout.height);
        ctx.strokeStyle = 'rgba(247,245,239,0.16)';
        ctx.lineWidth = Math.max(1, margin * 0.012);
        ctx.strokeRect(margin, y, layout.width, layout.height);
      });

      paintStripChrome(ctx, width, height, top, margin, options);
      for (const scene of scenes) {
        scene.width = 0;
        scene.height = 0;
      }
    } else {
      canvas = scenes[0] as HTMLCanvasElement;
      paintCaption(get2d(canvas), layout, options);
    }

    const filter = compileFilterById(options.filterId);
    const ctx = get2d(canvas);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyFilterToImageData(image, filter, { seed: 5 });
    ctx.putImageData(image, 0, 0);

    return { canvas, width: canvas.width, height: canvas.height };
  } finally {
    for (const shot of decoded) {
      for (const image of shot) image?.release();
    }
  }
}

function paintCaption(
  ctx: CanvasRenderingContext2D,
  layout: GroupLayout,
  options: ComposeOptions,
): void {
  const w = layout.width;
  const h = layout.height;
  const size = Math.round(h * 0.021);
  const margin = Math.round(w * 0.036);
  const baseline = h - margin * 0.42;

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.font = resolveFontString('mono', size);
  ctx.fillStyle = 'rgba(28,23,17,0.74)';
  drawTracked(ctx, options.caption.toUpperCase(), margin, baseline, size * 0.24, 'left');

  ctx.fillStyle = 'rgba(28,23,17,0.46)';
  drawTracked(
    ctx,
    formatDate(options.locale, options.date, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    w - margin,
    baseline,
    size * 0.24,
    'right',
  );
  ctx.restore();
}

/** Độ tương phản tổng thể của một tấm — dùng để chọn nền chữ khi hiển thị. */
export function canvasAverageLuma(canvas: HTMLCanvasElement): number {
  const ctx = get2d(canvas);
  const sample = measureTone(ctx);
  return sample ? smoothstep(0, 1, sample.luma) : 0.5;
}
