/**
 * Sinh khung cho Snapora Motion từ document có sẵn.
 *
 * Không dựng lại ảnh bằng một engine riêng: mọi khung đều đi qua
 * `renderToCanvas` — hàm duy nhất vẽ preview và ảnh xuất tĩnh. Chỉ có ba thứ
 * được đổi giữa các khung: ảnh trong ô, độ mờ của overlay và phép biến đổi
 * ảnh (Ken Burns nhẹ). Nhờ vậy film, chữ, sticker và bố cục của Motion luôn
 * giống hệt tấm ảnh tĩnh người dùng đang thấy.
 */

import { createSlotContent } from '../document/document';
import { renderToCanvas } from '../render/renderer';
import type { FilterCache } from '../render/filterCache';
import type { Locale } from '../../i18n';
import type { PhotoId, SnaporaDocument } from '../types';
import type { Template } from '../templates/types';
import { getTemplate } from '../templates';
import { motionTemplate, scaleOverlays } from './templates';

export type MotionMode = 'gif' | 'boomerang' | 'strip' | 'video' | 'cinematic' | 'social';

export const MOTION_MODES: readonly MotionMode[] = [
  'gif',
  'boomerang',
  'strip',
  'video',
  'cinematic',
  'social',
];

/** Cấu hình hiển thị/định dạng của từng chế độ. */
export const MOTION_CONFIG: Record<
  MotionMode,
  { width: number; height: number; fps: number; frames: number; animatedImage: boolean }
> = {
  gif: { width: 360, height: 540, fps: 10, frames: 8, animatedImage: true },
  boomerang: { width: 360, height: 540, fps: 12, frames: 8, animatedImage: true },
  strip: { width: 480, height: 0, fps: 8, frames: 8, animatedImage: true },
  video: { width: 640, height: 360, fps: 12, frames: 24, animatedImage: false },
  cinematic: { width: 640, height: 360, fps: 12, frames: 36, animatedImage: false },
  social: { width: 480, height: 854, fps: 12, frames: 24, animatedImage: false },
};

export interface MotionFrame {
  canvas: HTMLCanvasElement;
  release: () => void;
}

export interface MotionOptions {
  doc: SnaporaDocument;
  images: ReadonlyMap<PhotoId, CanvasImageSource>;
  filterCache?: FilterCache;
  locale: Locale;
  mode: MotionMode;
  /** Giới hạn cứng để không làm tràn RAM trên thiết bị yếu. */
  maxFrames?: number;
}

function filledPhotoIds(doc: SnaporaDocument, images: ReadonlyMap<PhotoId, CanvasImageSource>): PhotoId[] {
  return doc.slots
    .map((slot) => slot.photoId)
    .filter((id): id is PhotoId => Boolean(id) && images.has(id as PhotoId));
}

/** Chuỗi chỉ số ảnh cho từng chế độ. */
export function motionSequence(mode: MotionMode, count: number, frames: number): number[] {
  if (count <= 0) return [];
  const out: number[] = [];
  for (let index = 0; index < frames; index += 1) {
    if (mode === 'boomerang') {
      const cycle = count * 2 - 2;
      const step = index % Math.max(1, cycle);
      // count=3 → chu kỳ 4: 0,1,2,1. Trừ 1 ở đây sẽ lặp đầu chuỗi (0,1,2,0).
      out.push(step < count ? step : cycle - step);
    } else if (mode === 'gif') {
      out.push(index % count);
    } else {
      out.push(index % count);
    }
  }
  return out;
}

/**
 * Tạo các khung. Người gọi phải gọi `release()` từng khung sau khi mã hoá.
 */
export function buildMotionFrames(options: MotionOptions): MotionFrame[] {
  const config = MOTION_CONFIG[options.mode];
  const ids = filledPhotoIds(options.doc, options.images);
  if (ids.length === 0) return [];

  const cap = Math.max(4, Math.min(36, options.maxFrames ?? config.frames));
  const count = Math.min(config.frames, cap);
  const frames: MotionFrame[] = [];
  const sourceTemplate = getTemplate(options.doc.templateId);

  if (options.mode === 'strip') {
    for (let index = 0; index < count; index += 1) {
      const progress = index / Math.max(1, count - 1);
      const pulse = 0.55 + 0.45 * Math.sin(progress * Math.PI * 2 - Math.PI / 2);
      const doc: SnaporaDocument = {
        ...options.doc,
        overlays: options.doc.overlays.map((overlay) => ({
          ...overlay,
          opacity: Math.max(0.1, Math.min(1, overlay.opacity * pulse)),
        })),
      };
      const canvas = renderToCanvas(doc, sourceTemplate, config.width, {
        photos: options.images,
        filterCache: options.filterCache,
        showEmptySlots: false,
        locale: options.locale,
      });
      frames.push({ canvas, release: () => releaseCanvas(canvas) });
    }
    return frames;
  }

  const template: Template = motionTemplate(
    `motion-${options.mode}`,
    config.width,
    config.height,
  );
  const scaleX = config.width / sourceTemplate.width;
  const scaleY = config.height / sourceTemplate.height;
  const sequence = motionSequence(options.mode, ids.length, count);

  for (let index = 0; index < sequence.length; index += 1) {
    const photoId = ids[sequence[index] as number] as PhotoId;
    const progress = index / Math.max(1, sequence.length - 1);
    const base = options.doc.slots[0] ?? createSlotContent();
    const doc: SnaporaDocument = {
      ...options.doc,
      slots: [
        {
          ...base,
          photoId,
          transform:
            options.mode === 'cinematic' || options.mode === 'social'
              ? {
                  ...base.transform,
                  zoom: 1 + progress * 0.06,
                  offsetX: (progress - 0.5) * 0.05,
                }
              : base.transform,
        },
        ...options.doc.slots.slice(1).map((slot) => ({ ...slot, photoId: null })),
      ],
      overlays: scaleOverlays(options.doc.overlays, scaleX, scaleY),
    };
    const canvas = renderToCanvas(doc, template, config.width, {
      photos: options.images,
      filterCache: options.filterCache,
      showEmptySlots: false,
      locale: options.locale,
    });
    frames.push({ canvas, release: () => releaseCanvas(canvas) });
  }
  return frames;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
