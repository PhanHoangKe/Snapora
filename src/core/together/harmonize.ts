/**
 * Đưa người được cắt từ phòng của họ về **cùng một ánh sáng** với bối cảnh chung.
 *
 * Vì sao không dùng một bộ lọc chung: người ngồi cạnh cửa sổ và người ngồi trong
 * phòng bật đèn vàng có nhiệt độ màu, độ tương phản và hướng sáng khác nhau.
 * Áp cùng một bộ lọc lên cả hai chỉ làm chúng **cùng bị ám một màu** — mắt vẫn
 * đọc ra hai căn phòng khác nhau, thậm chí còn rõ hơn vì cả hai đều sai.
 *
 * Ở đây mỗi người được đo riêng rồi kéo về đích của bối cảnh, theo bốn bước:
 *
 * 1. **Phơi sáng** — kéo độ sáng trung bình của chính người đó về độ sáng của
 *    bối cảnh. Chỉ số này đo trên vùng chắc chắn là người, nên màu tường phòng
 *    cũ không tham gia vào phép tính.
 * 2. **Cân bằng trắng** — kéo sắc thái màu về phía ánh sáng của bối cảnh, có
 *    giới hạn chặt. Bù hết sẽ làm da mất sắc thái thật; bù một phần thì người
 *    vẫn giữ màu da của mình nhưng không còn lệch tông so với người bên cạnh.
 * 3. **Tương phản** — đưa độ lệch chuẩn của vùng người về mức của bối cảnh, để
 *    người chụp bằng webcam trong phòng tối không bị bệt cạnh người chụp bằng
 *    điện thoại ngoài trời.
 * 4. **Hướng sáng** — gradient sáng trên→dưới, đúng chiều của đèn studio trong
 *    bối cảnh (quầng sáng nằm phía trên). Đây là thứ khiến người "đứng trong"
 *    khung cảnh thay vì "được dán lên" khung cảnh.
 *
 * Không bước nào thay đổi hình học khuôn mặt, không làm mịn da, không sinh chi
 * tiết mới. Toàn bộ là phép nhân/cộng trên điểm ảnh, có trọng số alpha nên mép
 * tóc chuyển tiếp êm chứ không thành đường viền màu.
 */

import { clamp, clamp01 } from '../math';

/** Phần bối cảnh mà bước hiệu chỉnh cần — tách nhỏ để không phụ thuộc `studio.ts`. */
export interface SceneLight {
  /** Màu tường chính. */
  wall: string;
  /** Màu quầng sáng phía sau đầu. */
  glow: string;
  /** Màu sàn; `null` là nền liền. */
  floor: string | null;
}

export interface Rgb255 {
  r: number;
  g: number;
  b: number;
}

/** Đọc `#rrggbb` (hoặc `#rgb`); màu hỏng trả về xám trung tính thay vì ném lỗi. */
export function hexToRgb(hex: string): Rgb255 {
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return { r: 128, g: 128, b: 128 };
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return { r: 128, g: 128, b: 128 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export interface SubjectTone {
  /** Trung bình mỗi kênh, 0..1. */
  r: number;
  g: number;
  b: number;
  luma: number;
  /**
   * Độ sáng ở phân vị 99 — mức của điểm sáng nhất còn giữ chi tiết.
   *
   * Dùng để chặn phơi sáng. Cần riêng một con số này vì trung bình cả silhouette
   * bị **bộ quần áo** chi phối: người mặc áo khoác đen có trung bình 0,25 trong
   * khi mặt họ sáng 0,49, nên bộ hiệu chỉnh tưởng họ thiếu sáng và đẩy lên 32 %
   * — mặt cháy trắng, mất chi tiết da. Đo trên ảnh nhóm thật: độ sáng mặt
   * 124,9 → 166,8 khi bật hiệu chỉnh 0,5, điểm sáng nhất chạm 255.
   *
   * Đã thử thay hẳn phơi sáng bằng một thống kê "ánh sáng rọi lên người" (trung
   * bình dải phân vị 50–90). Đo lại trên cùng ba ảnh: kết quả **giống hệt** bản
   * chỉ dùng trần điểm sáng, mà thêm một cơ chế song song để sai. Đã bỏ; chỉ
   * giữ trần điểm sáng, vì nó tự giới hạn đúng chỗ cần giới hạn.
   */
  highlight: number;
  /** Độ lệch chuẩn của độ sáng — thước đo tương phản nội tại của chủ thể. */
  deviation: number;
  /** Số điểm đã dùng để đo; 0 nghĩa là không đo được. */
  samples: number;
}

/** Ngưỡng alpha để một điểm được tính là "chắc chắn thuộc người" khi đo tông. */
const TONE_ALPHA = 0.85;

/** Phân vị của điểm sáng nhất còn giữ chi tiết. */
const HIGHLIGHT_PERCENTILE = 0.99;
/**
 * Trần cho điểm sáng sau hiệu chỉnh.
 *
 * 0,96 chứ không phải 1,0: chạm 255 là mất hẳn chi tiết trên da, và không có
 * bước nào sau đó lấy lại được.
 */
const HIGHLIGHT_CEILING = 0.96;

/** Điểm mà tổng dồn trong histogram đạt `fraction` lần tổng số mẫu. */
function percentileLuma(histogram: Uint32Array, count: number, fraction: number): number {
  const goal = count * fraction;
  let running = 0;
  for (let bin = 0; bin < 256; bin += 1) {
    running += histogram[bin] as number;
    if (running >= goal) return bin / 255;
  }
  return 1;
}

export const DEFAULT_HARMONIZE_STRENGTH = 0.7;

/**
 * Đo tông của chủ thể trên chính vùng người, bỏ qua nền.
 *
 * Đo cả khung như trước là sai: nền phòng sáng hay tối sẽ kéo hệ số phơi sáng
 * đi, và người trong phòng tối bị tăng sáng quá tay.
 */
export function measureSubject(
  rgba: Uint8ClampedArray | Uint8Array,
  alpha: Float32Array,
  width: number,
  height: number,
): SubjectTone | null {
  const size = width * height;
  if (size === 0 || alpha.length < size) return null;

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let count = 0;
  const histogram = new Uint32Array(256);

  for (let index = 0; index < size; index += 1) {
    if ((alpha[index] as number) < TONE_ALPHA) continue;
    const offset = index * 4;
    const r = (rgba[offset] as number) / 255;
    const g = (rgba[offset + 1] as number) / 255;
    const b = (rgba[offset + 2] as number) / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumR += r;
    sumG += g;
    sumB += b;
    sumLuma += luma;
    sumLumaSq += luma * luma;
    const bin = Math.min(255, Math.max(0, Math.round(luma * 255)));
    histogram[bin] = (histogram[bin] as number) + 1;
    count += 1;
  }

  if (count < 64) return null;
  const luma = sumLuma / count;
  const variance = Math.max(0, sumLumaSq / count - luma * luma);
  return {
    r: sumR / count,
    g: sumG / count,
    b: sumB / count,
    luma,
    deviation: Math.sqrt(variance),
    highlight: percentileLuma(histogram, count, HIGHLIGHT_PERCENTILE),
    samples: count,
  };
}

export interface HarmonizationPlan {
  /** Hệ số nhân mỗi kênh (đã gộp phơi sáng, cân bằng trắng, tương phản). */
  gains: [number, number, number];
  /** Số hạng cộng mỗi kênh, đi kèm `gains` để giữ nguyên điểm giữa khi đổi tương phản. */
  offsets: [number, number, number];
  /** Độ dốc sáng trên→dưới (0 = phẳng). */
  gradient: number;
  /** Màu ánh sáng bối cảnh, 0..1. */
  light: [number, number, number];
  /** Lượng pha màu ánh sáng vào chủ thể. */
  tint: number;
}

/** Kế hoạch không làm gì — dùng khi tắt hiệu chỉnh hoặc không đo được tông. */
export const IDENTITY_PLAN: HarmonizationPlan = {
  gains: [1, 1, 1],
  offsets: [0, 0, 0],
  gradient: 0,
  light: [0.5, 0.5, 0.5],
  tint: 0,
};

/**
 * Độ sáng mục tiêu cho chủ thể, suy ra từ tường của bối cảnh.
 *
 * Xuất ra ngoài để bài đo chất lượng đọc đúng con số sản phẩm đang nhắm tới.
 * Nếu bài đo tự chép lại công thức này thì sớm muộn hai bên cũng lệch nhau, và
 * lúc đó bài đo sẽ khen một mức sáng mà sản phẩm không còn nhắm tới.
 *
 * Bối cảnh tối thì đích cũng tối: kéo mọi người về 0,55 như nhau sẽ làm người
 * đứng trên phông than trông như bị dán đè lên.
 */
export function sceneTargetLuma(scene: SceneLight): number {
  const wall = hexToRgb(scene.wall);
  const wallLuma = (0.2126 * wall.r + 0.7152 * wall.g + 0.0722 * wall.b) / 255;
  return 0.24 + 0.3 * wallLuma;
}

/**
 * Tính kế hoạch hiệu chỉnh cho một người.
 *
 * `strength` 0..1 là mức người dùng chọn: 0 là tắt hẳn (ảnh giữ nguyên như máy
 * gốc), 1 là kéo hết về bối cảnh. Mặc định của phòng là 0,7 — đủ để mắt đọc ra
 * "cùng một chỗ" mà vẫn giữ được sắc thái ánh sáng riêng.
 */
export function planHarmonization(
  tone: SubjectTone | null,
  scene: SceneLight,
  strength: number,
): HarmonizationPlan {
  const amount = clamp01(strength);
  if (!tone || amount <= 0) return IDENTITY_PLAN;

  const targetLuma = sceneTargetLuma(scene);
  // Chặn dưới 0,45 chứ không phải 0,7: người chụp ngoài nắng có độ sáng 0,55
  // đứng trên phông than cần hệ số 0,51, và mức chặn cũ 0,7 làm họ dừng lại ở
  // 0,385 — sáng hơn đích 35 %, đủ để mắt đọc ra "người này không ở đây". Đo
  // trên ảnh nhóm thật (xem QUALITY-REPORT) mới thấy mức chặn cũ là ràng buộc
  // thật, không phải giả thuyết. Chặn trên nới tương ứng cho phòng tối.
  //
  // Phơi sáng vẫn tính trên trung bình cả silhouette — nó **không** phải thước
  // đo ánh sáng, nhưng trần điểm sáng bên dưới tự chặn đúng chỗ cần chặn. Thử
  // thay bằng một thống kê "ánh sáng rọi lên người" thì kết quả đo được y hệt.
  const exposure = clamp(targetLuma / Math.max(tone.luma, 0.06), 0.45, 1.7);
  const exposureGain = 1 + (exposure - 1) * amount;

  const contrast = clamp(0.17 / Math.max(tone.deviation, 0.04), 0.88, 1.18);
  const contrastGain = 1 + (contrast - 1) * amount;

  const light = hexToRgb(scene.glow);
  const lightLuma = Math.max((0.2126 * light.r + 0.7152 * light.g + 0.0722 * light.b) / 255, 0.05);
  const lightChroma: [number, number, number] = [
    light.r / 255 / lightLuma,
    light.g / 255 / lightLuma,
    light.b / 255 / lightLuma,
  ];

  const channels: [number, number, number] = [tone.r, tone.g, tone.b];
  const gains: [number, number, number] = [1, 1, 1];
  const offsets: [number, number, number] = [0, 0, 0];

  for (let channel = 0; channel < 3; channel += 1) {
    const mean = channels[channel] as number;
    const subjectChroma = Math.max(mean, 0.02) / Math.max(tone.luma, 0.06);
    const targetChroma = lightChroma[channel] as number;
    // Số mũ 0,3: bù màu rất nhẹ. Bù mạnh tay sẽ đổi màu da của người thật.
    const whiteBalance = clamp(Math.pow(targetChroma / Math.max(subjectChroma, 0.02), 0.3), 0.9, 1.12);
    const wbGain = 1 + (whiteBalance - 1) * amount * 0.8;

    const gain = exposureGain * contrastGain * wbGain;
    // Tương phản phải quay quanh **trung bình của chính người đó**, nếu không
    // cả người bị đẩy sáng/tối thay vì chỉ giãn khoảng sáng tối:
    //   v' = ((v − mean)·k + mean)·e·wb  ⇒  gain = k·e·wb, offset = mean·(1−k)·e·wb
    const linearGain = exposureGain * wbGain;
    gains[channel] = gain;
    offsets[channel] = mean * (1 - contrastGain) * linearGain;
  }

  return limitHighlights(
    {
      gains,
      offsets,
      gradient: 0.12 * amount,
      light: [light.r / 255, light.g / 255, light.b / 255],
      tint: 0.05 * amount,
    },
    tone.highlight,
  );
}

/**
 * Kéo cả kế hoạch về phía "không làm gì" cho tới khi điểm sáng nhất không cháy.
 *
 * Phơi sáng và tương phản đều có thể đẩy điểm sáng vượt 255, và mỗi bước đều
 * có trần riêng nên nhìn từng bước thì không thấy — chỉ khi tính **kết quả cuối**
 * trên chính điểm sáng của người đó mới biết. Nội suy tuyến tính về phép biến
 * đổi đồng nhất giữ được hướng chỉnh (sáng lên hay tối đi, ấm hay lạnh) mà chỉ
 * giảm biên độ, nên ảnh không bị đổi tính chất.
 */
function limitHighlights(plan: HarmonizationPlan, highlight: number): HarmonizationPlan {
  const source = clamp(highlight, 0, 1);
  if (source <= 0.02) return plan;

  // Phép biến đổi thật là `(v·gain + offset)·rowFactor + tint`, với `rowFactor`
  // đạt cực đại ở hàng trên cùng. Bỏ số hạng đó ra khỏi phép chiếu là lý do
  // bản đầu của hàm này không chặn được gì: độ dốc cộng thêm tới 12 % ngay
  // trên vùng mặt, đúng chỗ dễ cháy nhất.
  const peakRow = 1 + Math.max(0, plan.gradient);
  let worst = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    const projected =
      (source * (plan.gains[channel] as number) + (plan.offsets[channel] as number)) * peakRow +
      (plan.light[channel] as number) * plan.tint;
    if (projected > worst) worst = projected;
  }
  if (worst <= HIGHLIGHT_CEILING) return plan;

  const room = Math.max(HIGHLIGHT_CEILING - source, 1e-6);
  const used = worst - source;
  const scale = clamp(room / used, 0, 1);

  return {
    ...plan,
    gains: plan.gains.map((gain) => 1 + (gain - 1) * scale) as [number, number, number],
    offsets: plan.offsets.map((offset) => offset * scale) as [number, number, number],
    gradient: plan.gradient * scale,
    tint: plan.tint * scale,
  };
}

/**
 * Áp kế hoạch lên điểm ảnh, có trọng số alpha.
 *
 * Trọng số alpha là điều kiện để mép tóc không thành đường viền: nếu áp thẳng,
 * phần bán trong suốt bị đổi màu mạnh hơn phần đặc, và mắt nhìn ra ngay một
 * vành sáng quanh đầu.
 */
export function applyHarmonization(
  rgba: Uint8ClampedArray | Uint8Array,
  alpha: Float32Array,
  width: number,
  height: number,
  plan: HarmonizationPlan,
): void {
  const size = width * height;
  if (size === 0 || alpha.length < size) return;
  const flat =
    plan.gradient === 0 && plan.tint === 0 && plan.gains.every((gain) => Math.abs(gain - 1) < 0.001);
  if (flat) return;

  const [gainR, gainG, gainB] = plan.gains;
  const [offR, offG, offB] = plan.offsets;
  const [lightR, lightG, lightB] = plan.light;
  const tintR = lightR * 255 * plan.tint;
  const tintG = lightG * 255 * plan.tint;
  const tintB = lightB * 255 * plan.tint;
  const rows = Math.max(1, height - 1);

  for (let y = 0; y < height; y += 1) {
    // Đèn studio ở phía trên: vai sáng hơn chân một chút.
    const rowFactor = 1 + plan.gradient * (1 - (2 * y) / rows);
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const index = row + x;
      const weight = alpha[index] as number;
      if (weight <= 0.002) continue;
      const offset = index * 4;
      const r = rgba[offset] as number;
      const g = rgba[offset + 1] as number;
      const b = rgba[offset + 2] as number;

      const targetR = (r * gainR + offR) * rowFactor + tintR;
      const targetG = (g * gainG + offG) * rowFactor + tintG;
      const targetB = (b * gainB + offB) * rowFactor + tintB;

      rgba[offset] = Math.round(clamp(r + (targetR - r) * weight, 0, 255));
      rgba[offset + 1] = Math.round(clamp(g + (targetG - g) * weight, 0, 255));
      rgba[offset + 2] = Math.round(clamp(b + (targetB - b) * weight, 0, 255));
    }
  }
}

/**
 * Màu bóng đổ trên sàn của bối cảnh.
 *
 * Bóng dùng một màu xám cố định sẽ lơ lửng trên sàn màu kem hoặc sàn xanh. Lấy
 * màu sàn tối đi 65% thì bóng thuộc về đúng mặt sàn đó, ở mọi bối cảnh.
 */
export function contactShadowColour(scene: SceneLight): string {
  const base = hexToRgb(scene.floor ?? scene.wall);
  const shade = 0.35;
  return `rgba(${Math.round(base.r * shade)},${Math.round(base.g * shade)},${Math.round(base.b * shade)},0.5)`;
}
