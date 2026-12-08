import { isKnownPreset } from '../color/presets';
import { countSlots, getTemplate } from '../templates';
import type {
  Overlay,
  OverlayFont,
  PhotoAdjustment,
  PhotoLayer,
  PhotoTransform,
  SnaporaDocument,
  StickerShape,
  StickerOverlay,
  TextOverlay,
} from '../types';
import { NEUTRAL_ADJUSTMENT, createId, createSlotContent } from './document';

/**
 * Các phép biến đổi document đều là hàm thuần: nhận document, trả document mới.
 * Nhờ vậy undo/redo chỉ cần giữ ảnh chụp của document, và test không cần DOM.
 */

const touch = (doc: SnaporaDocument, now: number): SnaporaDocument => ({ ...doc, updatedAt: now });

function withSlot(
  doc: SnaporaDocument,
  index: number,
  updater: (slot: SnaporaDocument['slots'][number]) => SnaporaDocument['slots'][number],
  now: number,
): SnaporaDocument {
  if (index < 0 || index >= doc.slots.length) return doc;
  const slots = doc.slots.slice();
  const current = slots[index];
  if (!current) return doc;
  slots[index] = updater(current);
  return { ...doc, slots, updatedAt: now };
}

export function setSlotPhoto(
  doc: SnaporaDocument,
  index: number,
  photoId: string,
  now = Date.now(),
): SnaporaDocument {
  return withSlot(
    doc,
    index,
    (slot) => ({ ...slot, photoId, transform: { ...slot.transform } }),
    now,
  );
}

export function setSlotTransform(
  doc: SnaporaDocument,
  index: number,
  patch: Partial<PhotoTransform>,
  now = Date.now(),
): SnaporaDocument {
  return withSlot(
    doc,
    index,
    (slot) => ({ ...slot, transform: { ...slot.transform, ...patch } }),
    now,
  );
}

export function setSlotAdjustment(
  doc: SnaporaDocument,
  index: number,
  patch: Partial<PhotoAdjustment>,
  now = Date.now(),
): SnaporaDocument {
  return withSlot(
    doc,
    index,
    (slot) => ({ ...slot, adjustment: { ...slot.adjustment, ...patch } }),
    now,
  );
}

export function resetSlot(doc: SnaporaDocument, index: number, now = Date.now()): SnaporaDocument {
  return withSlot(
    doc,
    index,
    (slot) => ({
      photoId: slot.photoId,
      transform: { zoom: 1, offsetX: 0, offsetY: 0, rotate: 0, flipX: false, flipY: false },
      adjustment: { ...NEUTRAL_ADJUSTMENT },
    }),
    now,
  );
}

/** Áp cùng một điều chỉnh cho mọi khung — dùng cho "apply to all". */
export function applyAdjustmentToAll(
  doc: SnaporaDocument,
  patch: Partial<PhotoAdjustment>,
  now = Date.now(),
): SnaporaDocument {
  return {
    ...doc,
    slots: doc.slots.map((slot) => ({
      ...slot,
      adjustment: { ...slot.adjustment, ...patch },
    })),
    updatedAt: now,
  };
}

export function swapSlots(
  doc: SnaporaDocument,
  from: number,
  to: number,
  now = Date.now(),
): SnaporaDocument {
  if (from === to) return doc;
  if (from < 0 || to < 0 || from >= doc.slots.length || to >= doc.slots.length) return doc;
  const slots = doc.slots.slice();
  const a = slots[from];
  const b = slots[to];
  if (!a || !b) return doc;
  slots[from] = b;
  slots[to] = a;
  return { ...doc, slots, updatedAt: now };
}

export function setFilter(doc: SnaporaDocument, filterId: string, now = Date.now()): SnaporaDocument {
  if (!isKnownPreset(filterId) || doc.filterId === filterId) return doc;
  return { ...doc, filterId, updatedAt: now };
}

/**
 * Đổi template. Ảnh đã chụp được giữ theo chỉ số khung khi template mới
 * có cùng hoặc nhiều khung hơn; khung dư bị bỏ nhưng ảnh gốc vẫn nằm trong storage.
 */
export function setTemplate(
  doc: SnaporaDocument,
  templateId: string,
  now = Date.now(),
): SnaporaDocument {
  if (doc.templateId === templateId) return doc;
  const previous = getTemplate(doc.templateId);
  const template = getTemplate(templateId);
  const expected = countSlots(template);
  const slots = Array.from({ length: expected }, (_, index) => {
    const existing = doc.slots[index];
    return existing
      ? { photoId: existing.photoId, transform: { ...existing.transform }, adjustment: { ...existing.adjustment } }
      : createSlotContent();
  });
  // Overlay giữ toạ độ tuyệt đối; nếu canvas mới nhỏ hơn thì kéo chúng vào trong
  // thay vì để lớp biến mất ngoài khung.
  const overlays = doc.overlays.map((overlay) => ({
    ...overlay,
    x: Math.min(Math.max(overlay.x, 0), template.width),
    y: Math.min(Math.max(overlay.y, 0), template.height),
  }));

  // Ảnh tự do co giãn theo tỉ lệ canvas để bố cục nhóm không bị lệch khi đổi khung.
  const scaleX = template.width / previous.width;
  const scaleY = template.height / previous.height;
  const photoLayers =
    scaleX === 1 && scaleY === 1
      ? doc.photoLayers
      : doc.photoLayers.map((layer) => ({
          ...layer,
          x: layer.x * scaleX,
          y: layer.y * scaleY,
          w: layer.w * scaleX,
          h: layer.h * scaleY,
          radius: layer.radius * Math.min(scaleX, scaleY),
          border: { ...layer.border, width: layer.border.width * Math.min(scaleX, scaleY) },
        }));

  return { ...doc, templateId: template.id, slots, overlays, photoLayers, updatedAt: now };
}

export function setCaption(doc: SnaporaDocument, caption: string, now = Date.now()): SnaporaDocument {
  const next = caption.slice(0, 120);
  if (next === doc.caption) return doc;
  return { ...doc, caption: next, updatedAt: now };
}

export interface TextOverlayInput {
  x: number;
  y: number;
  size: number;
  text?: string;
  font?: OverlayFont;
  color?: string;
  align?: TextOverlay['align'];
  tracking?: number;
  uppercase?: boolean;
}

export function createTextOverlay(input: TextOverlayInput): TextOverlay {
  return {
    id: createId('ov'),
    kind: 'text',
    x: input.x,
    y: input.y,
    size: input.size,
    rotation: 0,
    opacity: 1,
    color: input.color ?? '#FFFFFF',
    text: input.text ?? '',
    font: input.font ?? 'display',
    align: input.align ?? 'center',
    tracking: input.tracking ?? 0,
    uppercase: input.uppercase ?? false,
  };
}

export function createStickerOverlay(
  shape: StickerShape,
  x: number,
  y: number,
  size: number,
  color = '#FF5635',
): StickerOverlay {
  return {
    id: createId('ov'),
    kind: 'sticker',
    x,
    y,
    size,
    rotation: 0,
    opacity: 1,
    color,
    shape,
  };
}

/** Patch cho overlay: hợp các trường của text và sticker, tất cả tuỳ chọn. */
export type OverlayPatch = Partial<TextOverlay> & Partial<StickerOverlay>;

export function addOverlay(doc: SnaporaDocument, overlay: Overlay, now = Date.now()): SnaporaDocument {
  return { ...doc, overlays: [...doc.overlays, overlay], updatedAt: now };
}

export function updateOverlay(
  doc: SnaporaDocument,
  id: string,
  patch: OverlayPatch,
  now = Date.now(),
): SnaporaDocument {
  let changed = false;
  const overlays = doc.overlays.map((overlay) => {
    if (overlay.id !== id) return overlay;
    changed = true;
    return { ...overlay, ...patch } as Overlay;
  });
  if (!changed) return doc;
  return { ...doc, overlays, updatedAt: now };
}

export function removeOverlay(doc: SnaporaDocument, id: string, now = Date.now()): SnaporaDocument {
  const overlays = doc.overlays.filter((overlay) => overlay.id !== id);
  if (overlays.length === doc.overlays.length) return doc;
  return { ...doc, overlays, updatedAt: now };
}

export function duplicateOverlay(doc: SnaporaDocument, id: string, now = Date.now()): SnaporaDocument {
  const source = doc.overlays.find((overlay) => overlay.id === id);
  if (!source) return doc;
  const copy: Overlay = { ...source, id: createId('ov'), x: source.x + 24, y: source.y + 24 };
  return { ...doc, overlays: [...doc.overlays, copy], updatedAt: now };
}

// ---------------------------------------------------------------- composition

/** Đổi nền tác phẩm. Chỉ ghi lịch sử khi thực sự có thay đổi. */
export function setBackground(
  doc: SnaporaDocument,
  patch: Partial<SnaporaDocument['background']>,
  now = Date.now(),
): SnaporaDocument {
  const background = { ...doc.background, ...patch };
  const keys = Object.keys(patch) as (keyof typeof background)[];
  const unchanged = keys.every((key) => doc.background[key] === background[key]);
  if (unchanged) return doc;
  return { ...doc, background, updatedAt: now };
}

/** Đổi viền tác phẩm. */
export function setFrame(
  doc: SnaporaDocument,
  patch: Partial<SnaporaDocument['frame']>,
  now = Date.now(),
): SnaporaDocument {
  const frame = { ...doc.frame, ...patch };
  const keys = Object.keys(patch) as (keyof typeof frame)[];
  const unchanged = keys.every((key) => doc.frame[key] === frame[key]);
  if (unchanged) return doc;
  return { ...doc, frame, updatedAt: now };
}

export function addPhotoLayer(
  doc: SnaporaDocument,
  layer: PhotoLayer,
  now = Date.now(),
): SnaporaDocument {
  return { ...doc, photoLayers: [...doc.photoLayers, layer], updatedAt: now };
}

export function updatePhotoLayer(
  doc: SnaporaDocument,
  id: string,
  patch: Partial<PhotoLayer>,
  now = Date.now(),
): SnaporaDocument {
  let changed = false;
  const photoLayers = doc.photoLayers.map((layer) => {
    if (layer.id !== id) return layer;
    changed = true;
    // `border` là object lồng; patch một phần vẫn phải giữ phần còn lại.
    const border = patch.border ? { ...layer.border, ...patch.border } : layer.border;
    return { ...layer, ...patch, border };
  });
  if (!changed) return doc;
  return { ...doc, photoLayers, updatedAt: now };
}

export function removePhotoLayer(
  doc: SnaporaDocument,
  id: string,
  now = Date.now(),
): SnaporaDocument {
  const photoLayers = doc.photoLayers.filter((layer) => layer.id !== id);
  if (photoLayers.length === doc.photoLayers.length) return doc;
  return { ...doc, photoLayers, updatedAt: now };
}

export function duplicatePhotoLayer(
  doc: SnaporaDocument,
  id: string,
  now = Date.now(),
): SnaporaDocument {
  const source = doc.photoLayers.find((layer) => layer.id === id);
  if (!source) return doc;
  const copy: PhotoLayer = {
    ...source,
    id: createId('pl'),
    x: source.x + 32,
    y: source.y + 32,
    transform: { ...source.transform },
    adjustment: { ...source.adjustment },
    border: { ...source.border },
  };
  return { ...doc, photoLayers: [...doc.photoLayers, copy], updatedAt: now };
}

/** Di chuyển một lớp ảnh trong chồng lớp. `delta` dương = lên trên. */
export function movePhotoLayer(
  doc: SnaporaDocument,
  id: string,
  delta: number,
  now = Date.now(),
): SnaporaDocument {
  const index = doc.photoLayers.findIndex((layer) => layer.id === id);
  if (index < 0) return doc;
  const target = Math.min(Math.max(index + delta, 0), doc.photoLayers.length - 1);
  if (target === index) return doc;
  const photoLayers = doc.photoLayers.slice();
  const [layer] = photoLayers.splice(index, 1);
  if (!layer) return doc;
  photoLayers.splice(target, 0, layer);
  return { ...doc, photoLayers, updatedAt: now };
}

/** Di chuyển overlay trong chồng lớp. `delta` dương = lên trên. */
export function moveOverlay(
  doc: SnaporaDocument,
  id: string,
  delta: number,
  now = Date.now(),
): SnaporaDocument {
  const index = doc.overlays.findIndex((overlay) => overlay.id === id);
  if (index < 0) return doc;
  const target = Math.min(Math.max(index + delta, 0), doc.overlays.length - 1);
  if (target === index) return doc;
  const overlays = doc.overlays.slice();
  const [overlay] = overlays.splice(index, 1);
  if (!overlay) return doc;
  overlays.splice(target, 0, overlay);
  return { ...doc, overlays, updatedAt: now };
}

/** Thay toàn bộ danh sách lớp ảnh — dùng khi áp bố cục nhóm. */
export function setPhotoLayers(
  doc: SnaporaDocument,
  photoLayers: PhotoLayer[],
  now = Date.now(),
): SnaporaDocument {
  return { ...doc, photoLayers, updatedAt: now };
}

export { touch };