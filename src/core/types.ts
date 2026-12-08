/**
 * Mô hình dữ liệu cốt lõi của Snapora.
 *
 * Nguyên tắc: `SnaporaDocument` là nguồn dữ liệu chuẩn duy nhất (single source of truth)
 * cho cả preview và export. Không có trạng thái hiển thị nào được lưu ngoài document,
 * ngoại trừ các giá trị thuần UI (đang kéo slider, đang mở panel...).
 */

export type PhotoId = string;

/** Điều chỉnh màu phi phá hủy cho từng khung ảnh. */
export interface PhotoAdjustment {
  /** Độ phơi sáng, -1..1 (1 đơn vị ≈ 1.5 stop). */
  brightness: number;
  /** Tương phản, -1..1. */
  contrast: number;
  /** Độ bão hòa, -1..1. */
  saturation: number;
  /** Nhiệt độ màu, -1..1 (dương = ấm). */
  temperature: number;
  /** Làm mờ đen (matte/fade), 0..1. */
  fade: number;
  /** Nhiễu hạt, 0..1. */
  grain: number;
}

/** Biến đổi hình học của ảnh bên trong khung. */
export interface PhotoTransform {
  /** Tỉ lệ phóng, 1..4. 1 = vừa khít khung (cover). */
  zoom: number;
  /** Dịch chuyển ngang, -1..1 theo bề rộng khung. */
  offsetX: number;
  /** Dịch chuyển dọc, -1..1 theo chiều cao khung. */
  offsetY: number;
  /** Góc xoay, độ. */
  rotate: number;
  flipX: boolean;
  flipY: boolean;
}

/** Nội dung của một khung ảnh trong bố cục. */
export interface SlotContent {
  photoId: PhotoId | null;
  transform: PhotoTransform;
  adjustment: PhotoAdjustment;
}

/**
 * Nền của tác phẩm.
 *
 * `template` nghĩa là dùng đúng màu nền của khung đang chọn — mặc định, và là
 * cách mọi document cũ được hiểu sau khi nâng schema. Các loại còn lại cho phép
 * người dùng tự dựng bối cảnh: màu phẳng, chuyển màu, ảnh tải lên, hoặc trong
 * suốt (chỉ hữu ích khi xuất PNG).
 */
export type BackgroundKind = 'template' | 'solid' | 'gradient' | 'image' | 'transparent';

export interface BackgroundSpec {
  kind: BackgroundKind;
  /** Màu phẳng. */
  color: string;
  gradientFrom: string;
  gradientTo: string;
  /** Góc chuyển màu, độ. 0 = trái sang phải. */
  gradientAngle: number;
  /** Ảnh nền, tham chiếu tới một `PhotoAsset`. */
  photoId: PhotoId | null;
  fit: 'cover' | 'contain';
  /** Phủ tối 0..1 để chữ phía trên vẫn đọc được. */
  dim: number;
  /** Làm mờ nền, px trong không gian template. */
  blur: number;
}

/** Hình cắt của một tấm ảnh tự do. */
export type PhotoShape = 'rect' | 'rounded' | 'circle' | 'arch' | 'oval' | 'cutout';

export interface PhotoLayer {
  id: string;
  photoId: PhotoId;
  /** Khung đặt ảnh, toạ độ template (px). Tâm xoay là tâm khung. */
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  shape: PhotoShape;
  /** Bo góc, px. Chỉ dùng cho `rounded`/`rect`. */
  radius: number;
  fit: 'cover' | 'contain';
  transform: PhotoTransform;
  adjustment: PhotoAdjustment;
  /** Viền quanh tấm ảnh — khung giấy, không phải hiệu ứng. */
  border: { width: number; color: string };
  /** Độ đậm bóng đổ 0..1. */
  shadow: number;
  /** Đã tách nền; mặt nạ do studio tạo và giữ trong bộ nhớ. */
  cutout: boolean;
  /** Nhãn hiển thị trong danh sách lớp (tên người, hoặc "Ảnh 2"). */
  label: string;
}

/** Viền bao quanh toàn bộ tác phẩm, vẽ trên cùng. */
export interface FrameSpec {
  enabled: boolean;
  width: number;
  color: string;
  radius: number;
  /** Khoảng cách từ mép canvas tới viền. */
  inset: number;
}

export type StickerShape =
  | 'heart'
  | 'star'
  | 'sparkle'
  | 'arrow'
  | 'sun'
  | 'moon'
  | 'dot'
  | 'tape'
  | 'underline';

export type OverlayFont = 'display' | 'sans' | 'mono';

interface OverlayBase {
  id: string;
  /** Toạ độ tâm, tính theo không gian toạ độ của template (px). */
  x: number;
  y: number;
  /** Kích thước: với text là cỡ chữ (px), với sticker là bề rộng (px). */
  size: number;
  rotation: number;
  opacity: number;
  color: string;
}

export interface TextOverlay extends OverlayBase {
  kind: 'text';
  text: string;
  font: OverlayFont;
  align: 'left' | 'center' | 'right';
  /** Giãn chữ, theo em. */
  tracking: number;
  uppercase: boolean;
}

export interface StickerOverlay extends OverlayBase {
  kind: 'sticker';
  shape: StickerShape;
}

export type Overlay = TextOverlay | StickerOverlay;

/** Tài liệu thiết kế — đơn vị duy nhất được lưu và render. */
export interface SnaporaDocument {
  id: string;
  /** Phiên bản schema, dùng cho migration khi nâng cấp. */
  schemaVersion: number;
  templateId: string;
  filterId: string;
  slots: SlotContent[];
  overlays: Overlay[];
  /** Nền tự dựng. `template` giữ nguyên màu của khung. */
  background: BackgroundSpec;
  /** Viền ngoài cùng của tác phẩm. */
  frame: FrameSpec;
  /** Ảnh tự do — dùng cho ảnh đơn ghép nền, ảnh đôi và ảnh nhóm nhiều nguồn. */
  photoLayers: PhotoLayer[];
  /** Chú thích in trên template (nếu template có binding). */
  caption: string;
  createdAt: number;
  updatedAt: number;
}

/** Ảnh gốc được lưu riêng trong IndexedDB, tách khỏi document JSON. */
export interface PhotoAsset {
  id: PhotoId;
  sessionId: string;
  slotIndex: number;
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
  /** Ảnh chụp từ camera hay tải lên từ thiết bị. */
  source: 'camera' | 'upload';
  /** Đã lật gương khi chụp (front camera) — chỉ mang tính mô tả. */
  mirrored: boolean;
}

export interface SessionMeta {
  id: string;
  title: string;
  templateId: string;
  filterId: string;
  createdAt: number;
  updatedAt: number;
  /** Ảnh thumbnail của bố cục, dạng data URL nhỏ. */
  thumbnail: string | null;
  photoCount: number;
}
