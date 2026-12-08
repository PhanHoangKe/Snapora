/**
 * Mô hình dữ liệu cho hệ màu (Snapora Film).
 *
 * Mỗi preset là dữ liệu thuần, không phải code xử lý. Nhờ vậy có thể thêm preset mới,
 * kiểm thử độc lập và bảo đảm preview/export dùng chung một pipeline.
 */

export type FilterFamily =
  | 'original'
  | 'cinematic'
  | 'analog'
  | 'mono'
  | 'vintage'
  | 'cool'
  | 'pastel'
  | 'retro'
  | 'contrast';

/** Điểm điều khiển đường cong tông, mỗi giá trị -1..1. */
export interface ToneCurve {
  shadows: number;
  mids: number;
  highlights: number;
}

export interface TintSetting {
  /** Góc hue 0..360. */
  hue: number;
  /** Cường độ 0..1. */
  strength: number;
}

export interface FilmPreset {
  id: string;
  name: string;
  family: FilterFamily;
  description: string;
  /** Số stop phơi sáng, thường -0.5..0.5. */
  exposure: number;
  /** -1..1. */
  contrast: number;
  /** 0..2, 1 = giữ nguyên. */
  saturation: number;
  /** -1..1, dương = ấm. */
  temperature: number;
  /** -1..1, dương = magenta. */
  tint: number;
  curve: ToneCurve;
  /** Nâng hạ kênh màu ở vùng tối, mỗi giá trị -0.08..0.08. */
  lift: [number, number, number];
  /** Khuếch đại kênh màu ở vùng sáng, mỗi giá trị 0.9..1.1. */
  gain: [number, number, number];
  /** Làm mờ đen, 0..1. */
  fade: number;
  /** Nhiễu hạt, 0..1. */
  grain: number;
  /** Tối góc, 0..1. */
  vignette: number;
  shadowTint: TintSetting;
  highlightTint: TintSetting;
  /** Ba màu đại diện cho swatch trong UI. */
  swatch: [string, string, string];
}

