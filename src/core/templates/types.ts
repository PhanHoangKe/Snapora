/**
 * Mô hình template.
 *
 * Template là dữ liệu có cấu trúc, không phải code. Renderer chỉ biết cách vẽ các
 * loại layer, không biết gì về từng mẫu cụ thể — nhờ vậy thêm mẫu mới chỉ là thêm dữ liệu.
 */

export type TemplateCategory =
  | 'korean'
  | 'classic'
  | 'polaroid'
  | 'film'
  | 'editorial'
  | 'minimal'
  | 'vintage'
  | 'y2k'
  | 'mono'
  | 'birthday'
  | 'graduation'
  | 'christmas';

export type TemplateFont = 'display' | 'sans' | 'mono';

export interface SlotLayer {
  kind: 'slot';
  /** Ánh xạ tới phần tử tương ứng trong `document.slots`. */
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  radius?: number;
  rotate?: number;
  fit?: 'cover' | 'contain';
  /** Màu nền lộ ra khi khung chưa có ảnh. */
  emptyColor?: string;
}

export type TextBinding = 'caption' | 'date' | 'filterName' | 'slotCount';

export interface TextLayer {
  kind: 'text';
  text?: string;
  binding?: TextBinding;
  x: number;
  y: number;
  /** Bề rộng vùng chữ, dùng để căn và ngắt dòng. */
  w: number;
  size: number;
  font: TemplateFont;
  weight?: number;
  italic?: boolean;
  color: string;
  align?: 'left' | 'center' | 'right';
  /** Điểm neo theo trục dọc: 'top' (mặc định) hoặc 'middle'. */
  anchor?: 'top' | 'middle';
  /** Giãn chữ, tính theo em. */
  tracking?: number;
  lineHeight?: number;
  uppercase?: boolean;
  opacity?: number;
  rotate?: number;
  maxLines?: number;
}

export interface RectLayer {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  radius?: number;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  rotate?: number;
}

export interface LineLayer {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
  opacity?: number;
  dash?: number[];
}

export interface EllipseLayer {
  kind: 'ellipse';
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
}

export interface SprocketLayer {
  kind: 'sprocket';
  x: number;
  y: number;
  w: number;
  h: number;
  count: number;
  color: string;
  orientation: 'horizontal' | 'vertical';
  holeW?: number;
  holeH?: number;
  radius?: number;
}

export type PatternVariant = 'dots' | 'grid' | 'confetti' | 'snow' | 'stars';

export interface PatternLayer {
  kind: 'pattern';
  variant: PatternVariant;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  /** Bảng màu thay thế cho confetti. */
  colors?: string[];
  opacity?: number;
  spacing?: number;
  size?: number;
  seed?: number;
}

export type Layer =
  | SlotLayer
  | TextLayer
  | RectLayer
  | LineLayer
  | EllipseLayer
  | SprocketLayer
  | PatternLayer;

export interface Template {
  id: string;
  name: string;
  category: TemplateCategory;
  description: string;
  /** Không gian toạ độ thiết kế, tính bằng px. */
  width: number;
  height: number;
  background: string;
  /**
   * Kích thước in vật lý tương ứng với không gian toạ độ.
   * Dùng để tính DPI thật khi xuất ảnh — không quảng cáo DPI nếu không có dữ liệu này.
   */
  printSize: { widthIn: number; heightIn: number } | null;
  layers: Layer[];
  tags: string[];
}

export const TEMPLATE_CATEGORY_LABEL: Record<TemplateCategory, string> = {
  korean: 'Korean Four-Cut',
  classic: 'Classic Strip',
  polaroid: 'Polaroid',
  film: 'Analog Film',
  editorial: 'Editorial',
  minimal: 'Minimal',
  vintage: 'Vintage',
  y2k: 'Y2K',
  mono: 'Monochrome',
  birthday: 'Birthday',
  graduation: 'Graduation',
  christmas: 'Christmas',
};

/** Số khung ảnh của template — suy ra từ layer, không khai báo trùng lặp. */
export function countSlots(template: Template): number {
  let count = 0;
  for (const layer of template.layers) {
    if (layer.kind === 'slot') count += 1;
  }
  return count;
}

export function getSlotLayers(template: Template): SlotLayer[] {
  return template.layers.filter((layer): layer is SlotLayer => layer.kind === 'slot');
}

export function templateAspect(template: Template): number {
  return template.width / template.height;
}
