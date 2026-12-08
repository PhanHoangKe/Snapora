/**
 * Bố cục ảnh nhóm.
 *
 * Nguyên tắc giống hệ template: bố cục là **dữ liệu**, không phải code riêng cho
 * từng mẫu. Một bảng tham số mô tả hình dáng chung (tỉ lệ tấm, độ chồng lấn,
 * độ cong, độ nghiêng), và một hàm hình học duy nhất biến bảng đó thành vị trí
 * cụ thể cho 2–5 người. Thêm bố cục mới chỉ là thêm một dòng dữ liệu.
 *
 * Điểm mấu chốt để ảnh không giống "lưới video": các tấm **chồng lên nhau theo
 * vòng cung**, người ở giữa cao hơn và lớn hơn một chút (gần máy ảnh hơn), hai
 * đầu thấp dần và nghiêng ra ngoài. Mắt đọc ra một nhóm người đứng cạnh nhau,
 * không phải các ô phẳng xếp hàng.
 */

import { clamp, hash2d } from '../math';
import { MAX_PEERS } from '../../../shared/protocol.ts';

export type GroupLayoutId = 'studio' | 'collage' | 'strip';

export type PanelShape = 'arch' | 'rect' | 'oval';

export interface Backdrop {
  /** Màu nền chính. */
  base: string;
  /** Màu quầng sáng chính, đặt ở phía trên. */
  glow: string;
  /** Vị trí quầng sáng, theo tỉ lệ khung. */
  glowCenter: [number, number];
  /** Bán kính quầng sáng, theo tỉ lệ cạnh dài. */
  glowRadius: number;
  /** Màu sàn. `null` nghĩa là không có sàn (nền liền). */
  floor: string | null;
  /** Đường chân sàn, theo tỉ lệ chiều cao. */
  floorY: number;
  /** Độ tối góc, 0..1. */
  vignette: number;
}

export interface GroupLayout {
  id: GroupLayoutId;
  /** Khung vẽ của một lần chụp, tính bằng px. */
  width: number;
  height: number;
  /** Số lần chụp đồng bộ để tạo ra một tấm. */
  shots: number;
  /** Tỉ lệ cao/rộng của một tấm chân dung. */
  panelAspect: number;
  /** Chiều cao tối đa của tấm, theo tỉ lệ chiều cao khung. */
  maxHeight: number;
  /** Đường chân chung của cả nhóm, theo tỉ lệ chiều cao. */
  baseline: number;
  /** Độ cong: hai đầu thấp hơn người giữa. */
  arc: number;
  /** Góc nghiêng ở hai đầu, tính bằng độ. */
  fan: number;
  /** Độ nhiễu vị trí — 0 là xếp đều, 1 là ghép lớp tự do. */
  scatter: number;
  shape: PanelShape;
  /** Độ mờ mép tấm, theo tỉ lệ bề rộng tấm. */
  feather: number;
  backdrop: Backdrop;
}

export interface PanelSpec {
  /** Tâm theo trục ngang, 0..1. */
  cx: number;
  /** Mép trên, 0..1 theo chiều cao khung. */
  top: number;
  /** Bề rộng, 0..1 theo bề rộng khung. */
  width: number;
  /** Chiều cao, 0..1 theo chiều cao khung. */
  height: number;
  /** Góc xoay, độ. */
  rotate: number;
  /** Thứ tự chồng lớp: lớn hơn thì vẽ sau (gần hơn). */
  z: number;
}

export const GROUP_LAYOUTS: readonly GroupLayout[] = [
  {
    id: 'studio',
    width: 2400,
    height: 1500,
    shots: 1,
    panelAspect: 1.5,
    maxHeight: 0.8,
    baseline: 0.84,
    arc: 0.045,
    fan: 1.8,
    scatter: 0,
    shape: 'arch',
    feather: 0.055,
    backdrop: {
      base: '#EFE9DF',
      glow: '#FFFDF8',
      glowCenter: [0.5, 0.06],
      glowRadius: 0.72,
      floor: '#D9D0C1',
      floorY: 0.86,
      vignette: 0.16,
    },
  },
  {
    id: 'collage',
    width: 2000,
    height: 2000,
    shots: 1,
    panelAspect: 1.3,
    maxHeight: 0.62,
    baseline: 0.86,
    arc: 0.02,
    fan: 3.5,
    scatter: 1,
    shape: 'rect',
    feather: 0.028,
    backdrop: {
      base: '#F7F5EF',
      glow: '#FFFFFF',
      glowCenter: [0.34, 0.28],
      glowRadius: 0.62,
      floor: null,
      floorY: 1,
      vignette: 0.1,
    },
  },
  {
    id: 'strip',
    width: 1200,
    height: 900,
    shots: 3,
    panelAspect: 1.85,
    maxHeight: 0.86,
    baseline: 0.95,
    arc: 0.03,
    fan: 1.2,
    scatter: 0,
    shape: 'rect',
    feather: 0.05,
    backdrop: {
      base: '#E9E3D8',
      glow: '#FBF3E9',
      glowCenter: [0.5, 0.1],
      glowRadius: 0.66,
      floor: '#D2C9B8',
      floorY: 0.94,
      vignette: 0.2,
    },
  },
];

const LAYOUT_MAP = new Map(GROUP_LAYOUTS.map((layout) => [layout.id, layout]));

export const DEFAULT_GROUP_LAYOUT: GroupLayoutId = 'studio';

export function getGroupLayout(id: string): GroupLayout {
  const found = LAYOUT_MAP.get(id as GroupLayoutId);
  return found ?? (LAYOUT_MAP.get(DEFAULT_GROUP_LAYOUT) as GroupLayout);
}

/**
 * Có phải một bố cục đã biết không.
 *
 * Trả về kiểu điều kiện (`id is GroupLayoutId`) chứ không chỉ `boolean`: nơi gọi
 * thường cần dùng chính giá trị đó sau khi kiểm tra, và một phép thu hẹp kiểu
 * đúng chỗ tốt hơn một lần ép kiểu ở mỗi chỗ dùng.
 */
export const isKnownGroupLayout = (id: string): id is GroupLayoutId =>
  LAYOUT_MAP.has(id as GroupLayoutId);

/** Số người tối thiểu để một tấm ảnh nhóm có nghĩa. */
export const MIN_PEERS = 2;

/**
 * Tính vị trí các tấm cho `count` người.
 *
 * Bề rộng tấm suy ra từ hai ràng buộc: cả nhóm phải nằm trong ~94% bề rộng
 * khung, và mỗi tấm không cao quá `maxHeight`. Khi số người tăng, tấm hẹp lại
 * và mức chồng lấn tăng — đúng như một nhóm người chen lại gần nhau để vào
 * khung hình.
 */
export function computePanels(layout: GroupLayout, count: number): PanelSpec[] {
  const n = clamp(Math.round(count), 1, MAX_PEERS);
  const span = 0.94;
  const visible = clamp(1.08 - 0.104 * n, 0.5, 0.92);
  const maxWidth = (layout.maxHeight * layout.height) / (layout.panelAspect * layout.width);
  const width = Math.min(span / (1 + (n - 1) * visible), maxWidth);
  const step = width * visible;
  const mid = (n - 1) / 2;

  const panels: PanelSpec[] = [];
  for (let index = 0; index < n; index += 1) {
    const offset = index - mid;
    const t = mid === 0 ? 0 : offset / mid;
    const depth = t * t;

    const noise = (channel: number): number => hash2d(index + 1, channel, 7331) - 0.5;
    const sizeJitter = 1 + layout.scatter * noise(3) * 0.16;
    const panelWidth = width * (1 - 0.05 * depth) * sizeJitter;
    const panelHeight = (panelWidth * layout.width * layout.panelAspect) / layout.height;

    panels.push({
      cx: clamp(0.5 + offset * step + layout.scatter * noise(1) * 0.05, 0.02, 0.98),
      top: layout.baseline - panelHeight + layout.arc * depth + layout.scatter * noise(2) * 0.06,
      width: panelWidth,
      height: panelHeight,
      rotate: t * layout.fan + layout.scatter * noise(4) * 9,
      z: -Math.abs(offset) + layout.scatter * noise(5),
    });
  }
  return panels;
}

/** Thứ tự vẽ: xa trước, gần sau. */
export function paintOrder(panels: readonly PanelSpec[]): number[] {
  return panels
    .map((panel, index) => ({ index, z: panel.z }))
    .sort((a, b) => a.z - b.z)
    .map((entry) => entry.index);
}

export interface StripMetrics {
  margin: number;
  gap: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

/** Kích thước dải ảnh — dùng chung cho bộ ghép ảnh và khung ảnh ẩn. */
export function stripMetrics(layout: GroupLayout): StripMetrics {
  const margin = Math.round(layout.width * 0.075);
  const gap = Math.round(layout.height * 0.028);
  const top = Math.round(layout.height * 0.15);
  const bottom = Math.round(layout.height * 0.16);
  return {
    margin,
    gap,
    top,
    bottom,
    width: layout.width + margin * 2,
    height: top + layout.shots * layout.height + (layout.shots - 1) * gap + bottom,
  };
}

/**
 * Kích thước tấm ảnh nhóm hoàn chỉnh.
 *
 * Bộ ghép ảnh và khung ảnh ẩn (dùng khi lưu vào Kỷ niệm) phải khớp tuyệt đối —
 * lệch một vài pixel cũng đủ để khung cắt mất mép ảnh. Vì vậy cả hai cùng đọc
 * một hàm.
 */
export function groupPhotoSize(layoutId: string): { width: number; height: number } {
  const layout = getGroupLayout(layoutId);
  if (layout.shots > 1) {
    const metrics = stripMetrics(layout);
    return { width: metrics.width, height: metrics.height };
  }
  return { width: layout.width, height: layout.height };
}

/** Id khung ảnh ẩn tương ứng — không xuất hiện trong thư viện khung. */
export const GROUP_PHOTO_TEMPLATE: Record<GroupLayoutId, string> = {
  studio: 'group-photo',
  collage: 'group-photo-collage',
  strip: 'group-photo-strip',
};

export function groupPhotoTemplateId(layoutId: string): string {
  return GROUP_PHOTO_TEMPLATE[getGroupLayout(layoutId).id];
}
