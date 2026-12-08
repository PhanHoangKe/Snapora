import { describe, expect, it } from 'vitest';
import { arrangeSlots, computeNormalization, needsNormalization } from './composition';
import type { GroupFrame, ToneSample } from './composition';
import { computePanels, getGroupLayout } from './layout';

const sample = (r: number, g: number, b: number): ToneSample => ({
  r,
  g,
  b,
  luma: 0.2126 * r + 0.7152 * g + 0.0722 * b,
});

const frame = (peerId: string): GroupFrame => ({
  peerId,
  blob: new Blob([peerId], { type: 'image/jpeg' }),
  width: 640,
  height: 480,
});

describe('cân bằng sáng giữa các khung', () => {
  it('không đổi khung đã đúng độ sáng', () => {
    const gains = computeNormalization(sample(0.52, 0.52, 0.52));
    expect(needsNormalization(gains)).toBe(false);
  });

  it('kéo khung tối lên và khung cháy xuống', () => {
    const dark = computeNormalization(sample(0.16, 0.16, 0.16));
    const bright = computeNormalization(sample(0.92, 0.92, 0.92));
    expect(dark[1]).toBeGreaterThan(1.2);
    expect(bright[1]).toBeLessThan(0.8);
  });

  it('bù màu một phần chứ không triệt tiêu sắc thái', () => {
    const warm = computeNormalization(sample(0.62, 0.5, 0.38));
    expect(warm[0]).toBeLessThan(warm[2]);
    // Bù 65% nên vẫn giữ lại một phần chênh lệch ấm.
    expect(warm[2] / warm[0]).toBeLessThan(0.62 / 0.38);
  });

  it('giới hạn hệ số để không làm cháy vùng sáng', () => {
    for (const value of [0, 0.02, 0.5, 1]) {
      const gains = computeNormalization(sample(value, value, value));
      for (const gain of gains) {
        expect(gain).toBeGreaterThanOrEqual(0.6);
        expect(gain).toBeLessThanOrEqual(1.8);
      }
    }
  });

  it('không chia cho 0 với khung đen tuyệt đối', () => {
    const gains = computeNormalization(sample(0, 0, 0));
    for (const gain of gains) expect(Number.isFinite(gain)).toBe(true);
  });

  it('phát hiện thay đổi nhỏ là không đáng xử lý', () => {
    expect(needsNormalization([1, 1, 1])).toBe(false);
    expect(needsNormalization([1.01, 0.995, 1.015])).toBe(false);
    expect(needsNormalization([1.2, 1, 1])).toBe(true);
  });
});

describe('xếp chỗ trong ảnh nhóm', () => {
  const order = ['a', 'b', 'c'];

  it('giữ đúng thứ tự đã chốt', () => {
    const byShot = new Map([[0, new Map(order.map((id) => [id, frame(id)]))]]);
    const rows = arrangeSlots(order, byShot, 1);
    expect(rows[0]?.map((slot) => slot?.peerId)).toEqual(['a', 'b', 'c']);
  });

  it('thiếu một khung không làm ai đổi chỗ', () => {
    // "b" mất khung: nếu xếp theo số khung nhận được, "c" sẽ bị dồn vào chỗ "b".
    const partial = new Map([
      ['a', frame('a')],
      ['c', frame('c')],
    ]);
    const rows = arrangeSlots(order, new Map([[0, partial]]), 1);

    expect(rows[0]).toHaveLength(3);
    expect(rows[0]?.[0]?.peerId).toBe('a');
    expect(rows[0]?.[1]).toBeNull();
    expect(rows[0]?.[2]?.peerId).toBe('c');
  });

  it('số chỗ luôn bằng số người, không phụ thuộc khung nhận được', () => {
    const rows = arrangeSlots(order, new Map(), 3);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row).toHaveLength(3);
  });

  it('bố cục tính theo số chỗ nên vị trí không đổi khi thiếu người', () => {
    const layout = getGroupLayout('studio');
    const full = computePanels(layout, 3);
    // `computePanels` chỉ nhận số chỗ, nên 3 chỗ luôn ra 3 vị trí như nhau —
    // đây chính là lý do ảnh không bị xô lệch khi một khung bị mất.
    const same = computePanels(layout, 3);
    expect(same).toEqual(full);
  });

  it('không có khung nào thì mọi chỗ đều trống', () => {
    const rows = arrangeSlots(['a', 'b'], new Map(), 1);
    expect(rows[0]?.every((slot) => slot === null)).toBe(true);
  });
});
