/**
 * Đo tính nhất quán ánh sáng giữa hai người thật ở hai nguồn sáng khác nhau.
 *
 * Bài đo một người (`matting-harness.ts`) trả lời câu "mép cắt có sạch không".
 * Nó không trả lời được câu hỏi quyết định của sản phẩm: hai người ngồi trong
 * hai căn phòng khác nhau, sau khi ghép, có đọc ra **cùng một chỗ** không.
 *
 * Hai nguồn dưới đây đều là người thật, chọn vì chúng khác nhau đúng ở những
 * thứ gây lệch:
 *
 * - Ảnh CC0 ngoài trời — nắng ấm, tương phản cao, toàn thân.
 * - Khung hình phỏng vấn trong nhà — đèn phẳng, tông lạnh hơn, chỉ đầu–ngực.
 *
 * ## Vì sao bài đo không xuất một "ảnh nhóm"
 *
 * Hai nguồn này **không** dựng được một ảnh nhóm trung thực: một bên là toàn
 * thân trong 231×280 px, bên kia là cận mặt 1080p. Bộ ghép chuẩn hoá theo chiều
 * cao silhouette, nên nếu đem cả hai đặt lên sàn thì người cận mặt bị phóng to
 * như thể ngực là chân — và tấm ảnh sẽ nói về lỗi hình học chứ không nói gì về
 * ánh sáng. Đó là lỗi thật (xem `group-clipped-source.png`), nhưng nó không
 * phải thứ bài đo này định đo.
 *
 * Thay vào đó bài đo xuất **lưới ánh sáng**: mỗi người, ở mỗi mức hiệu chỉnh,
 * đặt trên đúng bối cảnh đó, không chuẩn hoá tỉ lệ. Mắt so bốn ô với nhau và
 * trả lời câu hỏi thật: người này có cùng ánh sáng với người kia không.
 *
 * ## Ba con số
 *
 * - `lumaSpread` — chênh lệch độ sáng giữa hai người. Nhỏ lại là tốt.
 * - `warmthSpread` — chênh lệch nhiệt độ màu (r − b). Nhỏ lại nghĩa là hết cảnh
 *   một người ám vàng còn người kia ám xanh.
 * - `towardScene` — mỗi người có thực sự đi về phía độ sáng của bối cảnh không.
 *
 * Phải đo cả ba. Nếu phép hiệu chỉnh chỉ kéo hai người về một giá trị chung
 * **sai** thì `lumaSpread` vẫn nhỏ mà ảnh vẫn sai — nhỏ hơn không có nghĩa là
 * đúng hơn. Vì vậy `towardScene` mới là điều kiện, `spread` chỉ là dấu hiệu.
 */

import { measureSubject, sceneTargetLuma } from '../src/core/together/harmonize';
import type { SubjectTone } from '../src/core/together/harmonize';
import type { GroupFrame } from '../src/core/together/composition';
import {
  composeStudioPhoto,
  cutoutFrom,
  defaultSeats,
  getStudioScene,
  paintSceneBackdrop,
} from '../src/core/together/studio';
import type { StudioPerson, StudioScene } from '../src/core/together/studio';
import { cropAroundSubject } from './matting-harness';

/** Một lần đọc tông của một người, kèm nhãn để đọc log. */
export interface SubjectReading {
  label: string;
  /** Độ sáng trung bình vùng chắc chắn là người, 0..1. */
  luma: number;
  /** Nhiệt độ màu thô: đỏ trừ xanh dương. Dương là ngấm ấm. */
  warmth: number;
  /** Độ lệch chuẩn độ sáng — tương phản nội tại của chính người đó. */
  deviation: number;
  samples: number;
  /**
   * Silhouette **trong khung đang đo** có chạm mép không.
   *
   * Đọc cùng với số đo: người chạm mép dưới được phóng theo chiều cao phần thân
   * nhìn thấy được. Số đo ánh sáng vẫn đúng — nó đo trên điểm ảnh thật — nhưng
   * hình học thì không, và người đọc phải biết điều đó.
   */
  touchesEdge: { top: boolean; bottom: boolean; left: boolean; right: boolean } | null;
}

/** Toàn bộ số đo của một mức hiệu chỉnh. */
export interface StageReading {
  people: SubjectReading[];
  /** Chênh lệch độ sáng giữa người sáng nhất và tối nhất. */
  lumaSpread: number;
  /** Chênh lệch nhiệt độ màu giữa hai cực. */
  warmthSpread: number;
}

export interface GroupResult {
  /** Độ sáng bối cảnh đang nhắm tới — đọc từ chính sản phẩm. */
  targetLuma: number;
  off: StageReading;
  on: StageReading;
  /** Lưới ánh sáng: mỗi hàng một mức, mỗi cột một người. */
  sheet: string;
  /**
   * Ảnh nhóm do chính sản phẩm ghép ra, kèm theo để thấy lỗi tỉ lệ khi nguồn
   * bị cắt thân. **Không** dùng để đánh giá ánh sáng — xem đầu tệp.
   */
  composite: string;
  cellSize: number;
}

/** Nguồn đưa vào: một khung hình đã dựng sẵn, kèm nhãn để đọc log. */
export interface GroupSource {
  label: string;
  image: CanvasImageSource;
  width: number;
  height: number;
}

/**
 * Dựng hai nguồn mẫu: người ngoài trời và người trong nhà.
 *
 * Đặt ở đây thay vì trong bài kiểm thử để hai bài đo dùng chung đúng một cách
 * dựng nguồn. Nếu mỗi bài tự giải mã video theo cách riêng thì sớm muộn chúng
 * lấy hai khung hình khác nhau và hai bộ số không còn so sánh được.
 *
 * Trả `null` khi trình duyệt không giải mã được WebM — bài gọi phải bỏ qua,
 * không được thay bằng ảnh khác.
 */
export async function fixtureSources(options: {
  photoUrl: string;
  videoUrl: string;
  /** Giây trong video; bỏ qua phần mở đầu tối. */
  videoTime?: number;
}): Promise<GroupSource[] | null> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (!video.canPlayType('video/webm')) return null;
  video.src = options.videoUrl;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('không giải mã được video'));
  });
  video.currentTime = options.videoTime ?? 14;
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
  });
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  // Chụp ra canvas: đọc thẳng `HTMLVideoElement` nhiều lần sẽ mất khung đã seek.
  const frame = canvasOf(video.videoWidth, video.videoHeight);
  frame.getContext('2d')?.drawImage(video, 0, 0);

  const photo = new Image();
  photo.src = options.photoUrl;
  await photo.decode();

  return [
    {
      label: 'ngoài trời',
      image: photo,
      width: photo.naturalWidth,
      height: photo.naturalHeight,
    },
    { label: 'trong nhà', image: frame, width: frame.width, height: frame.height },
  ];
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/**
 * Đọc tông của một mảnh cắt bằng chính hàm sản phẩm dùng để lập kế hoạch.
 *
 * Dùng lại `measureSubject` thay vì tự đếm điểm ảnh: nếu bài đo tự định nghĩa
 * "vùng người" theo cách khác thì nó đang khen một phép đo khác với phép đo
 * điều khiển ảnh thật.
 */
function toneOf(canvas: HTMLCanvasElement): SubjectTone | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const alpha = new Float32Array(canvas.width * canvas.height);
  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = (image.data[index * 4 + 3] ?? 0) / 255;
  }
  return measureSubject(image.data, alpha, canvas.width, canvas.height);
}

function readingOf(
  label: string,
  tone: SubjectTone | null,
  touchesEdge: SubjectReading['touchesEdge'],
): SubjectReading {
  return {
    label,
    luma: tone?.luma ?? 0,
    warmth: tone ? tone.r - tone.b : 0,
    deviation: tone?.deviation ?? 0,
    samples: tone?.samples ?? 0,
    touchesEdge,
  };
}

function stageOf(people: SubjectReading[]): StageReading {
  const lumas = people.map((person) => person.luma);
  const warms = people.map((person) => person.warmth);
  return {
    people,
    lumaSpread: Math.max(...lumas) - Math.min(...lumas),
    warmthSpread: Math.max(...warms) - Math.min(...warms),
  };
}

/**
 * Cắt quanh người trước khi đo.
 *
 * Ảnh mẫu chụp người đứng xa; đưa nguyên khung vào thì người chiếm 2 % diện
 * tích và bài đo nói về ảnh phong cảnh. Cắt quanh người mô phỏng đúng khung một
 * lần chụp webcam — cũng là điều kiện mà bản xem trước đang chạy.
 */
async function frameOf(source: GroupSource): Promise<HTMLCanvasElement> {
  return cropAroundSubject(source.image, source.width, source.height);
}

/**
 * Vẽ một ô lưới: bối cảnh, rồi mảnh cắt đặt vừa ô.
 *
 * Không đặt lên đường sàn và không chuẩn hoá theo chiều cao silhouette. Đó là
 * chủ ý: chuẩn hoá là việc của bộ ghép, và với nguồn bị cắt thân nó cho ra tỉ lệ
 * sai. Ở đây chỉ cần mắt so ánh sáng, nên giữ nguyên khung của từng người.
 */
function tile(
  scene: StudioScene,
  cutout: HTMLCanvasElement,
  box: { left: number; top: number; right: number; bottom: number },
  size: number,
): HTMLCanvasElement {
  const cell = canvasOf(size, size);
  const ctx = cell.getContext('2d');
  if (!ctx) throw new Error('không tạo được ô lưới');
  paintSceneBackdrop(ctx, scene, size, size);
  ctx.imageSmoothingQuality = 'high';

  const personWidth = Math.max(1, box.right - box.left);
  const personHeight = Math.max(1, box.bottom - box.top);
  const scale = (size * 0.84) / Math.max(personWidth, personHeight);
  const drawWidth = cutout.width * scale;
  const drawHeight = cutout.height * scale;
  const dx = size / 2 - ((box.left + box.right) / 2) * scale;
  const dy = size / 2 - ((box.top + box.bottom) / 2) * scale;
  ctx.drawImage(cutout, dx, dy, drawWidth, drawHeight);
  return cell;
}

async function blobOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('không đóng gói được khung hình'));
    }, 'image/png');
  });
}

/**
 * Ghép nhóm thật qua đúng hàm sản phẩm dùng.
 *
 * Gọi `composeStudioPhoto` chứ không tự vẽ lại: tự vẽ lại sẽ chỉ chứng minh bài
 * đo biết ghép ảnh, không chứng minh được gì về ảnh người dùng nhận.
 */
async function composite(
  frames: readonly HTMLCanvasElement[],
  sceneId: string,
  harmonize: number,
): Promise<HTMLCanvasElement> {
  const ids = frames.map((_, index) => `p${index}`);
  const slots = await Promise.all(
    frames.map(
      async (canvas, index): Promise<GroupFrame> => ({
        peerId: `p${index}`,
        blob: await blobOf(canvas),
        width: canvas.width,
        height: canvas.height,
      }),
    ),
  );
  const seats = defaultSeats(ids);
  const people: StudioPerson[] = seats.map((seat, index) => ({
    ...seat,
    slot: slots[index] ?? null,
  }));

  const result = await composeStudioPhoto({
    layoutId: 'studio',
    sceneId,
    // Bộ lọc trung tính: bài đo này nói về ánh sáng, không nói về tông màu.
    filterId: 'original',
    // Không chữ: chân ảnh chỉ làm rối mắt nhìn.
    caption: '',
    date: 0,
    locale: 'vi',
    people,
    harmonize,
  });
  return result.canvas;
}

/**
 * Đo một nhóm trên một bối cảnh.
 *
 * `strengths` là hai mức cần so — mặc định 0 (tắt) và 0,7 (mặc định của phòng).
 */
export async function evaluateGroup(
  sources: readonly GroupSource[],
  sceneId: string,
  strengths: readonly [number, number] = [0, 0.7],
): Promise<GroupResult> {
  if (sources.length < 2) throw new Error('cần ít nhất hai người để nói về ghép nhóm');

  const scene: StudioScene = getStudioScene(sceneId);
  const frames = await Promise.all(sources.map((source) => frameOf(source)));

  // Cùng chiều cao đích với `composeStudioPhoto` dùng cho ảnh thật, để phép đo
  // nói về đúng độ phân giải của ảnh cuối chứ không phải ảnh thu nhỏ.
  const targetHeight = 1500 * 0.7 * 1.35;
  const cellSize = 520;

  const stages: StageReading[] = [];
  const rows: HTMLCanvasElement[][] = [];

  for (const strength of strengths) {
    const row: HTMLCanvasElement[] = [];
    const readings: SubjectReading[] = [];

    for (let index = 0; index < frames.length; index += 1) {
      const frame = frames[index];
      if (!frame) continue;
      const label = sources[index]?.label ?? `người ${index + 1}`;
      const cutout = await cutoutFrom(frame, frame.width, frame.height, targetHeight, {
        scene,
        harmonize: strength,
        quality: 'final',
      });
      if (!cutout) {
        readings.push(readingOf(label, null, null));
        continue;
      }
      readings.push(readingOf(label, toneOf(cutout.canvas), cutout.touchesEdge));
      row.push(tile(scene, cutout.canvas, cutout.box, cellSize));
      cutout.canvas.width = 0;
      cutout.canvas.height = 0;
    }

    stages.push(stageOf(readings));
    rows.push(row);
  }

  const [offStage, onStage] = stages;
  if (!offStage || !onStage) throw new Error('thiếu một trong hai mức hiệu chỉnh');

  const sheet = canvasOf(cellSize * frames.length, cellSize * rows.length);
  const sheetCtx = sheet.getContext('2d');
  if (!sheetCtx) throw new Error('không tạo được lưới so sánh');
  rows.forEach((row, rowIndex) => {
    row.forEach((cell, columnIndex) => {
      sheetCtx.drawImage(cell, columnIndex * cellSize, rowIndex * cellSize);
      cell.width = 0;
      cell.height = 0;
    });
  });

  // Ảnh nhóm thật ở mức đang bật — để thấy lỗi tỉ lệ khi nguồn bị cắt thân.
  const group = await composite(frames, sceneId, strengths[1]);
  const compositeWidth = 1000;
  const compositeHeight = Math.round((compositeWidth * group.height) / group.width);
  const shrunk = canvasOf(compositeWidth, compositeHeight);
  shrunk.getContext('2d')?.drawImage(group, 0, 0, compositeWidth, compositeHeight);
  group.width = 0;
  group.height = 0;

  return {
    targetLuma: sceneTargetLuma(scene),
    off: offStage,
    on: onStage,
    sheet: sheet.toDataURL('image/png'),
    composite: shrunk.toDataURL('image/png'),
    cellSize,
  };
}
