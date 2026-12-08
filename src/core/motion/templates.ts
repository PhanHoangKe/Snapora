/** Khung full-bleed dùng riêng cho xuất động — vẫn là dữ liệu Template như thường. */

import type { Template } from '../templates/types';

export function motionTemplate(id: string, width: number, height: number): Template {
  return {
    id,
    name: id,
    category: 'editorial',
    description: 'Full-bleed frame for motion export.',
    width,
    height,
    background: '#111111',
    printSize: null,
    layers: [
      { kind: 'slot', index: 0, x: 0, y: 0, w: width, h: height, emptyColor: '#111111' },
      {
        kind: 'text',
        binding: 'caption',
        x: width * 0.045,
        y: height * 0.93,
        w: width * 0.9,
        size: Math.round(height * 0.032),
        font: 'mono',
        color: '#F7F5EF',
        tracking: 0.18,
        uppercase: true,
      },
    ],
    tags: [],
  };
}

/** Đổi toạ độ overlay theo tỉ lệ khung mới để chữ không bị dạt ra ngoài. */
export function scaleOverlays<T extends { x: number; y: number; size: number }>(
  overlays: readonly T[],
  scaleX: number,
  scaleY: number,
): T[] {
  return overlays.map((overlay) => ({
    ...overlay,
    x: overlay.x * scaleX,
    y: overlay.y * scaleY,
    size: Math.max(8, overlay.size * Math.min(scaleX, scaleY)),
  }));
}
