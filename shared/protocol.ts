/**
 * Giao thức phòng chụp nhóm — dùng chung cho client và signaling server.
 *
 * Tệp này cố tình không import gì để server có thể chạy trực tiếp bằng Node mà
 * không cần bước build, và để client không kéo theo mã phía server.
 */

/** Số người tối đa trong một phòng. */
export const MAX_PEERS = 5;

/** Số ký tự của mã phòng (không tính dấu gạch nối khi hiển thị). */
export const ROOM_CODE_LENGTH = 8;

/** Phòng tự đóng sau khoảng thời gian này kể từ lần hoạt động cuối. */
export const ROOM_IDLE_MS = 30 * 60 * 1000;

/** Thời gian tối đa một phòng tồn tại, kể cả khi vẫn có người. */
export const ROOM_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/**
 * Sau khi mất kết nối, chỗ trong phòng được giữ bao lâu để người đó quay lại.
 *
 * Không có khoảng này thì `resume` không bao giờ thành công: máy chủ xoá người
 * ngay khi socket đóng, nên token còn đó mà chỗ đã mất. Đủ dài cho một lần rớt
 * Wi-Fi, đủ ngắn để không giữ chỗ của người đã bỏ đi.
 */
export const RESUME_GRACE_MS = 25_000;

/** Chờ tối đa bao lâu để thu khung hình của mọi người trước khi ghép ảnh. */
export const FRAME_COLLECT_TIMEOUT_MS = 12_000;

/** Số khung của chế độ dải ảnh nhóm. */
export const STRIP_SHOTS = 3;

export type PeerId = string;

/** Cách ghép ảnh nhóm. */
export type CaptureMode = 'panels' | 'studio';

/**
 * Chỗ đứng của một người trong ảnh studio, do chính người đó (hoặc chủ phòng)
 * chỉnh tay.
 *
 * Giá trị là **tuyệt đối** chứ không phải độ dời, nên hai bên nhận cùng một con
 * số là ra cùng một bố cục — không có chuyện cộng dồn lệch nhau. Nhờ vậy mọi
 * máy ghép ra cùng một tấm ảnh dù ai chỉnh trước ai chỉnh sau.
 */
export interface SeatAdjust {
  /** Vị trí ngang, 0..1 theo chiều rộng ảnh. */
  x: number;
  /** Hệ số phóng to/nhỏ so với chiều cao chuẩn hoá. */
  scale: number;
}

/** Giới hạn phóng: đủ để "đứng gần hơn", không đủ để làm biến dạng người. */
export const SEAT_MIN_SCALE = 0.75;
export const SEAT_MAX_SCALE = 1.35;

/**
 * Chuẩn hoá một chỗ đứng nhận từ mạng.
 *
 * Chạy ở **cả hai phía**: máy chủ dùng để chặn giá trị độc hại (NaN, vô cực,
 * toạ độ ngoài khung sẽ làm phép vẽ phát nổ), máy khách dùng để bảo đảm bản xem
 * trước và ảnh cuối nhận cùng một đầu vào.
 */
export function sanitizeSeat(value: unknown): SeatAdjust | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, scale } = value as { x?: unknown; scale?: unknown };
  if (typeof x !== 'number' || typeof scale !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(scale)) return null;
  return {
    x: Math.min(1, Math.max(0, x)),
    scale: Math.min(SEAT_MAX_SCALE, Math.max(SEAT_MIN_SCALE, scale)),
  };
}

/**
 * Mức hiệu chỉnh ánh sáng/màu của phòng, tính bằng phần trăm.
 *
 * 0 là tắt hẳn — ảnh giữ nguyên màu từng máy. Đây là lựa chọn có thật trong giao
 * diện, không phải tham số ẩn: người dùng có quyền thấy ảnh "chưa phối sáng".
 */
export const DEFAULT_HARMONIZE = 70;

/** Chuẩn hoá mức hiệu chỉnh nhận từ mạng về 0..100. */
export function sanitizeHarmonize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_HARMONIZE;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export interface PeerInfo {
  id: PeerId;
  name: string;
  host: boolean;
  camera: boolean;
  ready: boolean;
  /**
   * Đồng ý riêng cho lượt chụp này: cho phép khung hình của mình được gửi tới
   * những người khác trong phòng. Không được suy từ `ready` — người có thể đã
   * vào khung nhưng chưa muốn chia sẻ ảnh.
   */
  consent: boolean;
  /**
   * Thứ tự vào phòng do máy chủ cấp, bắt đầu từ 0 và tăng dần.
   *
   * Đây là **thứ tự duy nhất** được dùng để xếp các tấm trong ảnh nhóm. Không
   * dùng thứ tự mảng `peers` (phụ thuộc thứ tự tin nhắn tới) và không dùng
   * `joinedAt` (hai người có thể vào cùng một mili giây). Nhờ vậy mọi máy xếp
   * cùng một thứ tự, kể cả khi mất rồi vào lại giữa phiên.
   */
  seq: number;
}

/**
 * Bằng chứng rằng hai máy không chỉ ra ảnh cùng kích thước mà còn cùng nội dung,
 * cùng số người, cùng bố cục và cùng mức độ thiếu khung.
 *
 * `hash` vẫn cần thiết, nhưng không được coi là bằng chứng duy nhất: hai máy có
 * thể cùng băm một tấm ảnh sai nếu cả hai cùng thiếu một người.
 */
export interface VerificationPayload {
  /** Băm điểm ảnh ảnh thành phẩm. */
  hash: string;
  /** Băm danh sách id đã chốt, theo thứ tự chỗ ngồi. */
  participants: string;
  participantsCount: number;
  slots: number;
  missing: number;
  recovered: number;
  layout: string;
  mode: CaptureMode;
  date: number;
}

export type TogetherErrorCode =
  | 'room-full'
  | 'room-not-found'
  | 'room-closed'
  | 'invalid-code'
  | 'name-required'
  | 'bad-token'
  | 'not-host'
  | 'consent-required'
  | 'server-error';

export type SignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

/** Tin nhắn client gửi lên server. */
export type ClientMessage =
  | { type: 'create'; name: string }
  | { type: 'join'; roomId: string; name: string }
  | { type: 'resume'; roomId: string; peerId: PeerId; token: string }
  | { type: 'signal'; to: PeerId; data: SignalPayload }
  | { type: 'presence'; camera: boolean; ready: boolean }
  /** Đồng ý/ từ chối chia sẻ khung hình của chính mình trong lượt chụp sắp tới. */
  | { type: 'consent'; value: boolean }
  | {
      type: 'capture';
      targetAt: number;
      shot: number;
      total: number;
      filter: string;
      /** `panels` = ghép khung; `studio` = tách nền, ghép vào bối cảnh chung. */
      mode: CaptureMode;
      /** Bối cảnh studio, chỉ dùng khi `mode` là `studio`. */
      scene: string;
      /**
       * Bố cục dùng cho lượt chụp này.
       *
       * Phải đi kèm lệnh chụp chứ không chỉ nằm trong `setup`: nếu một tin nhắn
       * `setup` bị mất, người nhận vẫn ghép đúng bố cục. Chọn bố cục khác nhau
       * sẽ cho ra ảnh khác kích thước — đúng loại lỗi khó thấy nhất.
       */
      layout: string;
      /** Mức hiệu chỉnh ánh sáng, 0..100 — đi kèm lệnh chụp như `scene`/`layout`. */
      harmonize: number;
      capturedAt: number;
    }
  | ({ type: 'verification' } & VerificationPayload)
  /**
   * Chỉnh chỗ đứng của một người. `seat` là `null` nghĩa là trả về mặc định.
   *
   * Ai cũng chỉnh được chỗ của mình; chủ phòng chỉnh được chỗ của mọi người —
   * giống nhiếp ảnh viên sắp lại đội hình.
   */
  | { type: 'arrange'; target: PeerId; seat: SeatAdjust | null }
  /**
   * Chủ phòng công bố thiết lập của phòng: cách ghép, bối cảnh, bố cục.
   *
   * Có tin nhắn này để người khác thấy đúng thiết lập ngay khi chủ phòng đổi, và
   * để họ tải mô hình tách nền **trước** lúc bấm chụp thay vì đợi tới lúc đó.
   */
  | { type: 'setup'; mode: CaptureMode; scene: string; layout: string; harmonize: number }
  | { type: 'ping'; id: number; t0: number };

/** Tin nhắn server gửi xuống client. */
export type ServerMessage =
  | {
      type: 'welcome';
      selfId: PeerId;
      roomId: string;
      token: string;
      host: boolean;
      peers: PeerInfo[];
      /** Chỗ đứng đã chỉnh tay của từng người, để người vào sau thấy đúng bố cục. */
      seats: Record<PeerId, SeatAdjust>;
      serverTime: number;
      resumed: boolean;
    }
  | { type: 'peers'; peers: PeerInfo[] }
  | { type: 'peer-joined'; peer: PeerInfo }
  | { type: 'peer-left'; peerId: PeerId }
  | { type: 'signal'; from: PeerId; data: SignalPayload }
  | {
      type: 'capture';
      targetAt: number;
      shot: number;
      total: number;
      filter: string;
      mode: CaptureMode;
      scene: string;
      layout: string;
      harmonize: number;
      capturedAt: number;
      from: PeerId;
    }
  | ({ type: 'verification'; from: PeerId; name: string } & VerificationPayload)
  | { type: 'arrange'; from: PeerId; target: PeerId; seat: SeatAdjust | null }
  | { type: 'setup'; from: PeerId; mode: CaptureMode; scene: string; layout: string; harmonize: number }
  | { type: 'pong'; id: number; t0: number; serverTime: number }
  | { type: 'error'; code: TogetherErrorCode }
  | { type: 'closed'; code: TogetherErrorCode };

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

/** Chuẩn hoá mã phòng người dùng dán vào: bỏ khoảng trắng, gạch nối, viết hoa. */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

/** Dạng hiển thị XXXX-XXXX. */
export function formatRoomCode(code: string): string {
  const clean = normalizeRoomCode(code);
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

export function isValidRoomCode(code: string): boolean {
  const clean = normalizeRoomCode(code);
  if (clean.length !== ROOM_CODE_LENGTH) return false;
  for (const char of clean) {
    if (!CODE_ALPHABET.includes(char)) return false;
  }
  return true;
}

/** Lấy mã phòng từ một liên kết mời hoặc từ chính mã người dùng nhập. */
export function parseRoomInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed, 'https://snapora.local');
    const fromQuery = url.searchParams.get('room');
    if (fromQuery) return normalizeRoomCode(fromQuery);
  } catch {
    // Không phải URL — coi như mã phòng.
  }
  return normalizeRoomCode(trimmed);
}
