import { normalizeDocument } from '../document/document';
import { getTemplate } from '../templates';
import type { PhotoAsset, PhotoId, SessionMeta, SnaporaDocument } from '../types';
import { getBackend } from './db';

export interface StoredSession {
  id: string;
  meta: SessionMeta;
  doc: SnaporaDocument;
}

/** Chỉ lưu id, không lưu ảnh hay dữ liệu nhạy cảm. */
const LAST_SESSION_KEY = 'snapora:last-session';

/** Ghi nhớ phiên vừa mở để có thể tiếp tục sau khi tải lại trang. */
export function rememberLastSession(id: string): void {
  try {
    localStorage.setItem(LAST_SESSION_KEY, id);
  } catch {
    // Chế độ riêng tư có thể chặn localStorage — bỏ qua, không ảnh hưởng ảnh.
  }
}

export function readLastSessionId(): string | null {
  try {
    return localStorage.getItem(LAST_SESSION_KEY);
  } catch {
    return null;
  }
}

export function forgetLastSession(id?: string): void {
  try {
    if (!id || localStorage.getItem(LAST_SESSION_KEY) === id) {
      localStorage.removeItem(LAST_SESSION_KEY);
    }
  } catch {
    // Không làm gì nếu không truy cập được storage.
  }
}

function deriveTitle(doc: SnaporaDocument): string {
  const caption = doc.caption.trim();
  if (caption) return caption.slice(0, 60);
  return getTemplate(doc.templateId).name;
}

/** Lưu (hoặc cập nhật) một phiên làm việc. Trả về metadata đã ghi. */
export async function saveSession(
  doc: SnaporaDocument,
  thumbnail: string | null,
): Promise<SessionMeta> {
  const backend = await getBackend();
  const photoCount = doc.slots.reduce((total, slot) => (slot.photoId ? total + 1 : total), 0);

  const meta: SessionMeta = {
    id: doc.id,
    title: deriveTitle(doc),
    templateId: doc.templateId,
    filterId: doc.filterId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    thumbnail,
    photoCount,
  };

  await backend.put('sessions', { id: doc.id, meta, doc });
  rememberLastSession(doc.id);
  return meta;
}

export async function listSessions(): Promise<SessionMeta[]> {
  const backend = await getBackend();
  const rows = await backend.getAll<StoredSession>('sessions');
  return rows
    .map((row) => row.meta)
    .filter((meta): meta is SessionMeta => Boolean(meta) && typeof meta.id === 'string')
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadSession(id: string): Promise<StoredSession | null> {
  const backend = await getBackend();
  const row = await backend.get<StoredSession>('sessions', id);
  if (!row) return null;
  const doc = normalizeDocument(row.doc);
  if (!doc) return null;
  return { id: row.id, meta: row.meta, doc };
}

export async function deleteSession(id: string): Promise<void> {
  const backend = await getBackend();
  const photos = await backend.getAllByIndex<PhotoAsset>('photos', 'sessionId', id);
  await Promise.all(photos.map((photo) => backend.remove('photos', photo.id)));
  await backend.remove('sessions', id);
  forgetLastSession(id);
}

export async function savePhoto(asset: PhotoAsset): Promise<void> {
  const backend = await getBackend();
  await backend.put('photos', asset);
}

export async function loadPhotosForSession(sessionId: string): Promise<PhotoAsset[]> {
  const backend = await getBackend();
  const rows = await backend.getAllByIndex<PhotoAsset>('photos', 'sessionId', sessionId);
  return rows.sort((a, b) => a.slotIndex - b.slotIndex);
}

export async function getPhotoAsset(id: PhotoId): Promise<PhotoAsset | undefined> {
  const backend = await getBackend();
  return backend.get<PhotoAsset>('photos', id);
}

/** Xoá toàn bộ dữ liệu Snapora lưu trên máy. */
export async function clearAllData(): Promise<void> {
  const backend = await getBackend();
  await backend.clear();
  forgetLastSession();
}

/** Số liệu hiển thị trong phần quản lý dung lượng. */
export async function getStorageSummary(): Promise<{
  sessionCount: number;
  photoCount: number;
  bytesUsed: number | null;
  quota: number | null;
  persistent: boolean;
  kind: 'indexeddb' | 'memory';
}> {
  const backend = await getBackend();
  const sessions = await backend.getAll<StoredSession>('sessions');
  const photos = await backend.getAll<PhotoAsset>('photos');
  const bytesUsed = photos.reduce((total, photo) => total + (photo.blob?.size ?? 0), 0);

  let quota: number | null = null;
  if (navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      quota = typeof estimate.quota === 'number' ? estimate.quota : null;
    } catch {
      quota = null;
    }
  }

  let persistent = false;
  if (navigator.storage?.persisted) {
    try {
      persistent = await navigator.storage.persisted();
    } catch {
      persistent = false;
    }
  }

  return {
    sessionCount: sessions.length,
    photoCount: photos.length,
    bytesUsed,
    quota,
    persistent,
    kind: backend.kind,
  };
}
