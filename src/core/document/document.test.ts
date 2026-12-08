import { describe, expect, it } from 'vitest';
import { countSlots, getTemplate } from '../templates';
import {
  createDocument,
  createSlotContent,
  filledSlotCount,
  normalizeDocument,
  NEUTRAL_ADJUSTMENT,
} from './document';
import {
  addOverlay,
  applyAdjustmentToAll,
  createStickerOverlay,
  createTextOverlay,
  duplicateOverlay,
  removeOverlay,
  resetSlot,
  setCaption,
  setFilter,
  setSlotAdjustment,
  setSlotPhoto,
  setSlotTransform,
  setTemplate,
  swapSlots,
  updateOverlay,
} from './operations';

const NOW = 1_700_000_000_000;

describe('document creation', () => {
  it('tạo đủ số khung theo template', () => {
    const doc = createDocument('korean-four-cut');
    expect(doc.slots).toHaveLength(countSlots(getTemplate('korean-four-cut')));
    expect(filledSlotCount(doc)).toBe(0);
    expect(doc.filterId).toBe('original');
  });

  it('bỏ qua filter không tồn tại', () => {
    const doc = createDocument('korean-four-cut', 'khong-ton-tai');
    expect(doc.filterId).toBe('original');
  });

  it('bỏ qua template không tồn tại', () => {
    const doc = createDocument('khong-ton-tai');
    expect(doc.templateId).toBe('korean-four-cut');
  });
});

describe('slot operations', () => {
  it('gán ảnh không làm thay đổi document gốc', () => {
    const doc = createDocument('korean-four-cut');
    const next = setSlotPhoto(doc, 0, 'photo-a', NOW);
    expect(doc.slots[0]?.photoId).toBeNull();
    expect(next.slots[0]?.photoId).toBe('photo-a');
    expect(next).not.toBe(doc);
    expect(next.updatedAt).toBe(NOW);
  });

  it('bỏ qua chỉ số khung không hợp lệ', () => {
    const doc = createDocument('korean-four-cut');
    expect(setSlotPhoto(doc, 99, 'x', NOW)).toBe(doc);
    expect(setSlotPhoto(doc, -1, 'x', NOW)).toBe(doc);
  });

  it('cập nhật transform chỉ ảnh hưởng khung được chọn', () => {
    const doc = setSlotPhoto(createDocument('korean-four-cut'), 1, 'p1', NOW);
    const next = setSlotTransform(doc, 1, { zoom: 1.8 }, NOW);
    expect(next.slots[1]?.transform.zoom).toBe(1.8);
    expect(next.slots[0]?.transform.zoom).toBe(1);
    // Các trường khác giữ nguyên.
    expect(next.slots[1]?.transform.rotate).toBe(0);
  });

  it('điều chỉnh màu gộp từng phần', () => {
    const doc = createDocument('polaroid');
    const next = setSlotAdjustment(doc, 0, { brightness: 0.3 }, NOW);
    const again = setSlotAdjustment(next, 0, { contrast: 0.2 }, NOW);
    expect(again.slots[0]?.adjustment).toEqual({
      ...NEUTRAL_ADJUSTMENT,
      brightness: 0.3,
      contrast: 0.2,
    });
  });

  it('reset khung giữ ảnh nhưng xoá mọi điều chỉnh', () => {
    let doc = createDocument('polaroid');
    doc = setSlotPhoto(doc, 0, 'p1', NOW);
    doc = setSlotTransform(doc, 0, { zoom: 2, rotate: 30 }, NOW);
    doc = setSlotAdjustment(doc, 0, { brightness: 0.5, grain: 0.4 }, NOW);
    const reset = resetSlot(doc, 0, NOW);
    expect(reset.slots[0]?.photoId).toBe('p1');
    expect(reset.slots[0]?.transform.zoom).toBe(1);
    expect(reset.slots[0]?.adjustment).toEqual(NEUTRAL_ADJUSTMENT);
  });

  it('áp điều chỉnh cho mọi khung', () => {
    const doc = createDocument('korean-four-cut');
    const next = applyAdjustmentToAll(doc, { contrast: 0.4 }, NOW);
    for (const slot of next.slots) {
      expect(slot.adjustment.contrast).toBe(0.4);
    }
  });

  it('hoán đổi hai khung', () => {
    let doc = createDocument('korean-four-cut');
    doc = setSlotPhoto(doc, 0, 'a', NOW);
    doc = setSlotPhoto(doc, 2, 'c', NOW);
    const swapped = swapSlots(doc, 0, 2, NOW);
    expect(swapped.slots[0]?.photoId).toBe('c');
    expect(swapped.slots[2]?.photoId).toBe('a');
    expect(swapSlots(doc, 1, 1, NOW)).toBe(doc);
  });
});

describe('template switching', () => {
  it('giữ ảnh theo thứ tự khi template mới nhiều khung hơn', () => {
    let doc = createDocument('duo');
    doc = setSlotPhoto(doc, 0, 'a', NOW);
    doc = setSlotPhoto(doc, 1, 'b', NOW);
    const next = setTemplate(doc, 'korean-four-cut', NOW);
    expect(next.slots).toHaveLength(4);
    expect(next.slots[0]?.photoId).toBe('a');
    expect(next.slots[1]?.photoId).toBe('b');
    expect(next.slots[2]?.photoId).toBeNull();
  });

  it('cắt bớt khung khi template mới ít hơn', () => {
    let doc = createDocument('korean-four-cut');
    doc = setSlotPhoto(doc, 3, 'd', NOW);
    const next = setTemplate(doc, 'polaroid', NOW);
    expect(next.slots).toHaveLength(1);
    expect(next.slots[0]?.photoId).toBeNull();
  });

  it('kéo overlay vào trong khi canvas mới nhỏ hơn', () => {
    let doc = createDocument('korean-four-cut');
    doc = addOverlay(doc, createTextOverlay({ x: 300, y: 1700, size: 40 }), NOW);
    const next = setTemplate(doc, 'polaroid', NOW);
    expect(next.overlays[0]?.x).toBeLessThanOrEqual(760);
    expect(next.overlays[0]?.y).toBeLessThanOrEqual(920);
    expect(next.overlays[0]?.y).toBe(920);
  });

  it('không tạo document mới khi template không đổi', () => {
    const doc = createDocument('duo');
    expect(setTemplate(doc, 'duo', NOW)).toBe(doc);
  });
});

describe('filter and caption', () => {
  it('đặt filter hợp lệ', () => {
    const doc = createDocument('duo');
    expect(setFilter(doc, 'cinema', NOW).filterId).toBe('cinema');
    expect(setFilter(doc, 'khong-co', NOW)).toBe(doc);
    expect(setFilter(doc, 'original', NOW)).toBe(doc);
  });

  it('cắt caption quá dài', () => {
    const doc = createDocument('duo');
    const next = setCaption(doc, 'a'.repeat(400), NOW);
    expect(next.caption).toHaveLength(120);
  });
});

describe('overlays', () => {
  it('thêm, sửa, nhân bản và xoá lớp', () => {
    let doc = createDocument('editorial');
    const overlay = createTextOverlay({ x: 100, y: 100, size: 40, text: 'Hello' });
    doc = addOverlay(doc, overlay, NOW);
    expect(doc.overlays).toHaveLength(1);

    doc = updateOverlay(doc, overlay.id, { text: 'Changed', rotation: 12 }, NOW);
    const updated = doc.overlays[0];
    expect(updated?.kind).toBe('text');
    expect((updated as { text: string }).text).toBe('Changed');
    expect(updated?.rotation).toBe(12);

    doc = duplicateOverlay(doc, overlay.id, NOW);
    expect(doc.overlays).toHaveLength(2);
    expect(doc.overlays[1]?.id).not.toBe(overlay.id);

    doc = removeOverlay(doc, overlay.id, NOW);
    expect(doc.overlays).toHaveLength(1);
    expect(removeOverlay(doc, 'khong-co', NOW)).toBe(doc);
  });

  it('sticker có hình dạng và kích thước hợp lệ', () => {
    const sticker = createStickerOverlay('heart', 10, 20, 48);
    expect(sticker.kind).toBe('sticker');
    expect(sticker.shape).toBe('heart');
    expect(sticker.size).toBe(48);
  });

  it('không sửa lớp không tồn tại', () => {
    const doc = createDocument('duo');
    expect(updateOverlay(doc, 'khong-co', { x: 1 }, NOW)).toBe(doc);
  });
});

describe('normalizeDocument', () => {
  it('trả về null cho dữ liệu rác', () => {
    expect(normalizeDocument(null)).toBeNull();
    expect(normalizeDocument({})).toBeNull();
    expect(normalizeDocument({ id: 'x', templateId: 'khong-co' })).toBeNull();
  });

  it('vá lại số khung theo template', () => {
    const doc = createDocument('korean-four-cut');
    const broken = { ...doc, slots: [{ photoId: 'p1' }] };
    const fixed = normalizeDocument(broken);
    expect(fixed?.slots).toHaveLength(4);
    expect(fixed?.slots[0]?.photoId).toBe('p1');
    expect(fixed?.slots[0]?.adjustment).toEqual(NEUTRAL_ADJUSTMENT);
    expect(fixed?.slots[1]?.photoId).toBeNull();
  });

  it('loại bỏ overlay không hợp lệ', () => {
    const doc = createDocument('duo');
    const withJunk = { ...doc, overlays: [{ nope: true }, { id: 'a', kind: 'text', x: 1, y: 2, text: 'ok' }] };
    const fixed = normalizeDocument(withJunk);
    expect(fixed?.overlays).toHaveLength(1);
  });

  it('giữ document hợp lệ nguyên vẹn', () => {
    const doc = createDocument('polaroid');
    const fixed = normalizeDocument(JSON.parse(JSON.stringify(doc)));
    expect(fixed?.slots).toHaveLength(1);
    expect(fixed?.templateId).toBe('polaroid');
    expect(createSlotContent()).toEqual(fixed?.slots[0]);
  });
});
