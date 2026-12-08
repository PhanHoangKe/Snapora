/**
 * Đo "khung hình này ghi được bao nhiêu cơ thể" từ chính mặt nạ alpha.
 *
 * Vì sao cần: bộ ghép cũ chuẩn hoá mọi người theo **chiều cao silhouette nhìn
 * thấy**. Người ngồi sát webcam chỉ có đầu và ngực trong khung, nên silhouette
 * của họ cao chưa bằng nửa người thật — và bị phóng to gấp ba để "bằng" người
 * đứng xa. Kết quả là một cái đầu khổng lồ bị cắt ngang ngực, đứng trên đường
 * sàn. Đó là lỗi hình học, không phải lỗi thẩm mỹ: không có cách nào sửa nó ở
 * bước vẽ, phải sửa ở bước **biết người ta đang ở khung nào**.
 *
 * Cách đo, không cần thêm mô hình nào:
 *
 * 1. Dựng biên dạng bề rộng silhouette theo từng hàng (một lượt duyệt alpha).
 * 2. Tìm đỉnh đầu, rồi tìm **cổ** — điểm hẹp nhất giữa đầu và vai. Khoảng cách
 *    đỉnh đầu → cổ là chiều cao đầu.
 * 3. Nhân trắc học: người trưởng thành cao khoảng 7,4 lần chiều cao đầu. Nhân
 *    lên là có ước lượng chiều cao toàn thân, dù phần lớn thân nằm ngoài khung.
 * 4. Tỉ lệ `phần nhìn thấy / toàn thân` cho biết khung là cận mặt, bán thân,
 *    hay toàn thân.
 *
 * Con số này là **ước lượng**, không phải phép đo chính xác: người ngồi, người
 * cúi, người mặc áo rộng đều làm nó lệch. Vì vậy nó chỉ dùng để **chọn cách
 * xếp**, và mọi trường hợp không đủ dữ liệu đều bị chặn thay vì đoán bừa.
 *
 * Toàn bộ là hàm thuần trên `Float32Array` — kiểm thử được trong Node, và khung
 * ngắm với ảnh cuối đọc cùng một kết quả.
 */

import { clamp } from '../math';

export type FramingClass = 'closeup' | 'bust' | 'half' | 'full';

/**
 * Chiều cao toàn thân chia cho chiều cao đầu.
 *
 * 7,4 là giá trị trung vị của người trưởng thành (nam ~7,5; nữ ~7,2). Chọn thấp
 * hơn trung bình một chút để khi lệch thì lệch về phía "coi như thân còn dài
 * hơn thực tế" — tức là chọn khung rộng hơn, an toàn hơn là cắt mất người.
 */
export const HEAD_TO_BODY = 7.4;

/** Ngưỡng alpha để một điểm ảnh được tính là thuộc người. */
const BODY_ALPHA = 0.5;

export interface Framing {
  /** Hàng đầu tiên có người. */
  headTop: number;
  /** Hàng cổ ước lượng — dùng làm mốc chiều cao đầu. */
  chinY: number;
  /** Chiều cao đầu ước lượng, px. */
  headHeight: number;
  /** Bề rộng lớn nhất của đầu (tính cả tóc/mũ), px. */
  headWidth: number;
  /** Hàng vai: nơi silhouette nở ra sau cổ. */
  shoulderY: number;
  /** Hàng cuối cùng có người. */
  bottom: number;
  /** Chiều cao phần cơ thể nhìn thấy, px. */
  visibleHeight: number;
  /** Chiều cao toàn thân suy ra từ chiều cao đầu, px. */
  bodyHeight: number;
  /** Tỉ lệ cơ thể được ghi lại, 0..1. */
  coverage: number;
  /** Loại khung suy ra từ `coverage`. */
  framing: FramingClass;
  /** Đỉnh đầu chạm mép trên khung nguồn — không thể dựng lại phần bị cắt. */
  headClipped: boolean;
  /** Thân chạm mép dưới khung nguồn — phần dưới nằm ngoài camera. */
  bottomClipped: boolean;
  /**
   * Bề rộng silhouette theo từng hàng, đã làm trơn.
   *
   * Bộ xếp dùng nó để biết hai người đứng cạnh nhau thì vai chạm nhau ở đâu,
   * thay vì đoán một khoảng cách cố định cho mọi khung hình.
   */
  profile: Float32Array;
}

/** Bề rộng silhouette tại một hàng, kẹp trong biên. */
export function framingWidthAt(framing: Framing, y: number): number {
  const index = clamp(Math.round(y), 0, framing.profile.length - 1);
  return framing.profile[index] as number;
}

/** Làm trơn biên dạng bằng cửa sổ 5 hàng — mép tóc lởm chởm sẽ tạo cực trị giả. */
function smoothWidths(raw: Float32Array): Float32Array {
  const out = new Float32Array(raw.length);
  const last = raw.length - 1;
  for (let y = 0; y <= last; y += 1) {
    let sum = 0;
    for (let k = -2; k <= 2; k += 1) {
      sum += raw[clamp(y + k, 0, last)] as number;
    }
    out[y] = sum / 5;
  }
  return out;
}

/** Suy loại khung từ tỉ lệ cơ thể được ghi. */
export function framingFromCoverage(coverage: number): FramingClass {
  if (coverage >= 0.86) return 'full';
  if (coverage >= 0.52) return 'half';
  if (coverage >= 0.26) return 'bust';
  return 'closeup';
}

/** Thứ tự từ chặt tới rộng — dùng để lấy khung **chặt nhất** của cả nhóm. */
export const FRAMING_ORDER: readonly FramingClass[] = ['closeup', 'bust', 'half', 'full'];

export function framingRank(framing: FramingClass): number {
  return FRAMING_ORDER.indexOf(framing);
}

/**
 * Đo khung của một người từ mặt nạ alpha ở độ phân giải đích.
 *
 * Trả `null` khi không có đủ điểm ảnh để đo — bên gọi phải coi đó là "không
 * biết", không phải "toàn thân".
 */
/**
 * Mốc đầu đo từ nguồn khác — hiện là hộp mặt của mô hình dò mặt.
 *
 * Có mốc này thì chiều cao đầu không còn phụ thuộc vào tóc và mũ, nên tỉ lệ
 * giữa các thành viên đúng hơn hẳn. Không có thì bên dưới tự đo từ silhouette.
 */
export interface FramingHint {
  headTop: number;
  headHeight: number;
}

export function measureFraming(
  alpha: Float32Array,
  width: number,
  height: number,
  threshold = BODY_ALPHA,
  hint?: FramingHint,
): Framing | null {
  const size = width * height;
  if (width < 8 || height < 8 || alpha.length < size) return null;

  const left = new Int32Array(height).fill(width);
  const right = new Int32Array(height).fill(-1);
  const count = new Int32Array(height);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    let first = width;
    let last = -1;
    let hits = 0;
    for (let x = 0; x < width; x += 1) {
      if ((alpha[row + x] as number) < threshold) continue;
      if (x < first) first = x;
      if (x > last) last = x;
      hits += 1;
    }
    if (hits > 0) {
      left[y] = first;
      right[y] = last;
      count[y] = hits;
    }
  }

  // Một hàng chỉ được tính là "có người" khi có đủ điểm ảnh **và** nằm trong
  // một dải liên tiếp. Một sợi tóc lạc hay một đốm nhiễu ở góc khung không được
  // phép kéo đỉnh đầu lên, vì đỉnh đầu quyết định chiều cao đầu, mà chiều cao
  // đầu quyết định cỡ của cả người trong ảnh nhóm.
  const minRun = Math.max(2, Math.round(width * 0.004));
  const minRows = Math.max(3, Math.round(height * 0.012));
  const dense = (y: number): boolean => (count[y] as number) >= minRun;
  const runFrom = (start: number, step: number): number => {
    let run = 0;
    for (let y = start; y >= 0 && y < height && dense(y) && run < minRows; y += step) run += 1;
    return run;
  };

  let headTop = -1;
  for (let y = 0; y < height; y += 1) {
    if (!dense(y)) continue;
    if (runFrom(y, 1) >= minRows) {
      headTop = y;
      break;
    }
  }
  let bottom = -1;
  for (let y = height - 1; y >= 0; y -= 1) {
    if (!dense(y)) continue;
    if (runFrom(y, -1) >= minRows) {
      bottom = y;
      break;
    }
  }
  if (headTop < 0 || bottom < headTop) return null;

  const raw = new Float32Array(height);
  for (let y = headTop; y <= bottom; y += 1) {
    raw[y] =
      (right[y] as number) >= (left[y] as number)
        ? (right[y] as number) - (left[y] as number) + 1
        : 0;
  }
  const profile = smoothWidths(raw);

  const span = bottom - headTop + 1;
  const at = (y: number): number => profile[clamp(y, 0, height - 1)] as number;

  if (hint && hint.headHeight >= 4) {
    return finishFraming({
      profile,
      at,
      height,
      headTop: Math.round(hint.headTop),
      headHeight: Math.round(hint.headHeight),
      silhouetteTop: headTop,
      bottom,
      span,
    });
  }

  // Đầu: đỉnh cục bộ **đầu tiên** tính từ trên xuống. Không lấy hàng rộng nhất
  // trong một cửa sổ cố định — với người toàn thân, cửa sổ đó bao luôn cả vai
  // và "đầu" sẽ thành vai. Đỉnh đầu tiên thì luôn là đầu, ở mọi khung hình.
  let headPeak = headTop;
  for (let row = headTop + 1; row <= bottom; row += 1) {
    if (at(row) > at(headPeak)) headPeak = row;
    else if (at(row) < at(headPeak) * 0.985) break;
  }

  // Cổ: đáy của đoạn hẹp lại **đầu tiên** sau đỉnh đầu. Nếu bề rộng không giảm
  // đáng kể thì đầu và vai dính liền (áo cổ lông, tóc phủ vai) — lúc đó không
  // có cổ để tìm, và bên dưới dùng phép suy từ bề rộng đầu.
  //
  // Đã thử một biến thể khác: lấy hàng **hẹp nhất** trong cửa sổ suy từ bề rộng
  // đầu, để cứu trường hợp tóc xoăn làm bề rộng không giảm đơn điệu. Đo lại
  // trên ba ảnh thật thì nó **làm sai thêm** (đầu street 190→202 px, coffee
  // 240→271 px, tức phóng đại 6–13 %) mà vẫn không cứu được ca tóc dreadlock,
  // vì cửa sổ ấy cũng bị chính bề rộng tóc thổi phồng lên. Đã bỏ.
  const neckEnd = Math.min(bottom - 2, headPeak + Math.round(span * 0.35));
  let chinY = -1;
  let neckWidth = Number.POSITIVE_INFINITY;
  let cursor = headPeak + 1;
  while (cursor <= neckEnd && at(cursor) <= at(cursor - 1) + 0.5) cursor += 1;
  if (cursor - 1 > headPeak) {
    chinY = cursor - 1;
    neckWidth = at(chinY);
  }

  // Một chỗ hẹp chỉ là **cổ** khi bên dưới nó có vai nở ra. Nếu không, đó chỉ
  // là chỗ silhouette kết thúc (người bị cắt ở ngực) — nhận nhầm thì chiều cao
  // đầu thành chiều cao cả khung và mọi phép xếp sau đó đều sai.
  const peakWidth = Math.max(at(headPeak), 1);
  let shoulderProbe = neckWidth;
  if (chinY > 0) {
    const probeEnd = Math.min(bottom, chinY + Math.round(span * 0.25));
    for (let row = chinY; row <= probeEnd; row += 1) {
      if (at(row) > shoulderProbe) shoulderProbe = at(row);
    }
  }
  const neckFound =
    chinY > headPeak &&
    chinY < bottom - 2 &&
    neckWidth <= peakWidth * 0.94 &&
    shoulderProbe >= neckWidth * 1.3;

  let headHeight: number;
  if (neckFound) {
    headHeight = chinY - headTop;
  } else {
    // Không tìm được cổ: suy chiều cao đầu từ bề rộng. Tỉ lệ cao/rộng của đầu
    // người (tính cả tóc) khoảng 1,3; dùng 1,3 để không thổi phồng chiều cao
    // toàn thân rồi biến người toàn thân thành "bán thân".
    headHeight = Math.round(peakWidth * 1.3);
    neckWidth = peakWidth * 0.55;
  }
  headHeight = Math.max(headHeight, peakWidth * 0.9, 2);

  return finishFraming({ profile, at, height, headTop, headHeight, silhouetteTop: headTop, bottom, span, neckWidth });
}

/**
 * Phần dùng chung của hai đường đo: từ (đỉnh đầu, chiều cao đầu) suy ra phần
 * còn lại của `Framing`.
 *
 * Tách ra để đường "đo từ silhouette" và đường "đo từ hộp mặt" không thể lệch
 * nhau ở các bước sau — nếu mỗi bên tự tính `coverage` thì sớm muộn cũng có hai
 * định nghĩa khung hình trong cùng một sản phẩm.
 */
function finishFraming(args: {
  profile: Float32Array;
  at: (y: number) => number;
  height: number;
  headTop: number;
  headHeight: number;
  /** Hàng đầu tiên silhouette thực sự có mặt — để phát hiện đầu bị cắt. */
  silhouetteTop: number;
  bottom: number;
  span: number;
  /** Bề rộng cổ nếu đã đo được; bỏ trống thì suy từ bề rộng đầu. */
  neckWidth?: number;
}): Framing {
  const { profile, at, height, headTop, headHeight, silhouetteTop, bottom, span } = args;
  const chinY = headTop + headHeight;

  let headWidth = 1;
  const widthEnd = Math.min(bottom, chinY);
  for (let row = Math.max(0, headTop); row <= widthEnd; row += 1) {
    if (at(row) > headWidth) headWidth = at(row);
  }

  const neckWidth = args.neckWidth ?? headWidth * 0.55;
  let shoulderY = chinY;
  const shoulderEnd = Math.min(bottom, chinY + Math.round(span * 0.3));
  for (let row = Math.max(0, chinY); row <= shoulderEnd; row += 1) {
    if (at(row) >= neckWidth * 1.5) {
      shoulderY = row;
      break;
    }
  }

  const visibleHeight = bottom - headTop + 1;
  const bodyHeight = headHeight * HEAD_TO_BODY;
  const bottomClipped = bottom >= height - 2;

  // Thân nằm gọn trong khung thì chắc chắn là toàn thân, bất kể phép đo đầu
  // lệch thế nào: không có phần nào bị cắt thì không có gì để suy diễn.
  const coverage = bottomClipped ? clamp(visibleHeight / bodyHeight, 0.06, 0.999) : 1;

  return {
    headTop,
    chinY,
    headHeight,
    headWidth,
    shoulderY,
    bottom,
    visibleHeight,
    bodyHeight,
    coverage,
    framing: framingFromCoverage(coverage),
    // Đầu bị cắt khi mép trên của silhouette — hoặc đỉnh đầu suy ra — nằm
    // ngoài khung. Kiểm cả hai: hộp mặt có thể nằm trong khung trong khi phần
    // tóc phía trên đã bị cắt mất.
    headClipped: silhouetteTop <= 1 || headTop < 0,
    bottomClipped,
    profile,
  };
}

/**
 * Hàng cắt dưới để mọi người trong nhóm có cùng khung.
 *
 * Nhóm chỉ có thể **thu hẹp** về khung chặt nhất: cắt bớt thân của người toàn
 * thân thì không mất gì (phần bị cắt vẫn nằm trong ảnh gốc), còn kéo dài người
 * cận mặt ra thì phải bịa ra cơ thể — điều cấm.
 */
export function cutRowFor(framing: Framing, coverage: number): number {
  const row = framing.headTop + coverage * framing.bodyHeight;
  return clamp(Math.round(row), framing.headTop + 1, framing.bottom + 1);
}
