/**
 * Ghép nhóm theo kiểu "studio ảo".
 *
 * Khác với chế độ khung (mỗi người một tấm chữ nhật đặt cạnh nhau), chế độ này
 * **cắt người ra khỏi căn phòng của họ** rồi đặt tất cả vào một bối cảnh chung:
 *
 * 1. Mỗi khung được tách nền bằng mô hình chạy tại máy (xem `segmentation.ts`).
 * 2. Mặt nạ được làm mềm mép rồi dùng làm alpha, nên không còn đường viền chữ
 *    nhật — người như đang đứng thật trong khung cảnh.
 * 3. Chiều cao mỗi người được chuẩn hoá theo **chiều cao silhouette** chứ không
 *    theo chiều cao khung hình, nên người ngồi xa camera không bị nhỏ hơn.
 * 4. Chân mỗi người đặt trên cùng một đường sàn, có bóng đổ mềm.
 * 5. Ánh sáng được cân bằng giữa các khung, rồi áp **một** bộ phim lên toàn ảnh.
 *
 * Nếu không tách được nền (máy yếu, mô hình chưa tải xong), người đó được ghép
 * bằng khung mềm mép — ảnh vẫn ra, chỉ kém tự nhiên hơn. Không bao giờ để trắng.
 */

import { applyFilterToImageData, createCanvas, get2d } from '../color/apply';
import { compileFilterById } from '../color/pipeline';
import { clamp } from '../math';
import { resolveFontString } from '../render/text';
import { formatDate } from '../../i18n';
import type { Locale } from '../../i18n';
import { decodeImage } from './composition';
import type { GroupSlot } from './composition';
import { alphaBounds, buildGuide, decontaminateEdges, refineAlphaEdges } from './matting';
import { measureFraming } from './framing';
import type { Framing } from './framing';
import { planArrangement } from './arrange';
import type { ArrangableSubject, Arrangement } from './arrange';
import {
  applyHarmonization,
  contactShadowColour,
  DEFAULT_HARMONIZE_STRENGTH,
  measureSubject,
  planHarmonization,
} from './harmonize';
import type { SceneLight } from './harmonize';
import { refineMask } from './mask';
import type { GroupLayout } from './layout';
import { getGroupLayout } from './layout';
import { segmentPerson } from './segmentation';
import type { SeatAdjust } from '../../../shared/protocol.ts';
import type { MissingPerson } from './recovery';

// Phục vụ bài kiểm chứng chất lượng: gọi cùng một phiên bản mô hình mà `cutoutFrom`
// đang dùng, không phải một bản import riêng trong bài kiểm thử.
export { segmentPerson, segmentationReady } from './segmentation';

/** Bối cảnh studio dùng chung. Toạ độ theo tỉ lệ khung. */
export interface StudioScene {
  id: string;
  /** Màu tường chính. */
  wall: string;
  /** Màu quầng sáng phía sau đầu. */
  glow: string;
  glowCenter: [number, number];
  glowRadius: number;
  /** Màu sàn; `null` là nền liền không có đường chân. */
  floor: string | null;
  /** Đường chân sàn, tỉ lệ chiều cao. */
  floorY: number;
  /** Độ tối bốn góc, 0..1. */
  vignette: number;
}

export const STUDIO_SCENES: readonly StudioScene[] = [
  {
    id: 'seamless',
    wall: '#2a2622',
    glow: '#5d4f3f',
    glowCenter: [0.5, 0.3],
    glowRadius: 0.72,
    floor: '#191614',
    floorY: 0.88,
    vignette: 0.5,
  },
  {
    id: 'window',
    wall: '#33302a',
    glow: '#8a7a5c',
    glowCenter: [0.32, 0.26],
    glowRadius: 0.6,
    floor: '#1d1a16',
    floorY: 0.86,
    vignette: 0.42,
  },
  {
    id: 'midnight',
    wall: '#1b1e26',
    glow: '#3d4a63',
    glowCenter: [0.5, 0.24],
    glowRadius: 0.66,
    floor: '#12141a',
    floorY: 0.9,
    vignette: 0.58,
  },
  {
    id: 'paper',
    wall: '#d8d2c4',
    glow: '#f2ede2',
    glowCenter: [0.5, 0.22],
    glowRadius: 0.7,
    floor: '#b9b2a2',
    floorY: 0.87,
    vignette: 0.24,
  },
];

export const DEFAULT_STUDIO_SCENE = 'seamless';

/**
 * Độ phân giải mảnh cắt cho ảnh cuối.
 *
 * Phải đo khung hình trên một mảnh đủ lớn: chiều cao đầu là số đo trung tâm
 * của bố cục, nên nó không được làm tròn xuống theo một bản thu nhỏ. 1400 px
 * đủ nét cho khung 2400×1500 mà vẫn rẻ hơn nhiều so với xử lý ở 4K.
 */
const CUTOUT_HEIGHT = 1400;

export function getStudioScene(id: string): StudioScene {
  return STUDIO_SCENES.find((scene) => scene.id === id) ?? (STUDIO_SCENES[0] as StudioScene);
}

export function isKnownStudioScene(id: string): boolean {
  return STUDIO_SCENES.some((scene) => scene.id === id);
}

/** Một người đã được cắt nền, sẵn sàng đặt vào khung cảnh. */
export interface Cutout {
  canvas: HTMLCanvasElement;
  /** Đường bao thật của người trong canvas (đã tính cả mép mờ). */
  box: { left: number; top: number; right: number; bottom: number };
  /**
   * Khung hình này ghi được bao nhiêu cơ thể — đầu ở đâu, cổ ở đâu, thân dài
   * bao nhiêu so với một người trưởng thành.
   *
   * Đây là thứ thay cho phép chuẩn hoá theo chiều cao silhouette: người chụp
   * cận mặt có silhouette thấp hơn người toàn thân, nhưng **đầu** của họ thì
   * không nhỏ hơn. Chuẩn hoá theo đầu là chuẩn hoá theo thứ mắt dùng để đọc
   * "hai người này đứng cùng một chỗ".
   */
  framing: Framing;
  /** Chiều cao đầu có thật trong ảnh nguồn, px — dùng để biết có bị phóng quá. */
  sourceHeadPx: number;
  /**
   * Silhouette có chạm mép khung nguồn không.
   *
   * Chạm mép dưới nghĩa là chân (hoặc thân dưới) nằm **ngoài** khung camera.
   * Không có cách nào dựng lại phần cơ thể không được ghi — nên việc đúng là
   * chọn khung chung chặt hơn, hoặc báo cho người dùng biết để họ lùi lại.
   */
  touchesEdge: { top: boolean; bottom: boolean; left: boolean; right: boolean };
}

/** Silhouette có chạm mép khung không, cho phép sai số một điểm ảnh. */
export function edgeContact(
  box: { left: number; top: number; right: number; bottom: number },
  width: number,
  height: number,
  tolerance = 1,
): Cutout['touchesEdge'] {
  return {
    top: box.top <= tolerance,
    bottom: box.bottom >= height - tolerance,
    left: box.left <= tolerance,
    right: box.right >= width - tolerance,
  };
}

// --------------------------------------------------------------- mặt nạ

export interface CutoutOptions {
  /** Bối cảnh chung — dùng để tính hiệu chỉnh ánh sáng. */
  scene?: SceneLight;
  /** Độ mạnh hiệu chỉnh 0..1. `0` là giữ nguyên màu gốc của máy. */
  harmonize?: number;
  /** `preview` giảm bán kính lọc để vẽ lại nhanh; `final` dùng cho ảnh thật. */
  quality?: 'preview' | 'final';
}

/** Dựng canvas mặt nạ từ alpha đã tinh chỉnh — chỉ dùng kênh alpha. */
function alphaSurface(alpha: Float32Array, width: number, height: number): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  const image = ctx.createImageData(width, height);
  for (let index = 0; index < alpha.length; index += 1) {
    const offset = index * 4;
    // Alpha phải nằm ở **kênh alpha**. Viết vào RGB rồi để alpha=255 thì
    // `drawImage` vẽ một tấm trắng đục lên toàn khung — đường bao người vẫn
    // đúng nhưng nền không bao giờ bị cắt.
    image.data[offset] = 255;
    image.data[offset + 1] = 255;
    image.data[offset + 2] = 255;
    image.data[offset + 3] = Math.round(clamp(alpha[index] as number, 0, 1) * 255);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Cắt một người ra khỏi nguồn ảnh (khung chụp, hoặc khung hình đang chạy).
 *
 * Mô hình chỉ cần ảnh 256 px nên bước nhận dạng chạy trên bản thu nhỏ; nhưng
 * mặt nạ **không** được phóng thẳng lên ảnh lớn. Nó được nâng lên độ phân giải
 * đích bằng lọc dẫn theo chính ảnh người (xem `matting.ts`), rồi màu hỗn hợp ở
 * dải biên được thay bằng màu thật của chủ thể. Nhờ vậy mép tóc bám theo sợi
 * tóc trong ảnh thay vì theo lưới 256 px, và không còn quầng màu phòng cũ.
 *
 * Cùng một hàm phục vụ cả khung ngắm lẫn ảnh cuối — hai bên không thể cắt khác
 * nhau. Khác biệt duy nhất là `quality`: khung ngắm dùng bán kính lọc nhỏ hơn
 * để vẽ lại vài lần mỗi giây.
 */
export async function cutoutFrom(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetHeight: number,
  options: CutoutOptions = {},
): Promise<Cutout | null> {
  if (sourceWidth < 2 || sourceHeight < 2) return null;
  const ratio = sourceWidth / sourceHeight;
  const width = Math.max(16, Math.round(targetHeight * ratio));
  const height = Math.max(16, Math.round(targetHeight));
  const quality = options.quality ?? 'final';
  const scene = options.scene ?? getStudioScene(DEFAULT_STUDIO_SCENE);
  const strength = options.harmonize ?? DEFAULT_HARMONIZE_STRENGTH;

  // Bản dựng đầy đủ, giữ nguyên màu gốc cho tới bước hiệu chỉnh cuối.
  const canvas = createCanvas(width, height);
  const ctx = get2d(canvas);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  // Bản thu nhỏ để chạy mô hình — 256 px là đủ và nhanh hơn nhiều.
  const probeW = Math.min(256, width);
  const probeH = Math.max(1, Math.round((probeW * height) / width));
  const probe = createCanvas(probeW, probeH);
  get2d(probe).drawImage(canvas, 0, 0, probeW, probeH);

  const mask = await segmentPerson(probe);
  probe.width = 0;
  probe.height = 0;

  // Không tách được: trả `null` để bên gọi dùng khung mềm mép, không bao giờ
  // để người đó biến mất khỏi tấm ảnh.
  const refined = mask ? refineMask(mask.data, mask.width, mask.height) : null;
  if (!mask || !refined) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  let pixels: ImageData;
  try {
    pixels = ctx.getImageData(0, 0, width, height);
  } catch {
    // Canvas bị "nhiễm" (ảnh khác nguồn không có CORS): không đọc được điểm
    // ảnh thì không thể tinh chỉnh mặt nạ. Thà rơi về khung mềm mép còn hơn
    // ném lỗi giữa lượt chụp.
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  const guide = buildGuide(pixels.data, width, height);
  // Bán kính lọc theo đúng tỉ lệ phóng: mặt nạ 256 px phóng lên ảnh 1400 px thì
  // một pixel mặt nạ bằng 5,5 pixel ảnh, nên cửa sổ lọc phải cỡ đó mới "nhìn"
  // thấy cùng một đoạn biên.
  const upscale = width / Math.max(1, mask.width);
  const radius =
    quality === 'preview'
      ? clamp(Math.round(upscale * 1.2), 2, 6)
      : clamp(Math.round(upscale * 1.6), 3, 10);

  const alpha = refineAlphaEdges(
    { data: refined.data, width: mask.width, height: mask.height },
    guide,
    width,
    height,
    { radius, epsilon: 4e-3 },
  );

  const box = alphaBounds(alpha, width, height);
  if (!box) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  decontaminateEdges(pixels.data, alpha, width, height, quality === 'preview' ? 3 : 6);

  const tone = measureSubject(pixels.data, alpha, width, height);
  applyHarmonization(pixels.data, alpha, width, height, planHarmonization(tone, scene, strength));
  ctx.putImageData(pixels, 0, 0);

  const alphaLayer = alphaSurface(alpha, width, height);
  const cut = createCanvas(width, height);
  const cutCtx = get2d(cut);
  cutCtx.drawImage(canvas, 0, 0);
  cutCtx.globalCompositeOperation = 'destination-in';
  cutCtx.drawImage(alphaLayer, 0, 0);
  cutCtx.globalCompositeOperation = 'source-over';

  canvas.width = 0;
  canvas.height = 0;
  alphaLayer.width = 0;
  alphaLayer.height = 0;

  const framing = measureFraming(alpha, width, height);
  if (!framing) {
    cut.width = 0;
    cut.height = 0;
    return null;
  }

  return {
    canvas: cut,
    box,
    framing,
    // Mảnh cắt được phóng từ nguồn lên `height`, nên số điểm ảnh đầu **có
    // thật** là chiều cao đo được chia cho hệ số phóng đó.
    sourceHeadPx: framing.headHeight * (sourceHeight / height),
    touchesEdge: edgeContact(box, width, height),
  };
}

// --------------------------------------------------------------- khung cảnh

export function paintSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: StudioScene,
  width: number,
  height: number,
  /** `false` để bỏ đường sàn — khung cận mặt không có sàn để đứng. */
  floor = scene.floor !== null,
): void {
  ctx.fillStyle = scene.wall;
  ctx.fillRect(0, 0, width, height);

  const gx = scene.glowCenter[0] * width;
  const gy = scene.glowCenter[1] * height;
  const radius = scene.glowRadius * Math.max(width, height);
  const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius);
  glow.addColorStop(0, scene.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  if (floor && scene.floor) {
    const floorY = scene.floorY * height;
    const floor = ctx.createLinearGradient(0, floorY - height * 0.04, 0, height);
    floor.addColorStop(0, 'rgba(0,0,0,0)');
    floor.addColorStop(0.25, scene.floor);
    floor.addColorStop(1, scene.floor);
    ctx.fillStyle = floor;
    ctx.fillRect(0, floorY - height * 0.04, width, height - floorY + height * 0.04);
  }

  // Không có sàn thì đáy khung tối dần: đó là chỗ mép cắt của những người bị
  // cắt ngang thân tan vào. Một phông liền phẳng sẽ làm mép cắt nổi lên.
  if (!floor) {
    const depth = ctx.createLinearGradient(0, height * 0.74, 0, height);
    depth.addColorStop(0, 'rgba(0,0,0,0)');
    depth.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = depth;
    ctx.fillRect(0, height * 0.74, width, height * 0.26);
  }

  if (scene.vignette > 0) {
    const vignette = ctx.createRadialGradient(
      width / 2,
      height * 0.46,
      Math.min(width, height) * 0.34,
      width / 2,
      height * 0.46,
      Math.max(width, height) * 0.82,
    );
    vignette.addColorStop(0, 'rgba(10,9,8,0)');
    vignette.addColorStop(1, `rgba(10,9,8,${scene.vignette})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
}

/**
 * Vị trí ngang mặc định của từng người: dàn đều.
 *
 * Chỉ là **giá trị khởi điểm cho thanh trượt**. Bố cục thật do `arrange.ts`
 * tính từ khung hình của từng người; chỗ đứng chỉ được dùng khi người dùng đã
 * tự kéo ai đó sang vị trí khác.
 */
export function seatPositions(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0.5];
  const span = count >= 5 ? 0.72 : count === 4 ? 0.62 : count === 3 ? 0.5 : 0.42;
  const start = 0.5 - span / 2;
  const step = span / (count - 1);
  return Array.from({ length: count }, (_, index) => start + index * step);
}

/**
 * Thứ tự vẽ khi người đứng chồng lấn.
 *
 * Người nhỏ hơn (đứng xa ống kính hơn theo `depthScale`) được vẽ trước, người
 * lớn hơn vẽ sau. Hai bảng xem trước và ảnh cuối đều gọi hàm này nên thứ tự
 * che nhau không thể khác nhau giữa khung ngắm và ảnh thật.
 */
export function paintOrderForSeats<T extends { x: number; scale: number }>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const byScale = a.item.scale - b.item.scale;
      if (Math.abs(byScale) > 0.001) return byScale;
      const byX = a.item.x - b.item.x;
      if (Math.abs(byX) > 0.0001) return byX;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

/** Một chỗ đứng đã chốt: ai, ở đâu, cao bao nhiêu. */
export interface StudioSeat {
  id: string;
  /** Vị trí ngang, 0..1 theo chiều rộng ảnh. */
  x: number;
  /** Hệ số nhân cỡ do người dùng chọn — 1 là để bộ xếp tự quyết định. */
  scale: number;
  /** Chưa ai kéo chỗ này: bộ xếp được phép tự đặt vị trí ngang. */
  auto: boolean;
}

/** Một người đã có chỗ, kèm khung hình (hoặc `null` nếu khung không tới). */
export interface StudioPerson extends StudioSeat {
  slot: GroupSlot;
}

/** Chỗ đứng mặc định theo thứ tự đã chốt. */
export function defaultSeats(ids: readonly string[]): StudioSeat[] {
  const positions = seatPositions(ids.length);
  return ids.map((id, index) => ({
    id,
    x: positions[index] ?? 0.5,
    scale: 1,
    auto: true,
  }));
}

/**
 * Áp các điều chỉnh tay lên vị trí mặc định.
 *
 * Đây là **nguồn duy nhất** cho chỗ đứng: bản xem trước và tấm ảnh cuối đều gọi
 * hàm này với cùng danh sách id và cùng bảng điều chỉnh. Nếu mỗi bên tự tính
 * vị trí riêng thì sớm muộn chúng cũng lệch nhau — và người dùng sẽ thấy một
 * bố cục trong khung ngắm rồi nhận một bố cục khác.
 */
export function resolveSeats(
  ids: readonly string[],
  overrides: ReadonlyMap<string, SeatAdjust>,
): StudioSeat[] {
  return defaultSeats(ids).map((seat) => {
    const adjust = overrides.get(seat.id);
    if (!adjust) return seat;
    return { id: seat.id, x: adjust.x, scale: adjust.scale, auto: false };
  });
}

/**
 * Ghép ảnh nhóm kiểu studio.
 *
 * Trả về canvas ở độ phân giải thiết kế, cùng kích thước với chế độ khung để
 * hai chế độ dùng chung khung ảnh ẩn khi lưu vào Kỷ niệm.
 *
 * Bố cục **không** được tính ở đây: nó do `arrange.ts` quyết định từ khung hình
 * thật của từng người, và bản xem trước gọi đúng hàm đó. Nếu mỗi bên tự tính
 * thì người dùng sẽ thấy một bố cục trong khung ngắm rồi nhận một bố cục khác.
 */
export async function composeStudioPhoto(options: {
  layoutId: string;
  sceneId: string;
  filterId: string;
  caption: string;
  date: number;
  locale: Locale;
  /** Một hàng duy nhất: ảnh studio là một khoảnh khắc, không phải dải nhiều nhịp. */
  people: StudioPerson[];
  /** Chỗ không có khung: hiện dáng người và tên, không bịa khuôn mặt. */
  missing?: readonly MissingPerson[];
  /** Độ mạnh hiệu chỉnh ánh sáng/màu, 0..1. Bỏ trống là dùng mức mặc định. */
  harmonize?: number;
}): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const layout: GroupLayout = getGroupLayout(options.layoutId);
  const scene = getStudioScene(options.sceneId);
  const width = layout.width;
  const height = layout.height;

  const decoded = await Promise.all(
    options.people.map((person) => (person.slot ? decodeImage(person.slot.blob) : Promise.resolve(null))),
  );

  try {
    const cutouts = await Promise.all(
      decoded.map((image) =>
        image
          ? cutoutFrom(image.source, image.width, image.height, CUTOUT_HEIGHT, {
              scene,
              harmonize: options.harmonize,
              quality: 'final',
            })
          : Promise.resolve(null),
      ),
    );

    const entries: { person: StudioPerson; cutout: Cutout }[] = [];
    const subjects: ArrangableSubject[] = [];
    for (let index = 0; index < options.people.length; index += 1) {
      const person = options.people[index];
      const cutout = cutouts[index];
      if (!person || !cutout) continue;
      entries.push({ person, cutout });
      subjects.push({
        id: person.id,
        framing: cutout.framing,
        sourceHeadPx: cutout.sourceHeadPx,
        // Người chưa bị kéo thì để bộ xếp tự đặt; người đã kéo thì giữ nguyên.
        x: person.auto ? null : person.x,
        scale: person.scale,
      });
    }

    const plan = planArrangement(subjects, width, height);
    const byId = new Map(plan.placements.map((placement) => [placement.id, placement]));

    // Khung vẽ cao đúng phần có nội dung, và hệ toạ độ được dịch lên: mọi phép
    // vẽ bên dưới vẫn dùng toạ độ của khung gốc, nên không phải sửa chỗ nào.
    const outputHeight = Math.max(1, height - plan.cropTop);
    const canvas = createCanvas(width, outputHeight);
    const ctx = get2d(canvas);
    if (plan.cropTop > 0) ctx.translate(0, -plan.cropTop);
    paintSceneBackdrop(ctx, scene, width, height, plan.floor);

    const placed = entries.map(({ person, cutout }) => {
      const placement = byId.get(person.id) as Arrangement;
      const drawnHeight = (placement.sourceHeight - cutout.framing.headTop) * placement.scale;
      return {
        cutout,
        x: placement.x,
        scale: placement.scale,
        sourceHeight: placement.sourceHeight,
        headTop: placement.headTop,
        bottom: placement.headTop + drawnHeight,
      };
    });

    const ordered = paintOrderForSeats(placed);

    // Bóng đổ trước, để không đè lên người phía trước.
    if (plan.floor) {
      for (const person of ordered) {
        drawCutoutShadow(ctx, person.cutout, person.x, person.scale, person.bottom, height, scene);
      }
    }

    for (const person of ordered) {
      drawCutoutAt(ctx, person, height);
    }

    // Người không tách được nền: vẽ khung mềm mép. Không ai bị mất khỏi ảnh chỉ
    // vì máy họ không chạy được mô hình.
    const fallbackHeight = Math.max(48, plan.baseline - height * 0.085);
    for (let index = 0; index < options.people.length; index += 1) {
      const person = options.people[index];
      const image = decoded[index];
      if (!person || !image || cutouts[index]) continue;
      drawSoftPanel(
        ctx,
        image.source,
        image.width,
        image.height,
        person.x * width,
        plan.baseline,
        fallbackHeight * 0.78,
        fallbackHeight,
        scene,
      );
    }

    for (const person of options.missing ?? []) {
      const seat = options.people[person.index];
      if (!seat || seat.id !== person.id || decoded[person.index]) continue;
      const placement = byId.get(seat.id);
      drawMissingStudioPerson(
        ctx,
        placement ? placement.x : seat.x * width,
        plan.baseline,
        fallbackHeight,
        scene,
        person.label,
      );
    }

    for (const cutout of cutouts) {
      if (!cutout) continue;
      cutout.canvas.width = 0;
      cutout.canvas.height = 0;
    }

    paintStudioCaption(ctx, width, height, options);

    const filter = compileFilterById(options.filterId);
    const image = ctx.getImageData(0, 0, width, outputHeight);
    applyFilterToImageData(image, filter, { seed: 5 });
    ctx.putImageData(image, 0, 0);

    return { canvas, width, height: outputHeight };
  } finally {
    for (const image of decoded) image?.release();
    // Khung nháp của ảnh cuối rất lớn; giữ lại sau khi ghép xong chỉ tốn bộ nhớ.
    releaseSoftPanelScratch();
  }
}

/**
 * Hai canvas nháp dùng lại cho mọi khung mềm mép.
 *
 * Bản xem trước vẽ lại liên tục; cấp phát hai canvas mỗi người mỗi khung hình
 * sẽ tạo ra hàng chục đối tượng mỗi giây và làm bộ dọn rác chạy liên tục. Vì
 * phép vẽ là tuần tự nên dùng lại an toàn — và `releaseSoftPanelScratch()` dọn
 * chúng khi rời khỏi màn hình.
 */
let softScratch: { surface: HTMLCanvasElement; mask: HTMLCanvasElement; width: number; height: number } | null =
  null;

function fitSoftScratch(width: number, height: number): { surface: HTMLCanvasElement; mask: HTMLCanvasElement } {
  if (softScratch && softScratch.width === width && softScratch.height === height) return softScratch;
  releaseSoftPanelScratch();
  const surface = createCanvas(width, height);
  const mask = createCanvas(width, height);
  softScratch = { surface, mask, width, height };
  return softScratch;
}

/** Giải phóng canvas nháp (gọi khi rời màn hình studio). */
export function releaseSoftPanelScratch(): void {
  if (softScratch) {
    softScratch.surface.width = 0;
    softScratch.surface.height = 0;
    softScratch.mask.width = 0;
    softScratch.mask.height = 0;
    softScratch = null;
  }
  if (shadowScratch) {
    shadowScratch.canvas.width = 0;
    shadowScratch.canvas.height = 0;
    shadowScratch = null;
  }
}

let shadowScratch: { canvas: HTMLCanvasElement; width: number; height: number } | null = null;

/**
 * Đệm cho mép cắt dưới.
 *
 * Cùng lý do với các đệm khác: khung ngắm vẽ lại 30 lần mỗi giây, cấp phát một
 * canvas mỗi người mỗi khung hình sẽ làm bộ dọn rác chạy liên tục.
 */
let fadeScratch: HTMLCanvasElement | null = null;
let fadeScratchKey = '';

/**
 * Làm mờ dần mép cắt dưới của một mảnh cắt.
 *
 * Vì sao cần: nhóm bị cắt về khung chặt nhất, nên người toàn thân bị cắt ngang
 * ngực. Đặt một đường cắt ngang cứng giữa ảnh là thứ mắt nhận ra ngay — nó đọc
 * thành "tấm ảnh bị xén", không phải "người đứng trong bóng tối". Cho mép đó
 * tan dần vào nền thì cùng một dữ liệu, nhưng đọc ra như ánh sáng hết chứ
 * không phải như hình bị cắt. Không thêm một điểm ảnh nào không có trong ảnh
 * gốc — chỉ giảm alpha.
 */
function fadeCutBottom(
  surface: HTMLCanvasElement,
  sourceHeight: number,
  fadeRows: number,
): HTMLCanvasElement {
  const height = Math.max(2, Math.round(sourceHeight));
  const key = `${surface.width}x${height}`;
  if (!fadeScratch || fadeScratchKey !== key) {
    if (fadeScratch) {
      fadeScratch.width = 0;
      fadeScratch.height = 0;
    }
    fadeScratch = createCanvas(surface.width, height);
    fadeScratchKey = key;
  }
  const canvas = fadeScratch;
  const ctx = get2d(canvas);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(surface, 0, 0, surface.width, height, 0, 0, canvas.width, canvas.height);

  const start = Math.max(0, height - Math.max(2, fadeRows));
  const gradient = ctx.createLinearGradient(0, start, 0, height);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  gradient.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = gradient;
  ctx.fillRect(0, start, canvas.width, height - start);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

/** Một mảnh cắt đã có chỗ đứng, sẵn sàng vẽ. */
export interface PlacedCutout {
  cutout: Cutout;
  /** Tâm ngang, px. */
  x: number;
  /** Hệ số phóng. */
  scale: number;
  /** Số hàng của mảnh cắt được vẽ (đã cắt theo khung chung của nhóm). */
  sourceHeight: number;
  /** Đỉnh đầu đặt ở hàng này, px. */
  headTop: number;
  /** Đáy vùng nhìn thấy, px. */
  bottom: number;
}

/**
 * Vẽ một người đã có chỗ.
 *
 * Căn theo **đỉnh đầu** chứ không theo đường sàn: người cận mặt không có chân
 * trong khung, nên neo theo chân là neo vào một điểm không tồn tại. Cùng một
 * phép vẽ dùng cho khung ngắm và ảnh cuối.
 */
export function drawCutoutAt(ctx: CanvasRenderingContext2D, placed: PlacedCutout, stageHeight: number): void {
  const { cutout, scale } = placed;
  const surface = cutout.canvas;
  const { box } = cutout;
  if (surface.width < 4 || placed.sourceHeight < 4) return;

  const dx = placed.x - ((box.left + box.right) / 2) * scale;
  const dy = placed.headTop - cutout.framing.headTop * scale;

  // Mép cắt chỉ lộ ra khi nó nằm **trong** khung. Nếu thân đã chạy ra ngoài
  // đáy ảnh thì mép cắt không nhìn thấy, không cần làm mờ.
  //
  // `stageHeight` được truyền vào thay vì đọc `ctx.canvas.height`: khung ngắm vẽ
  // trong hệ toạ độ của ảnh cuối (có thể đã cắt mép trên và thu nhỏ), nên chiều
  // cao canvas không còn là chiều cao khung logic.
  const overhang = stageHeight - placed.bottom;
  const source = overhang > 1
    ? fadeCutBottom(surface, placed.sourceHeight, (overhang / Math.max(scale, 0.001)) * 1.4)
    : surface;

  ctx.drawImage(
    source,
    0,
    0,
    source.width,
    placed.sourceHeight,
    dx,
    dy,
    surface.width * scale,
    placed.sourceHeight * scale,
  );
}

/**
 * Bóng đổ theo đúng dáng người, không phải một hình elip chung chung.
 *
 * Lấy chính alpha của mảnh đã cắt, tô màu tối rồi ép xuống sàn. Nhờ vậy tóc và
 * tay cũng tạo bóng, và bóng không lệch khỏi người khi người dùng kéo chỗ đứng.
 * Dùng chung cho khung ngắm và ảnh cuối.
 */
export function drawCutoutShadow(
  ctx: CanvasRenderingContext2D,
  cutout: Cutout,
  centerX: number,
  scale: number,
  /** Hàng mà chân người chạm sàn, px — tính từ chỗ đã đặt, không đoán lại. */
  bottom: number,
  stageHeight: number,
  scene?: SceneLight,
): void {
  const source = cutout.canvas;
  if (source.width < 8 || source.height < 8) return;
  if (!shadowScratch || shadowScratch.width !== source.width || shadowScratch.height !== source.height) {
    if (shadowScratch) {
      shadowScratch.canvas.width = 0;
      shadowScratch.canvas.height = 0;
    }
    shadowScratch = { canvas: createCanvas(source.width, source.height), width: source.width, height: source.height };
  }

  const shadow = shadowScratch.canvas;
  const sctx = get2d(shadow);
  sctx.globalCompositeOperation = 'source-over';
  sctx.clearRect(0, 0, shadow.width, shadow.height);
  // Màu bóng lấy từ sàn của bối cảnh: bóng xám cố định sẽ lơ lửng trên sàn kem.
  sctx.fillStyle = scene ? contactShadowColour(scene) : 'rgba(8,7,6,0.46)';
  sctx.fillRect(0, 0, shadow.width, shadow.height);
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(source, 0, 0);
  sctx.globalCompositeOperation = 'source-over';

  const drawWidth = shadow.width * scale;
  const drawHeight = shadow.height * scale;
  const left = centerX - ((cutout.box.left + cutout.box.right) / 2) * scale;
  const top = bottom - cutout.box.bottom * scale;

  ctx.save();
  ctx.filter = `blur(${Math.max(2, drawWidth * 0.016).toFixed(1)}px)`;
  ctx.globalAlpha = 0.72;
  ctx.translate(0, bottom + stageHeight * 0.006);
  ctx.scale(1, 0.22);
  ctx.translate(0, -(bottom + stageHeight * 0.006));
  ctx.drawImage(shadow, left, top, drawWidth, drawHeight);
  ctx.restore();
}

/**
 * Vẽ một người dạng khung mềm mép khi không tách được nền.
 *
 * Không phải giải pháp đẹp, nhưng đúng nguyên tắc: thà một khung lộ liễu còn hơn
 * một người biến mất khỏi tấm ảnh kỷ niệm.
 *
 * Nhận nguồn vẽ bất kỳ (`CanvasImageSource`) nên bản xem trước dùng lại được
 * với khung hình đang chạy — cùng một cách dựng, không có bản thứ hai để lệch.
 */
export function drawSoftPanel(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  centerX: number,
  baseline: number,
  width: number,
  height: number,
  scene: StudioScene,
): void {
  const w = Math.max(8, Math.round(width));
  const h = Math.max(8, Math.round(height));
  if (sourceWidth < 1 || sourceHeight < 1) return;

  const { surface, mask } = fitSoftScratch(w, h);
  const sctx = get2d(surface);
  const mctx = get2d(mask);

  sctx.globalCompositeOperation = 'source-over';
  sctx.clearRect(0, 0, w, h);
  const scale = Math.max(w / sourceWidth, h / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(source, (w - drawWidth) / 2, (h - drawHeight) * 0.42, drawWidth, drawHeight);

  // Mặt nạ: chữ nhật bo nhẹ, mờ dần ở bốn mép để không thành hình dán cứng.
  mctx.clearRect(0, 0, w, h);
  const feather = Math.max(4, w * 0.09);
  mctx.filter = `blur(${feather.toFixed(1)}px)`;
  mctx.fillStyle = '#ffffff';
  mctx.fillRect(feather, feather, w - feather * 2, h - feather * 2);
  mctx.filter = 'none';

  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(mask, 0, 0);
  sctx.globalCompositeOperation = 'source-over';

  // Pha màu nền vào rìa để khung chìm vào bối cảnh chung.
  sctx.globalCompositeOperation = 'source-atop';
  const wash = sctx.createRadialGradient(
    w / 2,
    h * 0.42,
    Math.min(w, h) * 0.2,
    w / 2,
    h * 0.42,
    Math.max(w, h) * 0.7,
  );
  wash.addColorStop(0, 'rgba(0,0,0,0)');
  wash.addColorStop(1, scene.wall);
  sctx.fillStyle = wash;
  sctx.fillRect(0, 0, w, h);
  sctx.globalCompositeOperation = 'source-over';

  ctx.drawImage(surface, centerX - w / 2, baseline - h, w, h);
}

/**
 * Chỗ không có khung trong studio: dáng người mờ kèm tên.
 *
 * Dáng này chỉ là thông tin "có một người ở đây nhưng thiếu ảnh", không phải
 * một người giả. Nó dùng chung quy tắc màu với bóng chỗ trống trong khung ngắm
 * nên vẫn nhìn được trên cả phông tối và phông sáng.
 */
function drawMissingStudioPerson(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseline: number,
  height: number,
  scene: StudioScene,
  label: string,
): void {
  const headRadius = height * 0.075;
  const headY = baseline - height + headRadius;
  const shoulder = height * 0.16;
  ctx.save();
  ctx.fillStyle = isDarkScene(scene.wall) ? 'rgba(247,245,239,0.16)' : 'rgba(17,17,17,0.15)';
  ctx.beginPath();
  ctx.arc(x, headY, headRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - shoulder * 0.4, baseline - height * 0.8);
  ctx.quadraticCurveTo(x - shoulder, baseline - height * 0.76, x - shoulder, baseline - height * 0.66);
  ctx.lineTo(x - shoulder * 0.8, baseline);
  ctx.lineTo(x + shoulder * 0.8, baseline);
  ctx.lineTo(x + shoulder, baseline - height * 0.66);
  ctx.quadraticCurveTo(x + shoulder, baseline - height * 0.76, x + shoulder * 0.4, baseline - height * 0.8);
  ctx.closePath();
  ctx.fill();

  const size = Math.max(11, Math.round(height * 0.045));
  ctx.font = resolveFontString('mono', size);
  ctx.fillStyle = isDarkScene(scene.wall) ? 'rgba(247,245,239,0.82)' : 'rgba(17,17,17,0.76)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(label, x, baseline + size * 0.6, height * 0.8);
  ctx.restore();
}

function isDarkScene(hex: string): boolean {
  const value = hex.replace('#', '');
  if (value.length !== 6) return true;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return true;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** Chữ ở chân ảnh: cùng nhịp với chế độ khung để hai chế độ trông cùng họ. */
function paintStudioCaption(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: { caption: string; date: number; locale: Locale },
): void {
  const size = Math.round(height * 0.021);
  const margin = Math.round(width * 0.036);
  const baseline = height - margin * 0.42;

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.font = resolveFontString('mono', size);
  ctx.fillStyle = 'rgba(247,245,239,0.72)';
  ctx.fillText(options.caption.toUpperCase(), margin, baseline);

  ctx.fillStyle = 'rgba(247,245,239,0.44)';
  const date = formatDate(options.locale, options.date, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const dateWidth = ctx.measureText(date).width;
  ctx.fillText(date, width - margin - dateWidth, baseline);
  ctx.restore();
}

/** Kiểm tra một khung có tách nền được không — dùng cho giao diện. */
export async function canSegment(): Promise<boolean> {
  const probe = createCanvas(64, 64);
  const ctx = get2d(probe);
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, 64, 64);
  const mask = await segmentPerson(probe);
  probe.width = 0;
  probe.height = 0;
  return mask !== null;
}
