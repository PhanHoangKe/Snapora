import { beforeEach, describe, expect, it } from 'vitest';
import { createDocument } from '../document/document';
import { setSlotPhoto } from '../document/operations';
import type { PhotoAsset } from '../types';
import { isStorageQuotaError, resetBackendForTests } from './db';
import {
  clearAllData,
  deleteSession,
  listSessions,
  loadPhotosForSession,
  loadSession,
  readLastSessionId,
  forgetLastSession,
  savePhoto,
  saveSession,
} from './repository';

function makePhoto(id: string, sessionId: string, slotIndex: number): PhotoAsset {
  return {
    id,
    sessionId,
    slotIndex,
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }),
    width: 1200,
    height: 900,
    createdAt: Date.now(),
    source: 'camera',
    mirrored: false,
  };
}

describe('repository (memory fallback trong môi trường test)', () => {
  beforeEach(async () => {
    resetBackendForTests();
    await clearAllData();
  });

  it('lưu và đọc lại phiên kèm document', async () => {
    const doc = createDocument('polaroid');
    const withPhoto = setSlotPhoto(doc, 0, 'p1');
    const meta = await saveSession(withPhoto, 'data:image/jpeg;base64,AAA');

    expect(meta.photoCount).toBe(1);
    expect(meta.templateId).toBe('polaroid');

    const loaded = await loadSession(withPhoto.id);
    expect(loaded?.doc.slots[0]?.photoId).toBe('p1');
    expect(loaded?.meta.thumbnail).toBe('data:image/jpeg;base64,AAA');
  });

  it('liệt kê phiên theo thứ tự cập nhật mới nhất', async () => {
    const first = createDocument('duo');
    const second = createDocument('grid');

    await saveSession({ ...first, updatedAt: 1000 }, null);
    await saveSession({ ...second, updatedAt: 2000 }, null);

    const list = await listSessions();
    expect(list).toHaveLength(2);
    expect(list[0]?.id).toBe(second.id);
  });

  it('cập nhật phiên đã tồn tại thay vì tạo bản trùng', async () => {
    const doc = createDocument('duo');
    await saveSession(doc, null);
    await saveSession({ ...doc, caption: 'Updated' }, null);

    const list = await listSessions();
    expect(list).toHaveLength(1);
    expect(list[0]?.title).toBe('Updated');
  });

  it('lưu và truy vấn ảnh theo phiên', async () => {
    const doc = createDocument('korean-four-cut');
    await saveSession(doc, null);
    await savePhoto(makePhoto('p1', doc.id, 0));
    await savePhoto(makePhoto('p2', doc.id, 2));
    await savePhoto(makePhoto('p3', 'session-khac', 0));

    const photos = await loadPhotosForSession(doc.id);
    expect(photos.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('xoá phiên kèm toàn bộ ảnh của nó', async () => {
    const doc = createDocument('polaroid');
    await saveSession(doc, null);
    await savePhoto(makePhoto('p1', doc.id, 0));

    await deleteSession(doc.id);

    expect(await listSessions()).toHaveLength(0);
    expect(await loadPhotosForSession(doc.id)).toHaveLength(0);
  });

  it('trả về null khi phiên không tồn tại', async () => {
    expect(await loadSession('khong-co')).toBeNull();
  });

  it('bỏ qua document hỏng khi đọc', async () => {
    const doc = createDocument('duo');
    await saveSession(doc, null);
    // Ghi đè bằng document không hợp lệ qua chính API lưu.
    await saveSession({ ...doc, templateId: 'khong-co' } as never, null);
    expect(await loadSession(doc.id)).toBeNull();
  });

  it('xoá toàn bộ dữ liệu', async () => {
    const doc = createDocument('duo');
    await saveSession(doc, null);
    await savePhoto(makePhoto('p1', doc.id, 0));

    await clearAllData();

    expect(await listSessions()).toHaveLength(0);
    expect(await loadPhotosForSession(doc.id)).toHaveLength(0);
  });

  it('nhận diện đúng lỗi hết dung lượng', () => {
    expect(isStorageQuotaError(new DOMException('full', 'QuotaExceededError'))).toBe(true);
    expect(isStorageQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isStorageQuotaError(new Error('khác'))).toBe(false);
    expect(isStorageQuotaError(null)).toBe(false);
  });

  it('ghi nhớ và xoá đúng phiên cuối cùng', async () => {
    const first = createDocument('duo');
    const second = createDocument('polaroid');
    await saveSession(first, null);
    await saveSession(second, null);
    expect(readLastSessionId()).toBe(second.id);

    forgetLastSession(first.id);
    expect(readLastSessionId()).toBe(second.id);
    await deleteSession(second.id);
    expect(readLastSessionId()).toBeNull();
  });
});
