import { describe, expect, it } from 'vitest';
import type { GroupFrame } from './composition';
import { isUsableFrame, recoverShots } from './recovery';

function frame(peerId: string, bytes = 4096): GroupFrame {
  return {
    peerId,
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    width: 1280,
    height: 720,
  };
}

const labels = new Map([
  ['a', 'Ảnh của A'],
  ['b', 'Ảnh của B'],
  ['c', 'Ảnh của C'],
]);

describe('kiểm tra khung trước khi ghép', () => {
  it('từ chối khung rỗng, khung quá nhỏ và khung sai định dạng', () => {
    expect(isUsableFrame(null)).toBe(false);
    expect(isUsableFrame(frame('a', 100))).toBe(false);
    expect(isUsableFrame({ ...frame('a'), blob: new Blob([new Uint8Array(4096)], { type: 'text/plain' }) })).toBe(false);
    expect(isUsableFrame({ ...frame('a'), width: 0 })).toBe(false);
    expect(isUsableFrame(frame('a'))).toBe(true);
  });
});

describe('phục hồi khung thiếu', () => {
  it('lấy khung cùng người từ lần chụp khác và đếm vào báo cáo', () => {
    const byShot = new Map<number, Map<string, GroupFrame>>([
      [0, new Map([['a', frame('a')], ['b', frame('b')]])],
      [1, new Map([['a', frame('a')], ['c', frame('c')]])],
    ]);
    const { slots, report } = recoverShots({ order: ['a', 'b', 'c'], byShot, shots: 2, labels });

    expect(slots).toHaveLength(2);
    expect(slots[0]?.map((slot) => slot?.peerId ?? null)).toEqual(['a', 'b', 'c']);
    expect(slots[1]?.map((slot) => slot?.peerId ?? null)).toEqual(['a', 'b', 'c']);
    expect(report.recovered.sort()).toEqual(['b', 'c']);
    expect(report.missing).toHaveLength(0);
  });

  it('không bịa khuôn mặt: ô thiếu được thay bằng ô có tên', () => {
    const byShot = new Map<number, Map<string, GroupFrame>>([
      [0, new Map([['a', frame('a')]])],
    ]);
    const { slots, report } = recoverShots({ order: ['a', 'b', 'c'], byShot, shots: 1, labels });

    expect(slots[0]?.[1]).toBeNull();
    expect(report.placeholders).toEqual(['b', 'c']);
    expect(report.missing.map((item) => item.label)).toEqual(['Ảnh của B', 'Ảnh của C']);
    expect(report.missing[0]?.index).toBe(1);
  });

  it('chọn lần chụp gần nhất và tất định', () => {
    const byShot = new Map<number, Map<string, GroupFrame>>([
      [0, new Map([['a', frame('a')]])],
      [1, new Map<string, GroupFrame>([])],
      [2, new Map([['a', frame('a')]])],
    ]);
    const a = recoverShots({ order: ['a'], byShot, shots: 3, labels });
    const b = recoverShots({ order: ['a'], byShot, shots: 3, labels });
    expect(a).toEqual(b);
    expect(a.report.recovered).toEqual(['a']);
    expect(a.slots[1]?.[0]?.peerId).toBe('a');
  });

  it('khung hỏng không được dùng để phục hồi', () => {
    const broken = { ...frame('b'), blob: new Blob([new Uint8Array(10)], { type: 'image/jpeg' }) };
    const byShot = new Map<number, Map<string, GroupFrame>>([[0, new Map([['b', broken]])]]);
    const { report } = recoverShots({ order: ['b'], byShot, shots: 1, labels });
    expect(report.placeholders).toEqual(['b']);
    expect(report.recovered).toHaveLength(0);
  });
});
