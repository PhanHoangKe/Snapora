/**
 * Xếp người vào ảnh nhóm theo **khung hình thật của từng người**.
 *
 * Nguyên tắc duy nhất: mọi người được chuẩn hoá theo **chiều cao đầu**, không
 * theo chiều cao silhouette. Đầu là thứ mắt dùng để phán "hai người này đứng
 * cùng một chỗ hay không": trong một tấm ảnh thật, hai người đứng cạnh nhau có
 * đầu xấp xỉ bằng nhau và ngang nhau, còn chân thì có thể bị cắt bởi mép ảnh.
 *
 * Ba hệ quả, đều là điều bộ ghép cũ làm sai:
 *
 * 1. **Cùng khung.** Nhóm lấy khung **chặt nhất** trong các thành viên. Người
 *    toàn thân bị cắt bớt xuống ngang ngực — không mất gì, vì phần bị cắt vẫn
 *    nằm trong ảnh gốc. Người cận mặt thì không thể kéo dài ra, nên không ai
 *    bị bịa thêm cơ thể.
 * 2. **Cùng cỡ đầu.** Hệ số phóng suy từ chiều cao đầu, nên người ngồi sát
 *    webcam không còn bị phóng to gấp ba.
 * 3. **Cùng đường chân.** Đáy vùng nhìn thấy của mọi người rơi vào cùng một
 *    hàng, nên vai và ngực thẳng hàng dù người ta ở những khung khác nhau.
 *
 * Hàm thuần, không canvas: khung ngắm và ảnh cuối gọi cùng một hàm với cùng dữ
 * liệu, nên không có đường nào để hai bên lệch nhau.
 */

import { clamp } from '../math';
import { cutRowFor, framingFromCoverage, framingWidthAt, HEAD_TO_BODY } from './framing';
import type { Framing, FramingClass } from './framing';

/** Vấn đề khiến **không nên** chụp: phải căn chỉnh lại, không phải cảnh báo suông. */
export type FramingBlocker = 'headCut' | 'tooFar' | 'lowResolution' | 'tooTight';

export interface ArrangableSubject {
  id: string;
  framing: Framing;
  /** Số điểm ảnh chiều cao đầu có thật trong ảnh nguồn, trước khi phóng lên. */
  sourceHeadPx: number;
  /** Tâm ngang người dùng chọn, 0..1; `null` là để bộ xếp tự đặt. */
  x: number | null;
  /** Hệ số nhân cỡ do người dùng chọn; 1 là mặc định. */
  scale: number;
}

export interface Arrangement {
  id: string;
  /** Tâm ngang, px trên khung vẽ. */
  x: number;
  /** Hệ số phóng từ toạ độ canvas của mảnh cắt. */
  scale: number;
  /** Số hàng được vẽ tính từ đỉnh canvas mảnh cắt. */
  sourceHeight: number;
  /** Đỉnh đầu đặt ở hàng này, px. */
  headTop: number;
}

export interface ArrangementPlan {
  placements: Arrangement[];
  /** Tỉ lệ cơ thể chung của cả nhóm, 0..1. */
  coverage: number;
  /** Khung chung suy ra từ `coverage`. */
  framing: FramingClass;
  /** Chiều cao đầu mục tiêu, px. */
  headHeight: number;
  /** Có vẽ đường sàn và bóng chạm sàn không. */
  floor: boolean;
  /** Hàng mà đáy vùng nhìn thấy của mọi người rơi vào, px. */
  baseline: number;
  /**
   * Số hàng cắt bỏ ở **mép trên** cho khung vừa nội dung, px.
   *
   * Nhóm đông người bị giới hạn bề rộng: ba người vai kề vai trong khung 2400
   * px thì mỗi người chỉ rộng chừng 1000 px, và vùng cơ thể nhìn thấy chỉ cao
   * 836 px — trong khi khung cao 1500 px. Giữ nguyên khung thì 44 % phía trên
   * là nền trống, người bị dồn xuống đáy. Cắt phần trống đó đi thì ảnh còn
   * 2400×896, đúng tỉ lệ một tấm ảnh chụp thật.
   *
   * Đây là phép cắt **khung**, không phải cắt người: mọi thứ đã vẽ xong, chỉ bỏ
   * phần nền không có ai.
   */
  cropTop: number;
  /** Người cần căn chỉnh lại camera trước khi chụp. */
  blockers: { id: string; reason: FramingBlocker }[];
}

/** Phần chiều cao khung mà vùng cơ thể nhìn thấy chiếm — chừa lề trên và dưới. */
const TARGET_FILL = 0.78;
/**
 * Hàng đích cho đáy vùng cơ thể nhìn thấy khi nhóm **đứng trên sàn**.
 *
 * Chừa một dải sàn phía dưới chân, như ảnh chụp thật.
 */
const BASELINE_TARGET = 0.96;
/**
 * Hàng đích khi nhóm **không có sàn** (bán thân, cận mặt).
 *
 * Không có sàn thì không có gì để đứng lên: thân phải chạy ra ngoài mép dưới
 * ảnh. Đặt đáy vùng nhìn thấy **dưới** mép khung một chút, nên ảnh bị cắt ngang
 * thân đúng như một tấm ảnh chụp thật, thay vì thân kết thúc lơ lửng giữa khung
 * với một khoảng nền trống bên dưới.
 */
const BASELINE_CUT = 1.02;
/** Đỉnh đầu không được lên cao hơn mức này (chừa khoảng thở phía trên). */
const HEAD_MARGIN_MIN = 0.05;
/**
 * Khoảng thở giữ nguyên phía trên đỉnh đầu khi cắt khung, theo bội số chiều cao
 * đầu. Khoảng 1/3 chiều cao đầu — đủ để tóc không chạm mép, như ảnh chân dung.
 */
const HEADROOM_HEADS = 0.35;
/** Không cắt quá phần này chiều cao khung: cắt sâu hơn là do bố cục sai, không phải do khung thừa. */
const MAX_CROP = 0.55;
/** Hai người đứng cạnh nhau thì vai chồng lên nhau chừng này. */
const SHOULDER_OVERLAP = 0.9;
/** Cả nhóm không được tràn quá phần này bề rộng khung. */
const MAX_SPAN = 0.94;
/** Dưới mức này thì đầu quá nhỏ để ghép thành ảnh nhóm đọc được. */
const MIN_SOURCE_HEAD_PX = 36;
/**
 * Khung chặt nhất còn dựng được ảnh nhóm.
 *
 * Suy từ giải phẫu chứ không phải từ ảnh mẫu: vai xuất hiện ở khoảng 1,4 lần
 * chiều cao đầu tính từ đỉnh đầu, mà thân người cao 7,4 lần đầu — nên dưới
 * 1,4/7,4 ≈ 0,19 thì trong khung **không có vai**. Không có vai thì hai người
 * không thể đứng cạnh nhau, và cả nhóm thành một hàng đầu khổng lồ.
 *
 * Đo trên ảnh thật: khung chỉ có mặt cho 0,145; khung ngang ngực cho 0,23–0,32.
 * Ngưỡng 0,19 nằm giữa hai nhóm đó.
 */
const MIN_GROUP_COVERAGE = 0.19;
/**
 * Phóng đầu quá mức này là bắt đầu nhìn thấy điểm ảnh.
 *
 * 2,5 lần tương đương zoom số 2,5× — chấp nhận được cho một tấm ảnh kỷ niệm
 * xem trên màn hình, và đã kiểm bằng mắt trên ảnh 1080p phóng lên 2400×1500.
 * Vượt nữa thì tóc thành các mảng màu và mắt mất chi tiết, lúc đó phải nói
 * thẳng là camera không đủ nét thay vì ghép ra một tấm ảnh nhoè.
 */
const MAX_HEAD_UPSCALE = 2.5;

/**
 * Tính bố cục cho cả nhóm.
 *
 * `width`/`height` là kích thước khung vẽ đích (ảnh cuối hoặc khung ngắm), nên
 * cùng một hàm cho ra bố cục tỉ lệ y hệt ở hai độ phân giải.
 */
export function planArrangement(
  subjects: readonly ArrangableSubject[],
  width: number,
  height: number,
): ArrangementPlan {
  const empty: ArrangementPlan = {
    placements: [],
    coverage: 1,
    framing: 'full',
    headHeight: 0,
    floor: true,
    baseline: height,
    cropTop: 0,
    blockers: [],
  };
  if (subjects.length === 0 || width < 8 || height < 8) return empty;

  // Khung chung = khung chặt nhất. Không ai bị kéo dài ra ngoài dữ liệu có thật.
  let coverage = 1;
  for (const subject of subjects) coverage = Math.min(coverage, subject.framing.coverage);
  coverage = clamp(coverage, 0.1, 1);

  let headHeight = (TARGET_FILL * height) / (HEAD_TO_BODY * coverage);

  // Thu nhỏ cho vừa bề rộng. Lặp vài lượt vì thu nhỏ đầu lại làm hẹp vai, nên
  // một lượt là chưa đủ để biết có vừa hay không.
  let scales: number[] = [];
  let widths: number[] = [];
  let cutRows: number[] = [];
  let spacing: number[] = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    scales = [];
    widths = [];
    cutRows = [];
    spacing = [];
    for (const subject of subjects) {
      const scale = (headHeight * subject.scale) / Math.max(1, subject.framing.headHeight);
      const cut = cutRowFor(subject.framing, coverage);
      scales.push(scale);
      cutRows.push(cut);
      widths.push(framingWidthAt(subject.framing, cut - 1) * scale);
    }
    let span = 0;
    for (let index = 1; index < subjects.length; index += 1) {
      const gap = ((widths[index - 1] as number) + (widths[index] as number)) / 2 * SHOULDER_OVERLAP;
      spacing.push(gap);
      span += gap;
    }
    // Bề rộng cả nhóm là khoảng cách tâm **cộng hai nửa thân hai đầu**. Chỉ đo
    // khoảng cách tâm là bỏ sót đúng phần thân bị tràn ra ngoài khung — và đó
    // là lỗi đã thấy trên ảnh thật: người ngoài cùng bị cắt mất một bên vai.
    const extent = span + ((widths[0] as number) + (widths[widths.length - 1] as number)) / 2;
    if (extent <= width * MAX_SPAN || headHeight < height * 0.02) break;
    headHeight *= (width * MAX_SPAN) / extent;
  }

  // Canh dọc sau khi đã biết cỡ đầu.
  //
  // Chỉ chặn ở **mép trên**, không chặn ở mép dưới. Bản trước chặn cả hai đầu
  // (`HEAD_MARGIN_MAX = 0,3`) và hậu quả thấy được trên ảnh thật: nhóm bị giới
  // hạn bề rộng nên vùng cơ thể ngắn hơn khung, đỉnh đầu bị đẩy lên 0,3, và
  // phần dưới thành một khoảng nền trống 214 px — ba người lơ lửng, thân tan
  // dần vào nền. Giới hạn bề rộng là có thật và không thể vượt, nên chỗ thiếu
  // phải trả bằng **khoảng trống phía trên**, không phải bằng một mối nối lửng
  // giữa thân người.
  const floor = coverage >= 0.84;
  const visibleSpan = coverage * HEAD_TO_BODY * headHeight;
  const target = height * (floor ? BASELINE_TARGET : BASELINE_CUT);
  const headTop = Math.max(target - visibleSpan, height * HEAD_MARGIN_MIN);
  const baseline = headTop + visibleSpan;

  // Cắt bớt nền trống phía trên. Không bao giờ cắt vào tóc: luôn chừa
  // `HEADROOM_HEADS` chiều cao đầu ở trên đỉnh.
  const contentTop = headTop - headHeight * HEADROOM_HEADS;
  const cropTop = Math.round(clamp(contentTop, 0, height * MAX_CROP));

  // Đặt từ trái sang phải, cả nhóm cân giữa khung — cân theo **bề rộng thân**
  // chứ không theo khoảng cách tâm, nếu không nhóm sẽ lệch về một bên.
  let span = 0;
  for (const gap of spacing) span += gap;
  const extent = span + ((widths[0] as number) + (widths[widths.length - 1] as number)) / 2;
  let cursor = (width - extent) / 2 + (widths[0] as number) / 2;

  const placements: Arrangement[] = [];
  const blockers: { id: string; reason: FramingBlocker }[] = [];

  for (let index = 0; index < subjects.length; index += 1) {
    const subject = subjects[index] as ArrangableSubject;
    const scale = scales[index] as number;
    const cut = cutRows[index] as number;
    if (index > 0) cursor += spacing[index - 1] as number;

    const framing = subject.framing;
    // Người dùng đã kéo ai đó sang chỗ khác thì tôn trọng vị trí đó; chỉ những
    // người chưa bị kéo mới nằm trong dàn tự động.
    const x = subject.x === null ? cursor : clamp(subject.x, 0, 1) * width;

    placements.push({ id: subject.id, x, scale, sourceHeight: cut, headTop });

    if (framing.headClipped) blockers.push({ id: subject.id, reason: 'headCut' });
    else if (framing.coverage < MIN_GROUP_COVERAGE) blockers.push({ id: subject.id, reason: 'tooTight' });
    else if (subject.sourceHeadPx < MIN_SOURCE_HEAD_PX) blockers.push({ id: subject.id, reason: 'tooFar' });
    else if (headHeight > subject.sourceHeadPx * MAX_HEAD_UPSCALE) {
      blockers.push({ id: subject.id, reason: 'lowResolution' });
    }
  }

  return {
    placements,
    coverage,
    framing: framingFromCoverage(coverage),
    headHeight,
    // Khung cận mặt không có sàn: vẽ đường sàn dưới ngực sẽ thành một vệt ngang
    // vô nghĩa giữa người.
    floor,
    baseline,
    cropTop,
    blockers,
  };
}
