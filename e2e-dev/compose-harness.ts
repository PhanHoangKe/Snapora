/**
 * Dựng **ảnh nhóm thật** từ nhiều nguồn ảnh thật, bằng chính bộ ghép của sản phẩm.
 *
 * Bài đo này khác bài đo ánh sáng: nó không đo từng người riêng lẻ rồi so số, mà
 * chạy đúng đường đi của sản phẩm — cắt nền, đo khung, xếp, phối sáng, vẽ — và
 * trả về tấm ảnh cuối. Mắt người đọc được kết quả, và bài kiểm thử đọc được
 * những con số hình học đã tạo ra nó.
 *
 * Điều quan trọng: **không** chỉnh sửa gì cho đẹp. Nếu bố cục sai thì ảnh ra sai
 * và bài đo phải nói ra, không được chọn nguồn dễ.
 */

import { composeStudioPhoto, cutoutFrom, defaultSeats, getStudioScene } from '../src/core/together/studio';
import type { StudioPerson } from '../src/core/together/studio';
import { planArrangement } from '../src/core/together/arrange';
import type { ArrangableSubject } from '../src/core/together/arrange';
import type { GroupFrame } from '../src/core/together/composition';
import type { Locale } from '../src/i18n';

export interface SourceInput {
  label: string;
  dataUrl: string;
}

export interface PersonReading {
  label: string;
  framing: string;
  coverage: number;
  headHeight: number;
  headWidth: number;
  headTop: number;
  bottom: number;
  bodyHeight: number;
  visibleHeight: number;
  sourceHeadPx: number;
  headClipped: boolean;
  bottomClipped: boolean;
}

export interface ComposeReading {
  /** PNG của tấm ảnh nhóm, dạng data URL. */
  image: string;
  /** Bản thu nhỏ 1200 px — để mở nhanh bằng mắt, không phải bản để in. */
  preview: string;
  people: PersonReading[];
  plan: {
    coverage: number;
    framing: string;
    floor: boolean;
    headHeight: number;
    baseline: number;
    placements: { id: string; x: number; scale: number; sourceHeight: number; headTop: number }[];
    blockers: { id: string; reason: string }[];
  };
  /** Chiều cao đầu **trên ảnh cuối** của từng người, px — phải xấp xỉ nhau. */
  drawnHeads: number[];
}

/** Thu nhỏ để mở bằng mắt — 2400×1500 vượt giới hạn của trình xem ảnh. */
function downscale(source: HTMLCanvasElement, maxWidth: number): string {
  const scale = Math.min(1, maxWidth / source.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(source.width * scale);
  canvas.height = Math.round(source.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return image;
}

async function toBlob(image: HTMLImageElement): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-2d');
  ctx.drawImage(image, 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no-blob'))), 'image/jpeg', 0.94);
  });
}

/**
 * Ghép một ảnh nhóm từ danh sách nguồn và trả về cả ảnh lẫn số đo hình học.
 *
 * Đo khung hai lần (một lần ở đây, một lần bên trong `composeStudioPhoto`) là
 * cố ý: bài đo cần đọc được con số mà bộ ghép đã dùng, và cách duy nhất để chắc
 * chắn đó là **cùng một hàm** chạy trên cùng một ảnh.
 */
export async function composeFromSources(
  sources: SourceInput[],
  sceneId: string,
  harmonize: number,
  layoutId = 'studio',
): Promise<ComposeReading> {
  const images = await Promise.all(sources.map((source) => loadImage(source.dataUrl)));
  const scene = getStudioScene(sceneId);

  const people: PersonReading[] = [];
  const subjects: ArrangableSubject[] = [];

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index] as HTMLImageElement;
    const source = sources[index] as SourceInput;
    const cutout = await cutoutFrom(image, image.naturalWidth, image.naturalHeight, 1400, {
      scene,
      harmonize,
      quality: 'final',
    });
    if (!cutout) throw new Error(`cutout-failed:${source.label}`);
    const framing = cutout.framing;
    people.push({
      label: source.label,
      framing: framing.framing,
      coverage: Number(framing.coverage.toFixed(4)),
      headHeight: Math.round(framing.headHeight),
      headWidth: Math.round(framing.headWidth),
      headTop: framing.headTop,
      bottom: framing.bottom,
      bodyHeight: Math.round(framing.bodyHeight),
      visibleHeight: Math.round(framing.visibleHeight),
      sourceHeadPx: Math.round(cutout.sourceHeadPx),
      headClipped: framing.headClipped,
      bottomClipped: framing.bottomClipped,
    });
    subjects.push({
      id: source.label,
      framing,
      sourceHeadPx: cutout.sourceHeadPx,
      x: null,
      scale: 1,
    });
    cutout.canvas.width = 0;
    cutout.canvas.height = 0;
  }

  const plan = planArrangement(subjects, 2400, 1500);

  const blobs = await Promise.all(images.map((image) => toBlob(image)));
  const seats = defaultSeats(sources.map((source) => source.label));
  const studioPeople: StudioPerson[] = seats.map((seat, index) => {
    const blob = blobs[index] as Blob;
    const image = images[index] as HTMLImageElement;
    const frame: GroupFrame = {
      peerId: seat.id,
      blob,
      width: image.naturalWidth,
      height: image.naturalHeight,
    };
    return { ...seat, slot: frame };
  });

  const result = await composeStudioPhoto({
    layoutId,
    sceneId,
    filterId: 'none',
    caption: 'Snapora Together',
    date: Date.now(),
    locale: 'vi' as Locale,
    people: studioPeople,
    harmonize,
  });

  const image = result.canvas.toDataURL('image/png');
  const preview = downscale(result.canvas, 1200);
  result.canvas.width = 0;
  result.canvas.height = 0;

  // Chiều cao đầu trên ảnh cuối: hệ số phóng × chiều cao đầu của mảnh cắt.
  const drawnHeads = plan.placements.map((placement) => {
    const subject = subjects.find((entry) => entry.id === placement.id);
    return subject ? Number((placement.scale * subject.framing.headHeight).toFixed(1)) : 0;
  });

  return {
    image,
    preview,
    people,
    plan: {
      coverage: Number(plan.coverage.toFixed(4)),
      framing: plan.framing,
      floor: plan.floor,
      headHeight: Math.round(plan.headHeight),
      baseline: Math.round(plan.baseline),
      placements: plan.placements.map((placement) => ({
        id: placement.id,
        x: Math.round(placement.x),
        scale: Number(placement.scale.toFixed(4)),
        sourceHeight: placement.sourceHeight,
        headTop: Math.round(placement.headTop),
      })),
      blockers: plan.blockers,
    },
    drawnHeads,
  };
}

/**
 * Cắt một khung hình từ video tại thời điểm `at` giây — để có nguồn "cận mặt
 * trong nhà" thật, không phải ảnh dựng.
 */
export async function frameFromVideo(dataUrl: string, at: number): Promise<string> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(new Error('video-load-failed'));
  });
  await new Promise<void>((resolve) => {
    video.onseeked = () => resolve();
    video.currentTime = at;
  });
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-2d');
  ctx.drawImage(video, 0, 0);
  return canvas.toDataURL('image/png');
}
