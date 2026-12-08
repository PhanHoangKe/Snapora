import { useEffect, useState } from 'react';
import { createBackground, createFrame, createSlotContent } from '../core/document/document';
import { getTemplate } from '../core/templates';
import { countSlots } from '../core/templates/types';
import type { PhotoId, SnaporaDocument, SlotContent } from '../core/types';

/**
 * Nội dung minh hoạ cho trang chủ và thư viện template.
 *
 * Ảnh là tài sản gốc của dự án (xem `public/demo`). Chúng được render qua đúng
 * engine của sản phẩm, nên ảnh minh hoạ không thể "đẹp hơn thực tế".
 */
export const DEMO_PHOTO_URLS = [
  '/demo/frame-01.jpg',
  '/demo/frame-02.jpg',
  '/demo/frame-03.jpg',
] as const;

/** Filter mặc định cho từng template khi hiển thị trong thư viện. */
const TEMPLATE_FILTER: Record<string, string> = {
  'korean-four-cut': 'portra',
  'classic-strip': 'original',
  polaroid: 'warm-vintage',
  'film-roll': 'disposable',
  editorial: 'cinema',
  duo: 'original',
  grid: 'pastel',
  'mono-portrait': 'mono',
  'vintage-postcard': 'warm-vintage',
  birthday: 'portra',
  graduation: 'cool-tone',
  'y2k-stack': 'high-contrast',
  'christmas-grid': 'cool-tone',
};

/** Chú thích mặc định cho ảnh minh hoạ; UI truyền bản dịch của mình vào. */
export const DEMO_CAPTION = '';

function slotFor(index: number): SlotContent {
  const url = DEMO_PHOTO_URLS[index % DEMO_PHOTO_URLS.length] ?? DEMO_PHOTO_URLS[0];
  const slot = createSlotContent(url);
  // Khung lặp lại dùng cú pháp khác để dải ảnh không bị trùng nhàm.
  if (index >= DEMO_PHOTO_URLS.length) {
    slot.transform = { ...slot.transform, zoom: 1.62, offsetY: -0.14, offsetX: 0.06 };
  }
  return slot;
}

/** Document minh hoạ cho một template. */
export function buildDemoDocument(
  templateId: string,
  filterId?: string,
  caption: string = DEMO_CAPTION,
): SnaporaDocument {
  const template = getTemplate(templateId);
  const slots = Array.from({ length: countSlots(template) }, (_, index) => slotFor(index));
  const now = Date.now();

  return {
    id: `demo_${template.id}`,
    schemaVersion: 2,
    templateId: template.id,
    filterId: filterId ?? TEMPLATE_FILTER[template.id] ?? 'original',
    slots,
    overlays: [],
    background: createBackground(),
    frame: createFrame(),
    photoLayers: [],
    caption,
    createdAt: now,
    updatedAt: now,
  };
}

// ------------------------------------------------------------------ loading

const imageCache = new Map<string, HTMLImageElement>();
let loadPromise: Promise<void> | null = null;

function loadImages(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = Promise.all(
    DEMO_PHOTO_URLS.map(
      (url) =>
        new Promise<void>((resolve) => {
          const existing = imageCache.get(url);
          if (existing?.complete) {
            resolve();
            return;
          }
          const image = new Image();
          image.decoding = 'async';
          image.onload = () => {
            imageCache.set(url, image);
            resolve();
          };
          image.onerror = () => resolve();
          image.src = url;
        }),
    ),
  ).then(() => undefined);
  return loadPromise;
}

export interface DemoPhotos {
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  ready: boolean;
}

/** Tải ảnh minh hoạ một lần cho toàn bộ phiên. */
export function useDemoPhotos(): DemoPhotos {
  const [ready, setReady] = useState(() => imageCache.size === DEMO_PHOTO_URLS.length);

  useEffect(() => {
    let cancelled = false;
    if (imageCache.size === DEMO_PHOTO_URLS.length) {
      setReady(true);
      return;
    }
    void loadImages().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const photos = new Map<PhotoId, CanvasImageSource>();
  for (const [url, image] of imageCache) {
    if (image.complete && image.naturalWidth > 0) photos.set(url, image);
  }

  return { photos, ready };
}
