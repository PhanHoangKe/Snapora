/**
 * Bố cục nhóm.
 *
 * Cùng triết lý với hệ template: bố cục là **dữ liệu**, không phải code riêng cho
 * từng mẫu. Một bảng tham số mô tả hình dáng chung (tỉ lệ tấm, độ chồng lấn, độ
 * cong, độ nghiêng, người ở giữa lớn hơn bao nhiêu), và một hàm hình học duy nhất
 * biến bảng đó thành vị trí cụ thể cho 2–6 người.
 *
 * Nhờ vậy cùng một bộ ảnh có thể đổi qua lại giữa "hàng ngang", "vòng cung",
 * "quạt polaroid", "người chính" và "lưới" mà không cần dựng lại document.
 */

import { clamp } from '../math';
import type { BackgroundSpec, FrameSpec, PhotoShape } from '../types';

export type ComposeLayoutId = 'row' | 'arc' | 'fan' | 'hero' | 'grid';

export interface ComposeLayoutNode {
  /** Toạ độ góc trên-trái, theo px template. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  shape: PhotoShape;
}

export interface ComposeLayout {
  id: ComposeLayoutId;
  /** Tỉ lệ cao/rộng của mỗi tấm ảnh. */
  aspect: number;
  /** Chiều cao mỗi tấm, theo tỉ lệ chiều cao canvas. */
  heightRatio: number;
  /** Bề rộng tối đa của cả cụm, theo tỉ lệ bề rộng canvas. */
  spread: number;
  /** Độ chồng lấn giữa hai tấm liền kề, 0..0.6. */
  overlap: number;
  /** Độ cong: hai đầu thấp hơn giữa bao nhiêu lần chiều cao tấm. */
  arc: number;
  /** Góc nghiêng tối đa ở hai đầu, độ. */
  tilt: number;
  /** Người ở giữa lớn hơn bao nhiêu, 0..0.5. */
  focus: number;
  /** Tâm cụm theo chiều dọc, tỉ lệ chiều cao canvas. */
  centerY: number;
  shape: PhotoShape;
  /** Số cột với bố cục lưới. */
  columns: number;
  /** Nền gợi ý khi áp bố cục. */
  backdrop: Pick<BackgroundSpec, 'gradientFrom' | 'gradientTo' | 'gradientAngle'> & {
    kind: BackgroundSpec['kind'];
  };
  /** Viền gợi ý khi áp bố cục. */
  frame: Partial<FrameSpec>;
}

export const COMPOSE_LAYOUTS: readonly ComposeLayout[] = [
  {
    id: 'row',
    aspect: 0.78,
    heightRatio: 0.62,
    spread: 0.9,
    overlap: 0.02,
    arc: 0,
    tilt: 0,
    focus: 0,
    centerY: 0.52,
    shape: 'rounded',
    columns: 1,
    backdrop: { kind: 'template', gradientFrom: '#FBF6EE', gradientTo: '#EADFD2', gradientAngle: 135 },
    frame: { enabled: false },
  },
  {
    id: 'arc',
    aspect: 0.8,
    heightRatio: 0.6,
    spread: 0.94,
    overlap: 0.06,
    arc: 0.055,
    tilt: 3.5,
    focus: 0.1,
    centerY: 0.5,
    shape: 'arch',
    columns: 1,
    backdrop: { kind: 'gradient', gradientFrom: '#F4E8DA', gradientTo: '#C9B3A0', gradientAngle: 120 },
    frame: { enabled: false },
  },
  {
    id: 'fan',
    aspect: 0.72,
    heightRatio: 0.58,
    spread: 0.95,
    overlap: 0.14,
    arc: -0.03,
    tilt: 11,
    focus: 0.06,
    centerY: 0.52,
    shape: 'rect',
    columns: 1,
    backdrop: { kind: 'gradient', gradientFrom: '#FBF6EE', gradientTo: '#D9C9BB', gradientAngle: 160 },
    frame: { enabled: false },
  },
  {
    id: 'hero',
    aspect: 0.8,
    heightRatio: 0.58,
    spread: 0.92,
    overlap: 0.16,
    arc: 0.02,
    tilt: 1.5,
    focus: 0.34,
    centerY: 0.52,
    shape: 'rounded',
    columns: 1,
    backdrop: { kind: 'gradient', gradientFrom: '#2B2723', gradientTo: '#151311', gradientAngle: 160 },
    frame: { enabled: true, width: 22, color: '#FDFCF7', radius: 6, inset: 18 },
  },
  {
    id: 'grid',
    aspect: 0.84,
    heightRatio: 0.4,
    spread: 0.9,
    overlap: 0,
    arc: 0,
    tilt: 0,
    focus: 0,
    centerY: 0.5,
    shape: 'rounded',
    columns: 2,
    backdrop: { kind: 'template', gradientFrom: '#FBF6EE', gradientTo: '#EADFD2', gradientAngle: 135 },
    frame: { enabled: false },
  },
];

export function getComposeLayout(id: string): ComposeLayout {
  return COMPOSE_LAYOUTS.find((layout) => layout.id === id) ?? (COMPOSE_LAYOUTS[0] as ComposeLayout);
}

/** Số người tối đa mà một bố cục còn đọc được. */
export const MAX_COMPOSE_PEOPLE = 8;

/**
 * Tính vị trí cho `count` tấm ảnh trên canvas `width × height`.
 *
 * Hàm thuần, tất định: cùng đầu vào luôn cho cùng đầu ra, nên có thể kiểm thử
 * trong Node và preview/export không bao giờ lệch nhau.
 */
export function placePhotos(
  layout: ComposeLayout,
  count: number,
  width: number,
  height: number,
): ComposeLayoutNode[] {
  const people = clamp(Math.round(count), 1, MAX_COMPOSE_PEOPLE);
  if (width <= 0 || height <= 0) return [];

  if (layout.id === 'grid' && people > 1) {
    return placeGrid(layout, people, width, height);
  }

  const baseHeight = height * layout.heightRatio;
  const baseWidth = baseHeight * layout.aspect;
  const step = baseWidth * (1 - layout.overlap);
  const rawWidth = baseWidth + (people - 1) * step;
  const maxWidth = width * layout.spread;
  const fit = rawWidth > maxWidth ? maxWidth / rawWidth : 1;
  const w = baseWidth * fit;
  const h = baseHeight * fit;
  const gap = step * fit;

  const centerY = height * layout.centerY;
  const middle = (people - 1) / 2;

  return Array.from({ length: people }, (_, index) => {
    const offset = index - middle;
    // Chuẩn hoá -1..1: người ngoài cùng luôn ở mép, người giữa ở 0.
    const t = people === 1 ? 0 : offset / middle;
    const focusScale = 1 + layout.focus * (1 - Math.abs(t));
    const lift = layout.arc * h * t * t;
    const scale = focusScale;
    const nodeW = w * scale;
    const nodeH = h * scale;

    return {
      x: width / 2 + offset * gap - nodeW / 2,
      y: centerY + lift - nodeH / 2,
      w: nodeW,
      h: nodeH,
      rotation: layout.tilt * t,
      shape: layout.shape,
    };
  });
}

function placeGrid(
  layout: ComposeLayout,
  count: number,
  width: number,
  height: number,
): ComposeLayoutNode[] {
  const columns = Math.max(1, Math.min(layout.columns, count));
  const rows = Math.ceil(count / columns);
  const cellW = (width * layout.spread) / columns;
  const cellH = (height * layout.heightRatio * rows + height * 0.06 * (rows - 1)) / rows;
  const pad = Math.min(cellW, cellH) * 0.06;

  let w = cellW - pad * 2;
  let h = w / layout.aspect;
  if (h > cellH - pad * 2) {
    h = cellH - pad * 2;
    w = h * layout.aspect;
  }

  const totalW = columns * cellW;
  const totalH = rows * cellH;
  const originX = (width - totalW) / 2;
  const originY = height * layout.centerY - totalH / 2;

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    // Hàng cuối căn giữa nếu thiếu người.
    const inRow = index >= (rows - 1) * columns ? count - (rows - 1) * columns : columns;
    const rowWidth = inRow * cellW;
    const rowOffset = (totalW - rowWidth) / 2;
    return {
      x: originX + rowOffset + column * cellW + (cellW - w) / 2,
      y: originY + row * cellH + (cellH - h) / 2,
      w,
      h,
      rotation: 0,
      shape: layout.shape,
    };
  });
}
