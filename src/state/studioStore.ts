import { createDocument } from '../core/document/document';
import type { PhotoAsset, PhotoId, SnaporaDocument } from '../core/types';
import { loadPhotosForSession, savePhoto } from '../core/storage/repository';

interface PhotoEntry {
  asset: PhotoAsset;
  url: string;
  image: HTMLImageElement | null;
  status: 'loading' | 'ready' | 'error';
}

const HISTORY_LIMIT = 60;
const COALESCE_MS = 500;

/**
 * Kho trạng thái của studio.
 *
 * Document là nguồn dữ liệu chuẩn duy nhất; mọi thay đổi đi qua `update()` nên
 * undo/redo và autosave không bao giờ lệch với những gì đang hiển thị.
 * Ảnh gốc được quản lý riêng để có thể thu hồi Object URL đúng lúc.
 */
export class StudioStore {
  private doc: SnaporaDocument;
  private past: SnaporaDocument[] = [];
  private future: SnaporaDocument[] = [];
  private photos = new Map<PhotoId, PhotoEntry>();
  private listeners = new Set<() => void>();
  private version = 0;
  private coalesceKey: string | null = null;
  private coalesceAt = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(templateId?: string) {
    this.doc = createDocument(templateId ?? 'korean-four-cut');
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  private notify(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  get document(): SnaporaDocument {
    return this.doc;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Áp một phép biến đổi lên document.
   * `coalesceKey` gộp các thay đổi liên tiếp (kéo slider) thành một bước undo.
   */
  update(mutator: (doc: SnaporaDocument) => SnaporaDocument, coalesceKey?: string): void {
    const next = mutator(this.doc);
    if (next === this.doc) return;

    const now = Date.now();
    const shouldCoalesce =
      coalesceKey !== undefined &&
      this.coalesceKey === coalesceKey &&
      now - this.coalesceAt < COALESCE_MS;

    if (!shouldCoalesce) {
      this.past.push(this.doc);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
    }

    this.coalesceKey = coalesceKey ?? null;
    this.coalesceAt = now;
    this.doc = next;
    this.notify();
    this.scheduleSave();
  }

  /** Thay document mà không ghi lịch sử (dùng khi mở phiên đã lưu). */
  replace(doc: SnaporaDocument): void {
    this.doc = doc;
    this.past = [];
    this.future = [];
    this.coalesceKey = null;
    this.notify();
  }

  undo(): void {
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.doc);
    this.doc = previous;
    this.coalesceKey = null;
    this.notify();
    this.scheduleSave();
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.doc);
    this.doc = next;
    this.coalesceKey = null;
    this.notify();
    this.scheduleSave();
  }

  // ---------------------------------------------------------------- photos

  private addEntry(asset: PhotoAsset): PhotoEntry {
    const url = URL.createObjectURL(asset.blob);
    const image = new Image();
    image.decoding = 'async';
    const entry: PhotoEntry = { asset, url, image: null, status: 'loading' };

    image.onload = () => {
      entry.image = image;
      entry.status = 'ready';
      this.notify();
    };
    image.onerror = () => {
      entry.status = 'error';
      this.notify();
    };
    image.src = url;

    this.photos.set(asset.id, entry);
    return entry;
  }

  /** Lưu ảnh vào storage và đưa vào bộ nhớ để render ngay. */
  async addPhoto(
    blob: Blob,
    options: { sessionId: string; slotIndex: number; width: number; height: number; source: PhotoAsset['source']; mirrored: boolean },
  ): Promise<PhotoAsset> {
    const asset: PhotoAsset = {
      id: `ph_${crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`}`,
      sessionId: options.sessionId,
      slotIndex: options.slotIndex,
      blob,
      width: options.width,
      height: options.height,
      createdAt: Date.now(),
      source: options.source,
      mirrored: options.mirrored,
    };

    this.addEntry(asset);
    this.notify();

    try {
      await savePhoto(asset);
    } catch {
      // Lưu thất bại không chặn việc chỉnh sửa trong phiên hiện tại.
    }

    return asset;
  }

  /** Nạp ảnh của một phiên từ storage. */
  async hydrateSessionPhotos(sessionId: string): Promise<void> {
    const assets = await loadPhotosForSession(sessionId);
    let added = false;
    for (const asset of assets) {
      if (this.photos.has(asset.id)) continue;
      this.addEntry(asset);
      added = true;
    }
    if (added) this.notify();
  }

  /** Bổ sung ảnh cho document hiện tại (dùng khi khôi phục phiên cũ). */
  async ensurePhotoLoaded(photoId: PhotoId): Promise<void> {
    if (this.photos.has(photoId)) return;
    const { getPhotoAsset } = await import('../core/storage/repository');
    const asset = await getPhotoAsset(photoId);
    if (!asset) return;
    this.addEntry(asset);
    this.notify();
  }

  getPhotoUrl(photoId: PhotoId): string | null {
    return this.photos.get(photoId)?.url ?? null;
  }

  getPhotoStatus(photoId: PhotoId): 'loading' | 'ready' | 'error' | 'missing' {
    return this.photos.get(photoId)?.status ?? 'missing';
  }

  /** Map ảnh đã sẵn sàng, dùng trực tiếp cho renderer. */
  images(): ReadonlyMap<PhotoId, CanvasImageSource> {
    const map = new Map<PhotoId, CanvasImageSource>();
    for (const [id, entry] of this.photos) {
      if (entry.image && entry.status === 'ready') map.set(id, entry.image);
    }
    return map;
  }

  releasePhoto(photoId: PhotoId): void {
    const entry = this.photos.get(photoId);
    if (!entry) return;
    URL.revokeObjectURL(entry.url);
    this.photos.delete(photoId);
    this.notify();
  }

  clearPhotos(): void {
    for (const entry of this.photos.values()) URL.revokeObjectURL(entry.url);
    this.photos.clear();
    this.notify();
  }

  // ---------------------------------------------------------------- autosave

  private saveHandler: (() => void) | null = null;

  onAutosave(handler: () => void): void {
    this.saveHandler = handler;
  }

  private scheduleSave(): void {
    if (!this.saveHandler) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveHandler?.();
    }, 900);
  }

  flushSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.saveHandler?.();
  }

  dispose(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.clearPhotos();
    this.listeners.clear();
  }
}
