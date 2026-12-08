import { DEFAULT_FILTER_ID, isKnownPreset } from '../color/presets';
import { clamp } from '../math';
import { countSlots, getTemplate, isKnownTemplate } from '../templates';
import type {
  BackgroundSpec,
  FrameSpec,
  Overlay,
  PhotoAdjustment,
  PhotoLayer,
  PhotoShape,
  PhotoTransform,
  SnaporaDocument,
  SlotContent,
} from '../types';

/**
 * Phiên bản schema.
 *
 * v2 thêm nền tự dựng, viền tác phẩm và ảnh tự do. Mọi tài liệu v1 đọc lên vẫn
 * dùng được: `normalizeDocument` điền giá trị mặc định thay vì từ chối.
 */
export const SCHEMA_VERSION = 2;

export const NEUTRAL_ADJUSTMENT: PhotoAdjustment = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  fade: 0,
  grain: 0,
};

export const IDENTITY_TRANSFORM: PhotoTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotate: 0,
  flipX: false,
  flipY: false,
};

/** Nền mặc định: theo khung. */
export function createBackground(): BackgroundSpec {
  return {
    kind: 'template',
    color: '#FBF6EE',
    gradientFrom: '#FBF6EE',
    gradientTo: '#EADFD2',
    gradientAngle: 135,
    photoId: null,
    fit: 'cover',
    dim: 0,
    blur: 0,
  };
}

/** Viền tác phẩm mặc định: tắt. */
export function createFrame(): FrameSpec {
  return { enabled: false, width: 18, color: '#FDFCF7', radius: 0, inset: 0 };
}

export function createSlotContent(photoId: string | null = null): SlotContent {
  return {
    photoId,
    transform: { ...IDENTITY_TRANSFORM },
    adjustment: { ...NEUTRAL_ADJUSTMENT },
  };
}

export function createId(prefix = 'doc'): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const PHOTO_SHAPES: readonly PhotoShape[] = [
  'rect',
  'rounded',
  'circle',
  'arch',
  'oval',
  'cutout',
];

export interface PhotoLayerInput {
  photoId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  shape?: PhotoShape;
  radius?: number;
  rotation?: number;
  fit?: 'cover' | 'contain';
  borderWidth?: number;
  borderColor?: string;
  shadow?: number;
}

/** Tạo một lớp ảnh tự do với giá trị mặc định hợp lý. */
export function createPhotoLayer(input: PhotoLayerInput): PhotoLayer {
  return {
    id: createId('pl'),
    photoId: input.photoId,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
    rotation: input.rotation ?? 0,
    opacity: 1,
    shape: input.shape ?? 'rounded',
    radius: input.radius ?? 0,
    fit: input.fit ?? 'cover',
    transform: { ...IDENTITY_TRANSFORM },
    adjustment: { ...NEUTRAL_ADJUSTMENT },
    border: {
      width: input.borderWidth ?? 0,
      color: input.borderColor ?? '#FDFCF7',
    },
    shadow: input.shadow ?? 0,
    cutout: false,
    label: input.label ?? '',
  };
}

/** Tạo document rỗng cho một template. */
export function createDocument(templateId: string, filterId = DEFAULT_FILTER_ID): SnaporaDocument {
  const template = getTemplate(templateId);
  const slotCount = countSlots(template);
  const now = Date.now();

  return {
    id: createId('doc'),
    schemaVersion: SCHEMA_VERSION,
    templateId: template.id,
    filterId: isKnownPreset(filterId) ? filterId : DEFAULT_FILTER_ID,
    slots: Array.from({ length: slotCount }, () => createSlotContent()),
    overlays: [],
    background: createBackground(),
    frame: createFrame(),
    photoLayers: [],
    caption: '',
    createdAt: now,
    updatedAt: now,
  };
}

function number(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
}

function string(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, 64) : fallback;
}

function normalizeBackground(raw: unknown): BackgroundSpec {
  const base = createBackground();
  if (!raw || typeof raw !== 'object') return base;
  const value = raw as Partial<BackgroundSpec>;
  const kinds = ['template', 'solid', 'gradient', 'image', 'transparent'] as const;
  const kind = kinds.includes(value.kind as (typeof kinds)[number])
    ? (value.kind as BackgroundSpec['kind'])
    : 'template';
  return {
    kind,
    color: string(value.color, base.color),
    gradientFrom: string(value.gradientFrom, base.gradientFrom),
    gradientTo: string(value.gradientTo, base.gradientTo),
    gradientAngle: number(value.gradientAngle, base.gradientAngle, -360, 360),
    photoId: typeof value.photoId === 'string' ? value.photoId : null,
    fit: value.fit === 'contain' ? 'contain' : 'cover',
    dim: number(value.dim, 0, 0, 1),
    blur: number(value.blur, 0, 0, 80),
  };
}

function normalizeFrame(raw: unknown): FrameSpec {
  const base = createFrame();
  if (!raw || typeof raw !== 'object') return base;
  const value = raw as Partial<FrameSpec>;
  return {
    enabled: value.enabled === true,
    width: number(value.width, base.width, 0, 200),
    color: string(value.color, base.color),
    radius: number(value.radius, 0, 0, 200),
    inset: number(value.inset, 0, 0, 400),
  };
}

function normalizePhotoLayer(
  raw: unknown,
  templateWidth: number,
  templateHeight: number,
): PhotoLayer | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<PhotoLayer>;
  if (typeof value.photoId !== 'string' || value.photoId.length === 0) return null;
  if (typeof value.x !== 'number' || typeof value.y !== 'number') return null;
  if (typeof value.w !== 'number' || typeof value.h !== 'number') return null;
  if (value.w <= 0 || value.h <= 0) return null;

  const shape = PHOTO_SHAPES.includes(value.shape as PhotoShape)
    ? (value.shape as PhotoShape)
    : 'rounded';

  return {
    id: typeof value.id === 'string' ? value.id : createId('pl'),
    photoId: value.photoId,
    x: clamp(value.x, -templateWidth, templateWidth * 2),
    y: clamp(value.y, -templateHeight, templateHeight * 2),
    w: clamp(value.w, 8, templateWidth * 4),
    h: clamp(value.h, 8, templateHeight * 4),
    rotation: number(value.rotation, 0, -360, 360),
    opacity: number(value.opacity, 1, 0, 1),
    shape,
    radius: number(value.radius, 0, 0, Math.max(value.w, value.h) / 2),
    fit: value.fit === 'contain' ? 'contain' : 'cover',
    transform: { ...IDENTITY_TRANSFORM, ...(value.transform ?? {}) },
    adjustment: { ...NEUTRAL_ADJUSTMENT, ...(value.adjustment ?? {}) },
    border: {
      width: number(value.border?.width, 0, 0, 80),
      color: string(value.border?.color, '#FDFCF7'),
    },
    shadow: number(value.shadow, 0, 0, 1),
    cutout: value.cutout === true,
    label: typeof value.label === 'string' ? value.label.slice(0, 40) : '',
  };
}

/** Chuẩn hoá document đọc từ storage: bảo vệ trước dữ liệu cũ hoặc hỏng. */
export function normalizeDocument(input: unknown): SnaporaDocument | null {
  if (!input || typeof input !== 'object') return null;
  const candidate = input as Partial<SnaporaDocument> & { schemaVersion?: unknown };
  if (typeof candidate.id !== 'string') return null;
  if (typeof candidate.templateId !== 'string' || !isKnownTemplate(candidate.templateId)) return null;

  const template = getTemplate(candidate.templateId);
  const expected = countSlots(template);
  const rawSlots = Array.isArray(candidate.slots) ? candidate.slots : [];

  const slots: SlotContent[] = Array.from({ length: expected }, (_, index) => {
    const raw = rawSlots[index];
    if (!raw || typeof raw !== 'object') return createSlotContent();
    return {
      photoId: typeof raw.photoId === 'string' ? raw.photoId : null,
      transform: { ...IDENTITY_TRANSFORM, ...(raw.transform ?? {}) },
      adjustment: { ...NEUTRAL_ADJUSTMENT, ...(raw.adjustment ?? {}) },
    };
  });

  const overlays = Array.isArray(candidate.overlays)
    ? candidate.overlays.filter(isValidOverlay)
    : [];

  const photoLayers = Array.isArray(candidate.photoLayers)
    ? candidate.photoLayers
        .map((layer) => normalizePhotoLayer(layer, template.width, template.height))
        .filter((layer): layer is PhotoLayer => layer !== null)
    : [];

  return {
    id: candidate.id,
    schemaVersion: SCHEMA_VERSION,
    templateId: template.id,
    filterId:
      typeof candidate.filterId === 'string' && isKnownPreset(candidate.filterId)
        ? candidate.filterId
        : DEFAULT_FILTER_ID,
    slots,
    overlays,
    background: normalizeBackground(candidate.background),
    frame: normalizeFrame(candidate.frame),
    photoLayers,
    caption: typeof candidate.caption === 'string' ? candidate.caption.slice(0, 120) : '',
    createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : Date.now(),
    updatedAt: typeof candidate.updatedAt === 'number' ? candidate.updatedAt : Date.now(),
  };
}

function isValidOverlay(value: unknown): value is Overlay {
  if (!value || typeof value !== 'object') return false;
  const o = value as Partial<Overlay>;
  if (typeof o.id !== 'string') return false;
  if (typeof o.x !== 'number' || typeof o.y !== 'number') return false;
  if (o.kind === 'text') return typeof (o as { text?: unknown }).text === 'string';
  if (o.kind === 'sticker') return typeof (o as { shape?: unknown }).shape === 'string';
  return false;
}

/** Số khung đã có ảnh (không tính ảnh tự do). */
export function filledSlotCount(doc: SnaporaDocument): number {
  return doc.slots.reduce((total, slot) => (slot.photoId ? total + 1 : total), 0);
}

/** Có bất kỳ nội dung ảnh nào để xuất chưa. */
export function hasComposition(doc: SnaporaDocument): boolean {
  return filledSlotCount(doc) > 0 || doc.photoLayers.length > 0 || doc.background.kind === 'image';
}

/** Tỉ lệ hoàn thành, dùng cho tiến trình chụp. */
export function completion(doc: SnaporaDocument): number {
  if (doc.slots.length === 0) return 0;
  return filledSlotCount(doc) / doc.slots.length;
}
