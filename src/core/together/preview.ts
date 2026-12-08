/**
 * Khung ngắm của studio ảo: dựng trước tấm ảnh nhóm sẽ ra, theo thời gian thực.
 *
 * Vì sao cần: chế độ studio cắt người ra khỏi phòng của họ rồi đặt vào một bối
 * cảnh chung. Nếu chỉ thấy các ô video riêng lẻ, người dùng không biết mình sẽ
 * đứng đâu, có bị che mất không, đầu có bị cắt không — và chỉ phát hiện ra sau
 * khi đã chụp. Khung ngắm trả lời những câu đó **trước** khi bấm nút.
 *
 * Nguyên tắc quan trọng nhất: khung ngắm và tấm ảnh cuối dùng **cùng một** phép
 * dựng. Cùng `planArrangement`, cùng `cutoutFrom`, cùng `drawCutoutAt`, cùng
 * `paintSceneBackdrop`. Nhờ vậy cái người dùng thấy là cái họ nhận được —
 * không phải một hình minh hoạ gần giống.
 *
 * Chi phí: tách nền là phần đắt nhất, nên nó chạy ở một vòng riêng, tuần tự
 * (mô hình chỉ có một phiên bản), và **bỏ qua khung hình không đổi**. Người
 * ngồi yên — trạng thái bình thường khi chờ chụp — không tốn một lượt suy luận
 * nào, nên nhịp cập nhật silhouette của người đang cử động được giữ nguyên
 * thay vì bị chia cho số người trong phòng.
 */

import { createCanvas, get2d } from '../color/apply';
import { clamp } from '../math';
import {
  cutoutFrom,
  drawCutoutAt,
  drawCutoutShadow,
  drawSoftPanel,
  getStudioScene,
  paintOrderForSeats,
  paintSceneBackdrop,
} from './studio';
import type { Cutout, PlacedCutout, StudioScene } from './studio';
import { DEFAULT_HARMONIZE_STRENGTH } from './harmonize';
import { segmentationReady } from './segmentation';
import { planArrangement } from './arrange';
import type { ArrangableSubject, Arrangement, FramingBlocker } from './arrange';
import type { FramingClass } from './framing';

/** Nhịp tách nền nhanh nhất — nhanh hơn nữa thì không ai nhận ra. */
const MIN_SEGMENT_INTERVAL_MS = 180;
/** Nhịp chậm nhất khi máy yếu: vẫn đủ để thấy mình đứng đúng chỗ. */
const MAX_SEGMENT_INTERVAL_MS = 1_600;
/** Một người vừa tách hỏng sẽ được thử lại sau khoảng này. */
const RETRY_FAILED_MS = 4_000;
/**
 * Khung hình không đổi thì không tách lại.
 *
 * Đo trên ảnh thu 16×16: người ngồi yên cho sai khác dưới 1 %, người nhúc nhích
 * cho 3–8 %, người đứng dậy cho hơn 20 %. Dưới ngưỡng này thì mặt nạ cũ vẫn
 * đúng, và bỏ lượt suy luận là cách rẻ nhất để giữ nhịp cho người đang cử động.
 */
const STILL_DELTA = 0.01;
/** Dù đứng yên, vẫn làm mới sau khoảng này để không bám vào một mặt nạ cũ. */
const MAX_STALE_MS = 2_500;
/** Kích thước bộ đệm vẽ. Đủ nét trên màn hình lớn, vẫn rẻ khi vẽ lại liên tục. */
const STAGE_WIDTH = 960;
const STAGE_HEIGHT = 600;
/** Trần nhịp vẽ: quá 30 hình/giây thì mắt không nhận thêm được gì. */
const MIN_PAINT_MS = 1000 / 30;
/** Độ phân giải mảnh cắt ở khung ngắm — thấp hơn ảnh cuối, đủ để đo khung. */
const PREVIEW_CUTOUT_HEIGHT = 480;

export interface PreviewPerson {
  id: string;
  /** Vị trí ngang, 0..1 — chỉ dùng khi `auto` là `false`. */
  x: number;
  /** Hệ số nhân cỡ — cùng giá trị dùng cho tấm ảnh cuối. */
  scale: number;
  /** Chưa ai kéo chỗ này: bộ xếp tự đặt vị trí ngang. */
  auto: boolean;
  stream: MediaStream | null;
}

/** Trạng thái bố cục mà giao diện cần biết — chỉ báo khi có thay đổi thật. */
export interface PreviewReport {
  framing: FramingClass;
  coverage: number;
  /** Người cần căn chỉnh lại camera trước khi chụp. */
  blocked: { id: string; reason: FramingBlocker }[];
  /** Vị trí ngang thật của từng người, để thanh trượt hiển thị đúng. */
  positions: { id: string; x: number }[];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, ms));
  });
}

interface SegmentCache {
  cutout: Cutout | null;
  /** Lần thử gần nhất, kể cả khi thất bại — để không thử lại liên tục. */
  at: number;
  /** Dấu vết độ sáng của khung đã dùng để tách. */
  signature: Float32Array | null;
}

export class StudioPreview {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private readonly videos = new Map<string, HTMLVideoElement>();
  private readonly segments = new Map<string, SegmentCache>();
  private people: PreviewPerson[] = [];
  private scene: StudioScene = getStudioScene('seamless');
  /** Mức hiệu chỉnh ánh sáng, 0..1 — cùng giá trị với tấm ảnh cuối. */
  private harmonize = DEFAULT_HARMONIZE_STRENGTH;
  private raf = 0;
  private segmenting = false;
  private disposed = false;
  private interval = MIN_SEGMENT_INTERVAL_MS;
  private lastPaint = 0;
  /** Đổi bố cục thì vẽ lại ngay, không chờ khung hình kế tiếp. */
  private dirty = true;
  private probe: HTMLCanvasElement | null = null;

  /**
   * Báo cho giao diện biết bố cục đã đổi.
   *
   * Gọi **chỉ khi có thay đổi thật** — vòng vẽ chạy 30 lần mỗi giây, cập nhật
   * React theo từng khung sẽ làm cả khung ngắm giật mà không thêm thông tin gì.
   */
  onReport: ((report: PreviewReport) => void) | null = null;
  private lastReportKey = '';

  /** Gắn vào canvas hiển thị. Gọi lại với `null` để tháo ra. */
  mount(canvas: HTMLCanvasElement | null): void {
    if (this.canvas === canvas) return;
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas = canvas;
    this.ctx = canvas ? get2d(canvas) : null;
    if (!canvas) return;

    canvas.width = STAGE_WIDTH;
    canvas.height = STAGE_HEIGHT;
    this.dirty = true;
    this.lastPaint = 0;
    this.raf = requestAnimationFrame(this.loop);
    void this.segmentLoop();
  }

  /** Cập nhật danh sách người, bối cảnh và mức hiệu chỉnh. Gọi mỗi khi trạng thái phòng đổi. */
  update(people: PreviewPerson[], sceneId: string, harmonize = DEFAULT_HARMONIZE_STRENGTH): void {
    this.people = people;
    this.scene = getStudioScene(sceneId);
    // Bối cảnh hoặc mức hiệu chỉnh đổi thì mảnh đã cắt vẫn mang màu của thiết
    // lập cũ. Bỏ chúng đi để vòng tách nền cắt lại ngay, thay vì để người dùng
    // nhìn một khung ngắm sai cho tới nhịp tách kế tiếp.
    if (Math.abs(harmonize - this.harmonize) > 0.001) {
      this.harmonize = harmonize;
      for (const [id, cache] of this.segments) {
        if (cache.cutout) releaseCutout(cache.cutout);
        this.segments.set(id, { cutout: null, at: 0, signature: null });
      }
    }

    const keep = new Set(people.map((person) => person.id));
    for (const [id, video] of this.videos) {
      if (keep.has(id)) continue;
      this.dropVideo(id, video);
    }
    for (const [id, cache] of this.segments) {
      if (keep.has(id)) continue;
      if (cache.cutout) releaseCutout(cache.cutout);
      this.segments.delete(id);
    }

    // Thẻ video bám theo luồng: người bật/tắt camera không tạo thẻ mới.
    for (const person of people) {
      if (person.stream) this.ensureVideo(person.id, person.stream);
      else {
        const video = this.videos.get(person.id);
        if (video) this.dropVideo(person.id, video);
      }
    }

    this.dirty = true;
  }

  dispose(): void {
    this.disposed = true;
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const [id, video] of this.videos) this.dropVideo(id, video);
    for (const cache of this.segments.values()) {
      if (cache.cutout) releaseCutout(cache.cutout);
    }
    this.segments.clear();
    this.people = [];
    this.canvas = null;
    this.ctx = null;
    this.probe = null;
  }

  // ------------------------------------------------------------- vòng vẽ

  private readonly loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const now = performance.now();
    if (!this.dirty) {
      // Khung ngắm đứng yên (không ai phát video) thì không cần vẽ lại.
      if (!this.hasLiveVideo() || now - this.lastPaint < MIN_PAINT_MS) return;
    }
    this.dirty = false;
    this.lastPaint = now;
    this.paint();
  };

  private hasLiveVideo(): boolean {
    for (const video of this.videos.values()) {
      if (video.readyState >= 2 && !video.paused) return true;
    }
    return false;
  }

  private paint(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const width = STAGE_WIDTH;
    const height = STAGE_HEIGHT;
    const scene = this.scene;

    const entries: { person: PreviewPerson; cutout: Cutout }[] = [];
    const subjects: ArrangableSubject[] = [];
    for (const person of this.people) {
      const cutout = this.segments.get(person.id)?.cutout ?? null;
      if (!cutout) continue;
      entries.push({ person, cutout });
      subjects.push({
        id: person.id,
        framing: cutout.framing,
        sourceHeadPx: cutout.sourceHeadPx,
        x: person.auto ? null : person.x,
        scale: person.scale,
      });
    }

    const plan = planArrangement(subjects, width, height);
    const byId = new Map(plan.placements.map((placement) => [placement.id, placement]));

    // Khung ngắm vẽ ở **khung gốc**, không cắt phần nền trống phía trên như ảnh
    // cuối. Phép cắt đó chỉ bỏ nền không có ai, nên vị trí và cỡ của từng người
    // trong khung ngắm giống hệt ảnh nhận được; khung ngắm chỉ lộ thêm một dải
    // nền phía trên. Đổi lại, khung ngắm không phải chịu thêm một phép biến đổi
    // tỉ lệ nào — thứ dễ làm nó lệch khỏi ảnh cuối hơn là giúp.
    paintSceneBackdrop(ctx, scene, width, height, plan.floor);

    const placed: PlacedCutout[] = entries.map(({ person, cutout }) => {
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

    if (plan.floor) {
      for (const person of ordered) {
        drawCutoutShadow(ctx, person.cutout, person.x, person.scale, person.bottom, height, scene);
      }
    }
    for (const person of ordered) drawCutoutAt(ctx, person, height);

    // Người chưa có mảnh cắt (đang tách, hoặc máy không chạy được mô hình):
    // vẫn phải thấy được họ đứng ở đâu.
    const bodyHeight = Math.max(48, plan.baseline - height * 0.085);
    for (const person of this.people) {
      if (this.segments.get(person.id)?.cutout) continue;
      const x = person.auto ? (byId.get(person.id)?.x ?? person.x * width) : person.x * width;
      const video = this.videos.get(person.id);
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        drawSoftPanel(
          ctx,
          video,
          video.videoWidth,
          video.videoHeight,
          x,
          plan.baseline,
          bodyHeight * 0.78,
          bodyHeight,
          scene,
        );
      } else {
        drawEmptySeat(ctx, x, plan.baseline, bodyHeight, scene);
      }
    }

    this.report(plan.framing, plan.coverage, plan.blockers, plan.placements);
  }

  /** Báo giao diện khi bố cục đổi — so bằng một khoá chuỗi, không so từng trường. */
  private report(
    framing: FramingClass,
    coverage: number,
    blocked: { id: string; reason: FramingBlocker }[],
    placements: { id: string; x: number }[],
  ): void {
    const positions = placements.map((placement) => ({ id: placement.id, x: placement.x / STAGE_WIDTH }));
    const key = [
      framing,
      coverage.toFixed(3),
      blocked.map((entry) => `${entry.id}:${entry.reason}`).join(','),
      positions.map((entry) => `${entry.id}@${entry.x.toFixed(3)}`).join(','),
    ].join('|');
    if (key === this.lastReportKey) return;
    this.lastReportKey = key;
    this.onReport?.({ framing, coverage, blocked, positions });
  }

  // ------------------------------------------------------------- tách nền

  private async segmentLoop(): Promise<void> {
    if (this.segmenting) return;
    this.segmenting = true;
    try {
      while (!this.disposed) {
        const started = performance.now();
        // Không có mô hình thì không có gì để chờ: khung ngắm dùng khung mềm
        // mép, đúng như tấm ảnh cuối sẽ ra.
        if (segmentationReady()) {
          for (const person of this.people) {
            if (this.disposed) return;
            await this.segmentPerson(person);
          }
        }
        const elapsed = performance.now() - started;
        // Giãn nhịp theo thời gian thật: máy nhanh thì mượt, máy yếu thì chậm
        // lại nhưng không bao giờ chiếm hết CPU.
        this.interval = clamp(elapsed * 2, MIN_SEGMENT_INTERVAL_MS, MAX_SEGMENT_INTERVAL_MS);
        await delay(segmentationReady() ? this.interval : 800);
      }
    } finally {
      this.segmenting = false;
    }
  }

  /** Dấu vết độ sáng 16×16 của khung hình — đủ để biết người có cử động không. */
  private signatureOf(video: HTMLVideoElement): Float32Array | null {
    if (!this.probe) this.probe = createCanvas(16, 16);
    const probe = this.probe;
    const ctx = get2d(probe);
    try {
      ctx.drawImage(video, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      const out = new Float32Array(256);
      for (let index = 0; index < 256; index += 1) {
        const offset = index * 4;
        out[index] =
          (0.2126 * (data[offset] as number) +
            0.7152 * (data[offset + 1] as number) +
            0.0722 * (data[offset + 2] as number)) /
          255;
      }
      return out;
    } catch {
      return null;
    }
  }

  private async segmentPerson(person: PreviewPerson): Promise<void> {
    const video = this.videos.get(person.id);
    if (!video || video.readyState < 2 || video.videoWidth === 0) return;

    const cache = this.segments.get(person.id);
    // Người vừa tách hỏng: thử lại sau, đừng quay vòng liên tục.
    if (cache && cache.cutout === null && performance.now() - cache.at < RETRY_FAILED_MS) return;

    const signature = this.signatureOf(video);
    if (signature && cache?.cutout && cache.signature) {
      let delta = 0;
      for (let index = 0; index < 256; index += 1) {
        delta += Math.abs((signature[index] as number) - (cache.signature[index] as number));
      }
      const still = delta / 256 < STILL_DELTA;
      const fresh = performance.now() - cache.at < MAX_STALE_MS;
      // Đứng yên và mặt nạ còn mới: không có gì để tính lại.
      if (still && fresh) return;
    }

    const cutout = await cutoutFrom(video, video.videoWidth, video.videoHeight, PREVIEW_CUTOUT_HEIGHT, {
      scene: this.scene,
      harmonize: this.harmonize,
      quality: 'preview',
    });
    if (this.disposed) {
      if (cutout) releaseCutout(cutout);
      return;
    }

    const previous = this.segments.get(person.id);
    if (previous?.cutout) releaseCutout(previous.cutout);
    this.segments.set(person.id, { cutout, at: performance.now(), signature });
    this.dirty = true;
  }

  // ------------------------------------------------------------- video

  /** Bảo đảm có một thẻ video đang phát cho luồng này. */
  private ensureVideo(id: string, stream: MediaStream): void {
    const existing = this.videos.get(id);
    if (existing) {
      if (existing.srcObject !== stream) {
        existing.srcObject = stream;
        void existing.play().catch(() => undefined);
      }
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    // Không gắn vào DOM: thẻ này chỉ để lấy khung hình, không ai nhìn thấy nó.
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    this.videos.set(id, video);
  }

  private dropVideo(id: string, video: HTMLVideoElement): void {
    video.pause();
    video.srcObject = null;
    this.videos.delete(id);
  }
}

function releaseCutout(cutout: Cutout): void {
  cutout.canvas.width = 0;
  cutout.canvas.height = 0;
}

/**
 * Chỗ chưa có ai: một bóng người mờ để thấy mình sẽ đứng ở đâu.
 *
 * Phải ra **dáng người** chứ không phải một chấm tròn: khung ngắm dùng bóng này
 * để người dùng ước lượng mình có bị che hay bị cắt đầu không, nên hình dạng
 * mới là thông tin, không phải chỗ đánh dấu.
 */
function drawEmptySeat(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseline: number,
  personHeight: number,
  scene: StudioScene,
): void {
  const headRadius = personHeight * 0.072;
  const headCenterY = baseline - personHeight + headRadius;
  const neckY = baseline - personHeight * 0.8;
  const shoulderHalf = personHeight * 0.155;
  const hipHalf = personHeight * 0.13;

  ctx.save();
  // Màu bóng phải tương phản với tường: bóng trắng trên phông sáng là vô hình.
  ctx.fillStyle = isDarkColour(scene.wall) ? 'rgba(247,245,239,0.13)' : 'rgba(17,17,17,0.12)';

  ctx.beginPath();
  ctx.arc(x, headCenterY, headRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x - shoulderHalf * 0.42, neckY);
  ctx.quadraticCurveTo(x - shoulderHalf, neckY + personHeight * 0.03, x - shoulderHalf, neckY + personHeight * 0.1);
  ctx.lineTo(x - hipHalf, baseline);
  ctx.lineTo(x + hipHalf, baseline);
  ctx.lineTo(x + shoulderHalf, neckY + personHeight * 0.1);
  ctx.quadraticCurveTo(x + shoulderHalf, neckY + personHeight * 0.03, x + shoulderHalf * 0.42, neckY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Độ sáng tương đối của một màu `#rrggbb` — đủ để chọn bóng sáng hay tối. */
function isDarkColour(hex: string): boolean {
  const value = hex.replace('#', '');
  if (value.length !== 6) return true;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return true;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}
