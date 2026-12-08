/**
 * Trạng thái một phòng chụp nhóm.
 *
 * Lớp này gom ba thứ rời rạc lại thành một cỗ máy trạng thái duy nhất: kết nối
 * tín hiệu, lưới WebRTC, và nhịp chụp đồng bộ. Giao diện chỉ đọc một ảnh chụp
 * trạng thái và gọi các hành động — không có `useEffect` nào phải tự phối hợp
 * thời gian, nên không có tranh chấp giữa các hiệu ứng.
 *
 * Nguyên tắc đồng bộ: máy chủ giữ đồng hồ chuẩn. Chủ phòng phát một mốc
 * `targetAt` (giờ máy chủ); mỗi máy tự quy đổi về giờ của mình bằng độ lệch đã
 * ước lượng từ ping, rồi chụp đúng khoảnh khắc đó. Không ai chờ ai, nên độ trễ
 * mạng của từng người không làm lệch pha.
 */

import {
  FRAME_COLLECT_TIMEOUT_MS,
  formatRoomCode,
  isValidRoomCode,
  MAX_PEERS,
  normalizeRoomCode,
  parseRoomInput,
  sanitizeHarmonize,
  sanitizeSeat,
  DEFAULT_HARMONIZE,
} from '../../../shared/protocol.ts';
import type {
  PeerInfo,
  SeatAdjust,
  ServerMessage,
  TogetherErrorCode,
  VerificationPayload,
} from '../../../shared/protocol.ts';
import type { CaptureMode } from '../../../shared/protocol.ts';
import { createPluralTranslator, createTranslator, formatNumber } from '../../i18n';
import type { Locale, MessageKey, TranslationParams } from '../../i18n';
import { CameraController, cameraEnvironmentIssue } from '../capture/camera';
import type { CameraState } from '../capture/camera';
import { playCountdownTick, playShutter, primeAudio } from '../capture/shutter';
import { createDocument } from '../document/document';
import { AppError, describeError } from '../errors';
import { canvasToBlob } from '../export/encode';
import { savePhoto, saveSession } from '../storage/repository';
import { composeGroupPhoto } from './composition';
import type { GroupFrame } from './composition';
import {
  composeStudioPhoto,
  DEFAULT_STUDIO_SCENE,
  isKnownStudioScene,
  releaseSoftPanelScratch,
  resolveSeats,
} from './studio';
import type { StudioPerson } from './studio';
import { disposeSegmentation, warmSegmentation } from './segmentation';
import { canvasDigest, stringDigest } from './digest';
import { isUsableFrame, recoverShots } from './recovery';
import { loadIceServers } from './rtcConfig';
import {
  DEFAULT_GROUP_LAYOUT,
  getGroupLayout,
  groupPhotoTemplateId,
  isKnownGroupLayout,
  MIN_PEERS,
} from './layout';
import type { GroupLayoutId } from './layout';
import { PeerSession } from './peerSession';
import { SignalClient } from './signalClient';
import type { SignalStatus } from './signalClient';

/** Thời gian chuẩn bị trước lần chụp đầu, ms. */
const FIRST_LEAD_MS = 1_800;
/** Thời gian chuẩn bị giữa các lần chụp của dải ảnh, ms. */
const SHOT_LEAD_MS = 1_300;
/** Khoảng nghỉ giữa hai lần chụp, ms. */
const SHOT_GAP_MS = 900;

/**
 * Nhịp gửi chỗ đứng khi người dùng kéo thanh trượt.
 *
 * Kéo liên tục sinh ra hàng chục sự kiện mỗi giây; gửi hết lên máy chủ là lãng
 * phí và dễ chạm trần tin nhắn. Bản xem trước đã cập nhật ngay tại máy rồi, nên
 * chỉ cần gửi giá trị cuối cùng — trễ 150 ms không ai nhận ra.
 */
const SEAT_SEND_INTERVAL_MS = 150;

const ERROR_KEYS: Record<TogetherErrorCode, MessageKey> = {
  'room-full': 'together.roomFull',
  'room-not-found': 'together.roomNotFound',
  'room-closed': 'together.roomClosed',
  'invalid-code': 'together.invalidCode',
  'name-required': 'together.nameRequired',
  'bad-token': 'together.connectionLost',
  'not-host': 'together.onlyHost',
  'consent-required': 'together.consentRequired',
  'server-error': 'error.unknown',
};

export type TogetherPhase =
  | 'idle'
  | 'connecting'
  | 'lobby'
  | 'countdown'
  | 'collecting'
  | 'composing'
  | 'result'
  | 'closed';

export interface TogetherPeer {
  id: string;
  name: string;
  host: boolean;
  camera: boolean;
  ready: boolean;
  /** Đã đồng ý cho gửi khung hình của mình trong lượt chụp này. */
  consent: boolean;
  self: boolean;
  stream: MediaStream | null;
  connected: boolean;
}

export interface TogetherEvent {
  id: number;
  kind: 'joined' | 'left' | 'rejoined' | 'closed' | 'host-left';
  name: string;
}

/** Một chỗ đứng trong khung ngắm studio, đã gộp điều chỉnh tay. */
export interface TogetherSeat {
  id: string;
  name: string;
  /** Vị trí ngang, 0..1. */
  x: number;
  /** Hệ số phóng. */
  scale: number;
  self: boolean;
  /** Đã chỉnh tay hay còn ở vị trí mặc định. */
  adjusted: boolean;
  /**
   * Chưa ai kéo chỗ này.
   *
   * Bộ xếp được phép tự đặt vị trí ngang cho người chưa bị kéo — vị trí đó suy
   * từ khung hình thật của họ, không phải từ một khoảng chia đều.
   */
  auto: boolean;
}

export interface TogetherSnapshot {
  phase: TogetherPhase;
  status: SignalStatus;
  code: string | null;
  roomId: string | null;
  selfId: string | null;
  host: boolean;
  peers: TogetherPeer[];
  error: MessageKey | null;
  errorParams: TranslationParams | null;
  busy: boolean;
  layoutId: GroupLayoutId;
  filterId: string;
  /** Cách ghép: khung truyền thống hay studio ảo (tách nền). */
  mode: CaptureMode;
  sceneId: string;
  /**
   * Mức hiệu chỉnh ánh sáng/màu của phòng, 0..100.
   *
   * Đi cùng bối cảnh vì nó thay đổi điểm ảnh: nếu hai máy dùng hai mức khác
   * nhau thì ảnh ghép ra khác nhau dù cùng khung hình gốc.
   */
  harmonize: number;
  /**
   * Bố cục chỗ đứng trong ảnh studio, theo đúng thứ tự đã chốt.
   *
   * Khung ngắm và tấm ảnh cuối cùng đọc danh sách này, nên không có đường nào
   * để hai thứ đó lệch nhau.
   */
  seats: TogetherSeat[];
  /**
   * Trạng thái mô hình tách nền.
   *
   * Hiển thị rõ thay vì im lặng chuyển sang ghép khung: nếu mô hình không chạy
   * được, người dùng cần biết ảnh sẽ không phải studio ảo.
   */
  studioStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
  shot: number;
  total: number;
  countdown: number;
  received: number;
  expected: number;
  missing: string[];
  resultUrl: string | null;
  resultBlob: Blob | null;
  resultWidth: number;
  resultHeight: number;
  camera: CameraState;
  cameraIssue: MessageKey | null;
  ready: boolean;
  event: TogetherEvent | null;
  savedTitle: string | null;
  /** Bản thân đã đồng ý chia sẻ khung hình chưa. */
  consent: boolean;
  /**
   * Đối chiếu nhiều lớp: hash nội dung + số người + số ô + bố cục + mức thiếu.
   * Không coi hash trùng là đủ để nói ảnh đã đúng.
   */
  consensus: {
    matching: number;
    total: number;
    complete: boolean;
    participants: number;
    slots: number;
    missing: number;
    recovered: number;
    mismatches: { name: string; reason: string }[];
  } | null;
  /** Kết quả phục hồi khung: số khung mượn lại và số ô còn thiếu. */
  recovery: { recovered: number; placeholders: number } | null;
}

const IDLE_CAMERA: CameraState = {
  status: 'idle',
  devices: [],
  activeDeviceId: null,
  errorKey: null,
  resolution: null,
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export class TogetherRoom {
  private state: TogetherSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly signal: SignalClient;
  private session: PeerSession | null = null;
  private camera: CameraController | null = null;
  private cameraUnsubscribe: (() => void) | null = null;
  private video: HTMLVideoElement | null = null;

  private roster: PeerInfo[] = [];
  private streams = new Map<string, MediaStream>();
  private frames = new Map<number, Map<string, GroupFrame>>();
  private shotWaiters = new Map<number, () => void>();
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private resultCanvas: HTMLCanvasElement | null = null;
  private eventId = 0;
  private captureRunning = false;
  private disposed = false;
  /** Thứ tự chỗ ngồi, chốt một lần ở đầu lượt chụp. */
  private captureOrder: string[] = [];
  /** Mốc thời gian in lên ảnh, do chủ phòng chốt cho cả phòng. */
  private capturedAt = 0;
  private verifications = new Map<string, VerificationPayload>();
  private ownVerification: VerificationPayload | null = null;
  /** Số lần đã xin lại khung của một người trong một lần chụp. */
  private frameRetries = new Map<string, number>();
  private iceServers: RTCIceServer[] | null = null;
  /** Chỗ đứng chỉnh tay, do máy chủ giữ để mọi máy thấy cùng một bố cục. */
  private seatOverrides = new Map<string, SeatAdjust>();
  private pendingSeats = new Map<string, SeatAdjust | null>();
  private seatTimer: ReturnType<typeof setTimeout> | null = null;

  private locale: Locale;
  private t: ReturnType<typeof createTranslator>;
  private tp: ReturnType<typeof createPluralTranslator>;

  constructor(locale: Locale) {
    this.locale = locale;
    this.t = createTranslator(locale);
    this.tp = createPluralTranslator(locale);

    this.state = {
      phase: 'idle',
      status: 'idle',
      code: null,
      roomId: null,
      selfId: null,
      host: false,
      peers: [],
      error: null,
      errorParams: null,
      busy: false,
      layoutId: DEFAULT_GROUP_LAYOUT,
      filterId: 'portra',
      mode: 'panels',
      sceneId: DEFAULT_STUDIO_SCENE,
      harmonize: DEFAULT_HARMONIZE,
      studioStatus: 'idle',
      seats: [],
      shot: 0,
      total: 1,
      countdown: 0,
      received: 0,
      expected: 0,
      missing: [],
      resultUrl: null,
      resultBlob: null,
      resultWidth: 0,
      resultHeight: 0,
      camera: IDLE_CAMERA,
      cameraIssue: cameraEnvironmentIssue(),
      ready: false,
      event: null,
      savedTitle: null,
      consent: false,
      consensus: null,
      recovery: null,
    };

    this.signal = new SignalClient({
      onMessage: (message) => this.handleMessage(message),
      onStatus: (status) => this.handleStatus(status),
    });
  }

  // ------------------------------------------------------------- store API

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): TogetherSnapshot => this.state;

  private patch(partial: Partial<TogetherSnapshot>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener();
  }

  /** Đổi ngôn ngữ: mọi thông báo và dòng chữ in trên ảnh đi theo ngay lập tức. */
  setLocale(locale: Locale): void {
    if (locale === this.locale) return;
    this.locale = locale;
    this.t = createTranslator(locale);
    this.tp = createPluralTranslator(locale);
    this.patch({});
  }

  // ------------------------------------------------------------- camera

  attachVideo(element: HTMLVideoElement | null): void {
    if (this.video === element) return;
    const restart = this.state.camera.status === 'active';
    this.cameraUnsubscribe?.();
    this.cameraUnsubscribe = null;
    this.camera?.dispose();
    this.camera = null;
    this.video = element;
    this.session?.setLocalStream(null);
    this.patch({ camera: IDLE_CAMERA });
    if (!element) return;

    const controller = new CameraController(element);
    this.camera = controller;
    this.cameraUnsubscribe = controller.subscribe((camera) => {
      this.patch({ camera });
      this.session?.setLocalStream(controller.mediaStream);
      // Camera tắt giữa chừng thì đồng ý cũ không còn giá trị.
      if (camera.status !== 'active' && this.state.consent) {
        this.setConsent(false);
      }
      this.sendPresence();
    });
    if (restart) void this.startCamera();
  }

  async startCamera(): Promise<void> {
    if (!this.camera) return;
    primeAudio();
    await this.camera.start();
    this.session?.setLocalStream(this.camera.mediaStream);
    this.sendPresence();
  }

  stopCamera(): void {
    this.camera?.stop();
    this.session?.setLocalStream(null);
    this.setConsent(false);
    this.sendPresence();
  }

  async switchCamera(deviceId: string): Promise<void> {
    await this.camera?.switchDevice(deviceId);
  }

  /**
   * Bật/tắt đồng ý chia sẻ khung hình. Không được gộp vào "Sẵn sàng": người dùng
   * có thể đã đứng vào khung nhưng muốn giữ ảnh cho riêng mình.
   */
  setConsent(value: boolean): void {
    const next = value && this.state.camera.status === 'active';
    if (next === this.state.consent) return;
    this.patch({ consent: next });
    this.signal.send({ type: 'consent', value: next });
    this.refreshPeers();
  }

  // ------------------------------------------------------------- lifecycle

  connect(): void {
    if (this.disposed) return;
    // Cấu hình ICE phải có trước kết nối đầu tiên, nếu không TURN sẽ không được
    // dùng cho tới lần tải trang sau. Không chặn lâu: máy chủ trả lời tức thì.
    void loadIceServers().then((servers) => {
      this.iceServers = servers;
    });
    this.signal.connect();
  }

  createRoom(name: string): void {
    const clean = name.trim().slice(0, 24);
    if (!clean) {
      this.fail('together.nameRequired');
      return;
    }
    this.patch({ busy: true, error: null, errorParams: null });
    this.signal.send({ type: 'create', name: clean });
  }

  joinRoom(input: string, name: string): void {
    const clean = name.trim().slice(0, 24);
    if (!clean) {
      this.fail('together.nameRequired');
      return;
    }
    const code = parseRoomInput(input);
    if (!isValidRoomCode(code)) {
      this.fail('together.invalidCode');
      return;
    }
    this.patch({ busy: true, error: null, errorParams: null });
    this.signal.send({ type: 'join', roomId: code, name: clean });
  }

  leave(): void {
    this.stopCountdown();
    this.session?.close();
    this.session = null;
    this.signal.clearSession();
    this.streams.clear();
    this.frames.clear();
    this.roster = [];
    this.captureOrder = [];
    this.capturedAt = 0;
    this.verifications.clear();
    this.ownVerification = null;
    this.frameRetries.clear();
    this.seatOverrides.clear();
    this.pendingSeats.clear();
    if (this.seatTimer) clearTimeout(this.seatTimer);
    this.seatTimer = null;
    releaseSoftPanelScratch();
    this.releaseResult();
    this.patch({
      phase: 'idle',
      code: null,
      roomId: null,
      selfId: null,
      host: false,
      peers: [],
      seats: [],
      busy: false,
      ready: false,
      missing: [],
      shot: 0,
      total: 1,
      countdown: 0,
      received: 0,
      expected: 0,
      savedTitle: null,
      event: null,
      consent: false,
      consensus: null,
      recovery: null,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.stopCountdown();
    this.releaseResult();
    this.cameraUnsubscribe?.();
    this.camera?.dispose();
    this.session?.close();
    this.signal.dispose();
    if (this.seatTimer) clearTimeout(this.seatTimer);
    this.seatTimer = null;
    this.pendingSeats.clear();
    // Giải phóng mô hình tách nền (~15 MB bộ nhớ) khi rời hẳn phòng.
    disposeSegmentation();
    releaseSoftPanelScratch();
    this.listeners.clear();
  }

  // ------------------------------------------------------------- actions

  setReady(value: boolean): void {
    this.patch({ ready: value });
    // Bỏ trạng thái sẵn sàng cũng rút lại đồng ý — hai nút không được lệch nhau.
    if (!value && this.state.consent) this.setConsent(false);
    this.sendPresence();
    this.refreshPeers();
  }

  setLayout(layoutId: GroupLayoutId): void {
    if (!isKnownGroupLayout(layoutId)) return;
    // Chế độ studio luôn là một khoảnh khắc duy nhất; dải nhiều nhịp chỉ có
    // nghĩa khi ghép khung.
    if (this.state.mode === 'studio') return;
    this.patch({ layoutId, total: getGroupLayout(layoutId).shots });
    this.broadcastSetup();
  }

  /**
   * Đổi cách ghép ảnh.
   *
   * Chọn studio sẽ bắt đầu tải mô hình tách nền ngay — mất vài giây và khoảng
   * 15 MB ở lần đầu, nên làm sớm để lúc bấm chụp không phải chờ.
   */
  setMode(mode: CaptureMode): void {
    if (!this.state.host || mode === this.state.mode) return;
    this.applySetup(mode, this.state.sceneId, this.state.layoutId, this.state.harmonize);
    this.broadcastSetup();
  }

  /**
   * Nạp mô hình tách nền và báo trạng thái thật.
   *
   * Không nuốt lỗi: nếu mô hình không chạy được (CSP chặn WebAssembly, mạng
   * chặn tệp, máy quá yếu), giao diện nói rõ là ảnh sẽ ghép theo khung.
   */
  private async prepareStudio(): Promise<void> {
    if (this.state.studioStatus === 'ready') return;
    this.patch({ studioStatus: 'loading' });
    const ok = await warmSegmentation();
    if (this.disposed) return;
    this.patch({ studioStatus: ok ? 'ready' : 'unavailable' });
  }

  setScene(sceneId: string): void {
    if (!this.state.host || !isKnownStudioScene(sceneId)) return;
    if (sceneId === this.state.sceneId) return;
    this.applySetup(this.state.mode, sceneId, this.state.layoutId, this.state.harmonize);
    this.broadcastSetup();
  }

  /**
   * Đổi mức hiệu chỉnh ánh sáng/màu (0..100). Chỉ chủ phòng.
   *
   * 0 là tắt hẳn. Đây không phải tham số trang trí: cùng một tấm ảnh, mức 0 cho
   * thấy rõ hai người đang ở hai phòng khác nhau, còn mức 100 kéo mọi người về
   * đúng ánh sáng của bối cảnh.
   */
  setHarmonize(value: number): void {
    if (!this.state.host) return;
    const next = sanitizeHarmonize(value);
    if (next === this.state.harmonize) return;
    this.applySetup(this.state.mode, this.state.sceneId, this.state.layoutId, next);
    this.broadcastSetup();
  }

  /** Áp thiết lập của phòng — dùng chung cho chủ phòng và người nhận công bố. */
  private applySetup(mode: CaptureMode, scene: string, layout: string, harmonize?: number): void {
    const sceneId = isKnownStudioScene(scene) ? scene : this.state.sceneId;
    const harmonizeValue = harmonize === undefined ? this.state.harmonize : sanitizeHarmonize(harmonize);
    // Studio luôn dùng khung 2400×1500 của bố cục `studio`: ảnh lưu vào Kỷ niệm
    // phải khớp kích thước với khung ảnh ẩn của template, nếu không ảnh sẽ bị
    // cắt khi mở lại trong studio.
    const layoutId: GroupLayoutId =
      mode === 'studio' ? 'studio' : isKnownGroupLayout(layout) ? layout : this.state.layoutId;
    const total = mode === 'studio' ? 1 : getGroupLayout(layoutId).shots;
    if (
      mode === this.state.mode &&
      sceneId === this.state.sceneId &&
      layoutId === this.state.layoutId &&
      total === this.state.total &&
      harmonizeValue === this.state.harmonize
    ) {
      return;
    }
    this.patch({ mode, sceneId, layoutId, total, harmonize: harmonizeValue });
    if (mode === 'studio') void this.prepareStudio();
  }

  private broadcastSetup(): void {
    if (!this.state.host) return;
    this.signal.send({
      type: 'setup',
      mode: this.state.mode,
      scene: this.state.sceneId,
      layout: this.state.layoutId,
      harmonize: this.state.harmonize,
    });
  }

  /**
   * Chỉnh chỗ đứng của một người.
   *
   * Ai cũng chỉnh được chỗ của mình; chủ phòng chỉnh được chỗ của mọi người —
   * như nhiếp ảnh viên sắp lại đội hình. Giá trị là toạ độ tuyệt đối nên hai
   * người cùng chỉnh một chỗ vẫn hội tụ về cùng một bố cục.
   */
  setSeat(targetId: string, seat: SeatAdjust | null): void {
    if (!this.state.roomId) return;
    const isSelf = targetId === this.state.selfId;
    if (!isSelf && !this.state.host) return;
    if (!this.roster.some((peer) => peer.id === targetId)) return;

    const clean = seat === null ? null : sanitizeSeat(seat);
    if (seat !== null && !clean) return;

    this.applySeat(targetId, clean);
    this.queueSeatSend(targetId, clean);
  }

  private applySeat(targetId: string, seat: SeatAdjust | null): void {
    if (seat) this.seatOverrides.set(targetId, seat);
    else this.seatOverrides.delete(targetId);
    this.patch({ seats: this.seatPlan() });
  }

  private queueSeatSend(targetId: string, seat: SeatAdjust | null): void {
    this.pendingSeats.set(targetId, seat);
    if (this.seatTimer) return;
    this.seatTimer = setTimeout(() => {
      this.seatTimer = null;
      const pending = [...this.pendingSeats];
      this.pendingSeats.clear();
      for (const [target, value] of pending) {
        this.signal.send({ type: 'arrange', target, seat: value });
      }
    }, SEAT_SEND_INTERVAL_MS);
  }

  setFilter(filterId: string): void {
    this.patch({ filterId });
  }

  clearError(): void {
    this.patch({ error: null, errorParams: null });
  }

  /** Chủ phòng bắt đầu một lượt chụp đồng bộ. */
  async startCapture(): Promise<void> {
    if (this.captureRunning || !this.state.host) return;
    if (this.state.phase === 'result' || this.state.phase === 'composing') return;
    if (this.state.peers.length < MIN_PEERS) {
      this.fail('together.needTwo');
      return;
    }
    const notReady = this.state.peers.filter((peer) => !peer.ready || !peer.camera);
    if (notReady.length > 0) {
      this.fail('together.needEveryone');
      return;
    }
    const notConsented = this.state.peers.filter((peer) => !peer.consent);
    if (notConsented.length > 0) {
      this.fail('together.consentRequired');
      return;
    }

    this.captureRunning = true;
    this.frames.clear();
    this.shotWaiters.clear();
    this.verifications.clear();
    this.ownVerification = null;
    this.frameRetries.clear();
    const total = this.state.mode === 'studio' ? 1 : getGroupLayout(this.state.layoutId).shots;
    // Chốt thứ tự chỗ ngồi và mốc thời gian **một lần**, trước khi bất kỳ máy
    // nào chụp. Mọi máy dùng đúng hai giá trị này, nên ảnh không thể lệch thứ
    // tự hay lệch ngày in ở chân ảnh.
    this.captureOrder = this.expectedIds();
    this.capturedAt = this.signal.serverNow();
    this.patch({
      error: null,
      errorParams: null,
      missing: [],
      shot: 0,
      total,
      received: 0,
      expected: this.captureOrder.length,
      savedTitle: null,
      consensus: null,
      recovery: null,
    });
    this.releaseResult();

    try {
      for (let shot = 0; shot < total; shot += 1) {
        const lead = shot === 0 ? FIRST_LEAD_MS : SHOT_LEAD_MS;
        const targetAt = this.signal.serverNow() + lead;
        this.signal.send({
          type: 'capture',
          targetAt,
          shot,
          total,
          filter: this.state.filterId,
          mode: this.state.mode,
          scene: this.state.sceneId,
          layout: this.state.layoutId,
          harmonize: this.state.harmonize,
          capturedAt: this.capturedAt,
        });
        await this.awaitShot(shot);
        if (shot < total - 1) await delay(SHOT_GAP_MS);
      }
    } catch (error) {
      this.fail(describeError(error).code);
      this.patch({ phase: 'lobby' });
    } finally {
      this.captureRunning = false;
    }
  }

  retake(): void {
    this.stopCountdown();
    this.frames.clear();
    this.captureOrder = [];
    this.capturedAt = 0;
    this.verifications.clear();
    this.ownVerification = null;
    this.frameRetries.clear();
    this.releaseResult();
    this.patch({
      phase: 'lobby',
      shot: 0,
      total: getGroupLayout(this.state.layoutId).shots,
      countdown: 0,
      received: 0,
      expected: 0,
      missing: [],
      savedTitle: null,
      consensus: null,
      recovery: null,
    });
  }

  /** Lưu tấm ảnh nhóm vào Kỷ niệm như một tài liệu Snapora bình thường. */
  async saveToMemories(): Promise<boolean> {
    const blob = this.state.resultBlob;
    if (!blob || !this.resultCanvas) return false;

    const doc = createDocument(groupPhotoTemplateId(this.state.layoutId), 'original');
    doc.caption = this.caption(this.state.peers.length);
    doc.updatedAt = Date.now();

    const photoId = `photo_${doc.id}_0`;
    const slot = doc.slots[0];
    if (slot) slot.photoId = photoId;

    await savePhoto({
      id: photoId,
      sessionId: doc.id,
      slotIndex: 0,
      blob,
      width: this.state.resultWidth,
      height: this.state.resultHeight,
      createdAt: Date.now(),
      source: 'camera',
      mirrored: false,
    });

    const meta = await saveSession(doc, this.thumbnail());
    this.patch({ savedTitle: meta.title });
    return true;
  }

  // ------------------------------------------------------------- internals

  private fail(code: MessageKey, params?: TranslationParams): void {
    this.patch({ error: code, errorParams: params ?? null, busy: false });
  }

  private sendPresence(): void {
    if (!this.state.roomId) return;
    this.signal.send({
      type: 'presence',
      camera: this.state.camera.status === 'active',
      ready: this.state.ready,
    });
  }

  private handleStatus(status: SignalStatus): void {
    const patch: Partial<TogetherSnapshot> = { status };
    if (status === 'reconnecting' && this.state.roomId) patch.error = 'together.connectionLost';
    if (status === 'open') patch.error = this.state.roomId ? null : this.state.error;
    this.patch(patch);
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        void this.handleWelcome(message);
        break;
      case 'peers':
        this.roster = message.peers;
        this.syncPeers();
        break;
      case 'peer-joined':
        this.roster = [...this.roster.filter((p) => p.id !== message.peer.id), message.peer];
        this.syncPeers();
        this.pushEvent('joined', message.peer.name);
        break;
      case 'peer-left': {
        const leaving = this.roster.find((peer) => peer.id === message.peerId);
        this.roster = this.roster.filter((peer) => peer.id !== message.peerId);
        this.streams.delete(message.peerId);
        // Chỗ đứng của người đã rời không còn ai dùng. Nếu họ quay lại bằng
        // token, `welcome` sẽ mang theo bố cục đầy đủ từ máy chủ.
        this.seatOverrides.delete(message.peerId);
        this.syncPeers();
        if (leaving) this.pushEvent(leaving.host ? 'host-left' : 'left', leaving.name);
        break;
      }
      case 'signal':
        void this.session?.handleSignal(message.from, message.data);
        break;
      case 'capture':
        void this.handleCapture(message);
        break;
      case 'arrange':
        this.applySeat(message.target, message.seat);
        break;
      case 'setup':
        // Chủ phòng đổi thiết lập: mọi máy theo ngay, kể cả khi chưa chụp.
        this.applySetup(message.mode, message.scene, message.layout, message.harmonize);
        break;
      case 'verification': {
        const payload: VerificationPayload = {
          hash: message.hash,
          participants: message.participants,
          participantsCount: message.participantsCount,
          slots: message.slots,
          missing: message.missing,
          recovered: message.recovered,
          layout: message.layout,
          mode: message.mode,
          date: message.date,
        };
        this.verifications.set(message.from, payload);
        this.refreshConsensus();
        break;
      }
      case 'error':
        this.fail(ERROR_KEYS[message.code] ?? 'error.unknown', { max: MAX_PEERS });
        if (!this.state.roomId) this.patch({ phase: 'idle' });
        break;
      case 'closed':
        this.stopCountdown();
        this.patch({
          phase: 'closed',
          error: ERROR_KEYS[message.code] ?? 'together.roomClosed',
          errorParams: { max: MAX_PEERS },
        });
        this.pushEvent('closed', '');
        break;
      default:
        break;
    }
  }

  private async handleWelcome(
    message: Extract<ServerMessage, { type: 'welcome' }>,
  ): Promise<void> {
    this.roster = message.peers;
    this.streams.clear();

    // Bố cục đã sắp trong phòng: người vào sau phải thấy đúng chỗ của mình,
    // không phải bắt đầu lại từ vị trí mặc định.
    this.seatOverrides = new Map();
    for (const [peerId, seat] of Object.entries(message.seats ?? {})) {
      const clean = sanitizeSeat(seat);
      if (clean) this.seatOverrides.set(peerId, clean);
    }

    // Chờ cấu hình ICE: nếu tạo kết nối trước khi có TURN, kết nối đầu tiên sẽ
    // thiếu đường dự phòng đúng lúc cần nhất.
    const iceServers = this.iceServers ?? (await loadIceServers());
    this.iceServers = iceServers;

    this.session?.close();
    this.session = new PeerSession({
      selfId: message.selfId,
      iceServers,
      sendSignal: (to, data) => this.signal.send({ type: 'signal', to, data }),
      onFrame: (frame) =>
        this.receiveFrame(frame.peerId, frame.shot, frame.blob, frame.width, frame.height),
      onStream: (peerId, stream) => {
        if (stream) this.streams.set(peerId, stream);
        else this.streams.delete(peerId);
        this.refreshPeers();
      },
      onStateChange: () => this.refreshPeers(),
      onFrameRequest: (shot, from) => this.resendFrame(shot, from),
      onCorrupt: (peerId, shot) => this.handleCorruptFrame(peerId, shot),
    });

    this.patch({
      phase: 'lobby',
      roomId: message.roomId,
      code: message.roomId,
      selfId: message.selfId,
      host: message.host,
      busy: false,
      error: null,
      errorParams: null,
      total: getGroupLayout(this.state.layoutId).shots,
    });

    this.syncPeers();
    this.session.setLocalStream(this.camera?.mediaStream ?? null);
    this.sendPresence();
    if (message.resumed) this.pushEvent('rejoined', '');
  }

  private syncPeers(): void {
    this.session?.sync(this.roster.map((peer) => peer.id));
    this.refreshPeers();
  }

  private refreshPeers(): void {
    const peers: TogetherPeer[] = this.roster.map((info) => {
      const self = info.id === this.state.selfId;
      return {
        id: info.id,
        name: info.name,
        host: info.host,
        camera: self ? this.state.camera.status === 'active' : info.camera,
        ready: self ? this.state.ready : info.ready,
        consent: self ? this.state.consent : info.consent,
        self,
        // Cả hình của mình cũng nằm ở đây: khung ngắm cần vẽ được mọi người,
        // kể cả người đang cầm máy.
        stream: self ? (this.camera?.mediaStream ?? null) : (this.streams.get(info.id) ?? null),
        connected: self
          ? this.state.camera.status === 'active'
          : this.session?.connectionState(info.id) === 'connected',
      };
    });
    this.patch({ peers, seats: this.seatPlan() });
  }

  /** Bố cục chỗ đứng hiện tại, đã gộp điều chỉnh tay với vị trí mặc định. */
  private seatPlan(): TogetherSeat[] {
    return this.seatPlanFor(this.expectedIds());
  }

  /**
   * Bố cục cho một thứ tự chỗ ngồi cụ thể.
   *
   * Lúc ghép ảnh phải truyền **thứ tự đã chốt** chứ không phải danh sách người
   * đang online: nếu ai đó rời phòng giữa lượt chụp, thứ tự hiện tại ngắn hơn
   * và chỗ sẽ lệch khỏi khung hình của họ.
   */
  private seatPlanFor(order: readonly string[]): TogetherSeat[] {
    return resolveSeats(order, this.seatOverrides).map((seat) => ({
      id: seat.id,
      name: this.roster.find((peer) => peer.id === seat.id)?.name ?? '',
      x: seat.x,
      scale: seat.scale,
      self: seat.id === this.state.selfId,
      adjusted: this.seatOverrides.has(seat.id),
      auto: seat.auto,
    }));
  }

  private pushEvent(kind: TogetherEvent['kind'], name: string): void {
    this.eventId += 1;
    this.patch({ event: { id: this.eventId, kind, name } });
  }

  // ------------------------------------------------------------- capture

  private async handleCapture(message: Extract<ServerMessage, { type: 'capture' }>): Promise<void> {
    const { targetAt, shot, total, filter, mode, scene, layout, harmonize, capturedAt } = message;
    if (this.state.phase === 'result' || this.state.phase === 'closed') return;
    // Một lệnh chụp mới trong lúc đang chụp/ghép sẽ ghi đè trạng thái dở dang.
    if (this.state.phase === 'composing') return;

    // Người không phải chủ phòng chốt thứ tự ngay ở lệnh chụp đầu tiên, để mọi
    // máy cùng một thứ tự kể cả khi có người rời phòng giữa lượt.
    if (this.captureOrder.length === 0) this.captureOrder = this.expectedIds();
    if (capturedAt > 0) this.capturedAt = capturedAt;
    this.verifications.clear();
    this.ownVerification = null;

    // Thiết lập đi kèm lệnh chụp là bản có thẩm quyền: dù tin nhắn `setup` có
    // bị mất thì bố cục và bối cảnh vẫn đúng, nên ảnh không thể lệch nhau.
    this.applySetup(mode, scene, layout, harmonize);

    this.session?.setCurrentShot(shot);
    this.patch({ phase: 'countdown', shot, total, countdown: 0, filterId: filter });
    this.startCountdown(targetAt);

    await delay(targetAt - this.signal.serverNow());
    this.stopCountdown();
    playShutter();

    let frame: GroupFrame | null = null;
    try {
      const photo = await this.camera?.capture(true);
      if (photo) {
        frame = {
          peerId: this.state.selfId ?? 'self',
          blob: photo.blob,
          width: photo.width,
          height: photo.height,
        };
      }
    } catch {
      // Không chụp được (camera vừa tắt, tab bị treo): người khác vẫn ghép ảnh,
      // còn mình sẽ thấy thông báo thiếu khung.
    }

    // Đồng ý có thể bị rút lại giữa lượt chụp. Không gửi khung của mình đi lúc
    // đó — dù đã chụp để hiển thị cục bộ — và để các máy khác ghi nhận ô thiếu.
    if (frame && this.state.consent) {
      this.bucket(shot).set(frame.peerId, frame);
      void this.session?.broadcastFrame(frame.blob, {
        shot,
        width: frame.width,
        height: frame.height,
      });
    }

    this.patch({ phase: 'collecting' });
    this.refreshProgress(shot);
    await this.waitForFrames(shot);
    this.resolveShot(shot);

    // Mọi máy đều tự ghép ảnh từ đúng bộ khung hình mình đã nhận — không có
    // máy nào phải gửi tấm ảnh cuối đi, và máy chủ không thấy nội dung nào.
    if (shot === total - 1) {
      void this.compose().catch((error: unknown) => {
        this.fail(describeError(error).code);
        this.patch({ phase: 'lobby' });
      });
    }
  }

  private bucket(shot: number): Map<string, GroupFrame> {
    let bucket = this.frames.get(shot);
    if (!bucket) {
      bucket = new Map();
      this.frames.set(shot, bucket);
    }
    return bucket;
  }

  private receiveFrame(
    peerId: string,
    shot: number,
    blob: Blob,
    width: number,
    height: number,
  ): void {
    const candidate: GroupFrame = { peerId, blob, width, height };
    if (!isUsableFrame(candidate)) {
      // Ảnh hỏng hoặc quá nhỏ không được phép vào bảng ghép: nếu lưu, nó sẽ
      // đè lên khung tốt nhận được sau đó và đổ lỗi cho "mạng" trong khi lỗi
      // là do chính ta giữ dữ liệu rác.
      this.requestMissingFrame(peerId, shot);
      return;
    }
    this.bucket(shot).set(peerId, candidate);
    this.refreshProgress(shot);
    const waiter = this.shotWaiters.get(shot);
    waiter?.();
  }

  /** CRC sai hoặc khung hỏng: xoá bản hỏng rồi xin lại, có giới hạn số lần. */
  private handleCorruptFrame(peerId: string, shot: number): void {
    this.frames.get(shot)?.delete(peerId);
    this.requestMissingFrame(peerId, shot);
  }

  private requestMissingFrame(peerId: string, shot: number): void {
    const key = `${shot}:${peerId}`;
    const count = this.frameRetries.get(key) ?? 0;
    if (count >= 2) return;
    this.frameRetries.set(key, count + 1);
    this.session?.requestFrame(shot);
  }

  private refreshProgress(shot: number): void {
    const bucket = this.frames.get(shot);
    const expected = this.captureOrder.length || this.state.peers.length;
    this.patch({
      received: bucket?.size ?? 0,
      expected,
    });
  }

  private expectedIds(): string[] {
    // Sắp theo `seq` do máy chủ cấp — thứ tự duy nhất giống nhau trên mọi máy.
    return [...this.roster].sort((a, b) => a.seq - b.seq).map((peer) => peer.id);
  }

  private async waitForFrames(shot: number): Promise<void> {
    const expected = this.captureOrder.length > 0 ? this.captureOrder : this.expectedIds();
    const deadline = Date.now() + FRAME_COLLECT_TIMEOUT_MS;
    let requested = false;

    while (Date.now() < deadline) {
      const bucket = this.frames.get(shot);
      if (bucket && expected.every((id) => bucket.has(id))) break;

      // Nửa thời gian chờ mà vẫn thiếu: xin từng khung cụ thể, có giới hạn
      // hai lần để một người offline không làm cả phòng spam vô hạn.
      if (!requested && Date.now() > deadline - FRAME_COLLECT_TIMEOUT_MS / 2) {
        requested = true;
        const bucket = this.frames.get(shot);
        for (const id of expected) {
          if (!bucket?.has(id)) this.requestMissingFrame(id, shot);
        }
      }
      await delay(120);
    }

    const bucket = this.frames.get(shot);
    const missing = expected
      .filter((id) => !bucket?.has(id))
      .map((id) => this.state.peers.find((peer) => peer.id === id)?.name ?? '');
    if (missing.length > 0) this.patch({ missing });
  }

  private awaitShot(shot: number): Promise<void> {
    return new Promise<void>((resolve) => {
      this.shotWaiters.set(shot, resolve);
      // Nếu vì lý do nào đó tín hiệu không tới, không để chủ phòng treo mãi.
      setTimeout(resolve, FRAME_COLLECT_TIMEOUT_MS + 8_000);
    });
  }

  private resolveShot(shot: number): void {
    const waiter = this.shotWaiters.get(shot);
    this.shotWaiters.delete(shot);
    waiter?.();
  }

  private startCountdown(targetAt: number): void {
    this.stopCountdown();
    const tick = (): void => {
      const remaining = Math.max(0, targetAt - this.signal.serverNow());
      const seconds = Math.ceil(remaining / 1000);
      if (seconds !== this.state.countdown) {
        if (seconds > 0 && seconds <= 3) playCountdownTick();
        this.patch({ countdown: seconds });
      }
      if (remaining <= 0) this.stopCountdown();
    };
    tick();
    this.countdownTimer = setInterval(tick, 90);
  }

  private stopCountdown(): void {
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.countdownTimer = null;
  }

  // ------------------------------------------------------------- compose

  private caption(people: number): string {
    return this.t('together.caption', {
      people: this.tp('unit.people', people),
      code: formatRoomCode(this.state.code ?? ''),
    });
  }

  private async compose(): Promise<void> {
    this.patch({ phase: 'composing' });
    const layout = getGroupLayout(this.state.layoutId);
    // Dùng thứ tự đã chốt, không phải danh sách người đang online: nếu ai đó
    // rời phòng trong lúc thu khung, bố cục vẫn giữ nguyên số chỗ.
    const order = this.captureOrder.length > 0 ? this.captureOrder : this.expectedIds();
    const labels = new Map(
      order.map((id) => [
        id,
        this.t('together.missingPerson', {
          name: this.roster.find((peer) => peer.id === id)?.name ?? id,
        }),
      ]),
    );
    // Phục hồi trước khi ghép: ưu tiên khung gốc, rồi khung cùng người ở lần
    // chụp khác, cuối cùng là ô có tên. Mọi máy chạy cùng một hàm thuần nên
    // kết quả phục hồi không bao giờ là nguồn gây lệch ảnh.
    const recovered = recoverShots({
      order,
      byShot: this.frames,
      shots: layout.shots,
      labels,
    });
    const shots = recovered.slots;

    const hasAny = shots.some((row) => row.some((slot) => slot !== null));
    if (!hasAny) throw new AppError('error.unknown');
    this.patch({
      recovery: {
        recovered: recovered.report.recovered.length,
        placeholders: recovered.report.missing.length,
      },
    });

    const caption = this.caption(order.length);
    // Mốc do chủ phòng chốt, nên mọi máy in cùng một ngày.
    const date = this.capturedAt > 0 ? this.capturedAt : Date.now();

    const result =
      this.state.mode === 'studio'
        ? await composeStudioPhoto({
            layoutId: this.state.layoutId,
            sceneId: this.state.sceneId,
            filterId: this.state.filterId,
            caption,
            date,
            locale: this.locale,
            harmonize: this.state.harmonize / 100,
            // Bố cục lấy từ đúng danh sách mà khung ngắm đang vẽ, nên ảnh ra
            // khớp với cái người dùng đã thấy trước khi bấm chụp.
            people: this.seatPlanFor(order).map<StudioPerson>((seat, index) => ({
              id: seat.id,
              x: seat.x,
              scale: seat.scale,
              auto: seat.auto,
              slot: shots[0]?.[index] ?? null,
            })),
            missing: recovered.report.missing,
          })
        : await composeGroupPhoto({
            layoutId: this.state.layoutId,
            filterId: this.state.filterId,
            caption,
            date,
            locale: this.locale,
            shots,
            missing: recovered.report.missing,
          });

    const blob = await canvasToBlob(result.canvas, 'image/jpeg', 0.94);
    this.releaseResult();
    this.resultCanvas = result.canvas;
    this.patch({
      phase: 'result',
      resultUrl: URL.createObjectURL(blob),
      resultBlob: blob,
      resultWidth: result.width,
      resultHeight: result.height,
    });

    // Báo hash nội dung **và** cấu trúc ảnh để các máy đối chiếu. Không gửi ảnh,
    // chỉ gửi dấu vân tay và vài con số mô tả bố cục — máy chủ vẫn không thấy ảnh.
    void canvasDigest(result.canvas).then((hash) => {
      const payload: VerificationPayload = {
        hash,
        participants: stringDigest(order.join('|')),
        participantsCount: order.length,
        slots: shots.length * order.length,
        missing: recovered.report.missing.length,
        recovered: recovered.report.recovered.length,
        layout: this.state.layoutId,
        mode: this.state.mode,
        date,
      };
      this.ownVerification = payload;
      // Một tin nhắn duy nhất đã gồm hash nội dung + số người + số ô + bố cục.
      // Không gửi thêm bản tin hash-only song song dễ gây hiểu nhầm.
      this.signal.send({ type: 'verification', ...payload });
      this.refreshConsensus();
    });
  }

  /**
   * Đối chiếu nhiều lớp, không dùng hash làm bằng chứng duy nhất.
   *
   * Hai máy có thể cùng băm một tấm ảnh sai nếu cả hai cùng thiếu một người,
   * hoặc cùng dùng một bố cục cũ. Vì vậy còn so cả danh sách người, số ô, bố
   * cục, mốc thời gian và mức độ thiếu khung.
   */
  private refreshConsensus(): void {
    const own = this.ownVerification;
    if (!own) return;
    let matching = 1;
    let total = 1;
    const mismatches: { name: string; reason: string }[] = [];

    for (const [peerId, other] of this.verifications) {
      if (peerId === this.state.selfId) continue;
      total += 1;
      const name = this.roster.find((peer) => peer.id === peerId)?.name ?? peerId;
      const reasons: string[] = [];
      if (other.hash !== own.hash) reasons.push(this.t('together.consensusContent'));
      if (other.participants !== own.participants || other.participantsCount !== own.participantsCount) {
        reasons.push(this.t('together.consensusPeople'));
      }
      if (other.layout !== own.layout || other.mode !== own.mode || other.date !== own.date) {
        reasons.push(this.t('together.consensusLayout'));
      }
      if (other.slots !== own.slots || other.missing !== own.missing || other.recovered !== own.recovered) {
        reasons.push(this.t('together.consensusFrames'));
      }
      if (reasons.length === 0) matching += 1;
      else mismatches.push({ name, reason: reasons.join(' · ') });
    }

    this.patch({
      consensus: {
        matching,
        total,
        complete: matching === total,
        participants: own.participantsCount,
        slots: own.slots,
        missing: own.missing,
        recovered: own.recovered,
        mismatches,
      },
    });
  }

  /**
   * Gửi lại khung của mình cho một người vừa báo thiếu.
   *
   * Chỉ gửi cho đúng người hỏi — không phát lại cho cả phòng, vì người khác đã
   * có khung đó rồi.
   */
  private resendFrame(shot: number, to: string): void {
    const bucket = this.frames.get(shot);
    // Ưu tiên khung của chính mình, nhưng nếu máy này đã nhận được khung của
    // người khác thì cũng có thể chuyển tiếp. Đây là cứu cánh khi chính người
    // gửi rớt mạng ngay sau khi gửi tới một máy trong phòng.
    const own = bucket?.get(this.state.selfId ?? '');
    const relay = own
      ? [own]
      : [...(bucket?.values() ?? [])].filter((frame) => frame.peerId !== to);
    for (const frame of relay) {
      void this.session?.sendFrameTo(to, frame.blob, {
        shot,
        width: frame.width,
        height: frame.height,
        ownerId: frame.peerId,
      });
    }
  }

  private thumbnail(): string | null {
    const canvas = this.resultCanvas;
    if (!canvas) return null;
    const width = 420;
    const scale = width / canvas.width;
    const small = document.createElement('canvas');
    small.width = width;
    small.height = Math.max(1, Math.round(canvas.height * scale));
    const ctx = small.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, small.width, small.height);
    return small.toDataURL('image/jpeg', 0.72);
  }

  private releaseResult(): void {
    if (this.state.resultUrl) URL.revokeObjectURL(this.state.resultUrl);
    if (this.resultCanvas) {
      this.resultCanvas.width = 0;
      this.resultCanvas.height = 0;
    }
    this.resultCanvas = null;
    if (this.state.resultUrl || this.state.resultBlob) {
      this.patch({ resultUrl: null, resultBlob: null, resultWidth: 0, resultHeight: 0 });
    }
  }

  /** Số người đã sẵn sàng — dùng cho dòng trạng thái trong phòng chờ. */
  get readyCount(): number {
    return this.state.peers.filter((peer) => peer.ready && peer.camera).length;
  }

  /** Chuỗi mã phòng dạng hiển thị. */
  get displayCode(): string {
    return this.state.code ? formatRoomCode(normalizeRoomCode(this.state.code)) : '';
  }

  /** Nhãn số người, theo ngôn ngữ đang chọn. */
  peopleLabel(count: number): string {
    return `${formatNumber(this.locale, count)}/${formatNumber(this.locale, MAX_PEERS)}`;
  }
}
