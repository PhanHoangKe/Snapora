/**
 * Truyền khung hình giữa các trình duyệt qua DataChannel.
 *
 * DataChannel không nhận gói lớn tuỳ ý: giới hạn thực tế của SCTP thấp hơn nhiều
 * so với ảnh JPEG. Vì vậy mỗi ảnh được cắt thành các mảnh 12 KB, mỗi mảnh mang
 * một tiêu đề nhị phân cố định 9 byte. Cách này giữ được thứ tự (kênh ordered),
 * không cần dựng lại JSON cho từng mảnh, và cho phép theo dõi tiến trình nhận.
 *
 * Phần thuần tuý (mã hoá/giải mã mảnh, lắp ghép) tách khỏi phần phụ thuộc
 * `RTCDataChannel` để kiểm thử được mà không cần trình duyệt thật.
 */

/** Kích thước mỗi mảnh. Dưới ngưỡng an toàn của mọi trình duyệt (16 KB). */
export const CHUNK_SIZE = 12 * 1024;

/** Giới hạn cứng cho một khung hình — chặn trường hợp gửi rác làm nghẽn bộ nhớ. */
export const MAX_FRAME_BYTES = 3 * 1024 * 1024;

const MAGIC = 0xf1;
const HEADER_BYTES = 9;

export interface FrameMeta {
  /** Số thứ tự chuyển, do bên gửi cấp. */
  transferId: number;
  /**
   * Người có ảnh trong khung này. Khác với bên gửi khi một máy chuyển tiếp khung
   * của người đã rớt mạng — nếu không có trường này, ảnh sẽ bị gán nhầm chủ.
   */
  ownerId?: string;
  /** Lần chụp thứ mấy trong phiên. */
  shot: number;
  width: number;
  height: number;
  bytes: number;
  mime: string;
  /** CRC32 của toàn bộ ảnh — dùng để phát hiện khung hỏng trước khi ghép. */
  crc: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

/**
 * CRC32 của một mảng byte.
 *
 * Chọn CRC32 thay vì SHA-256 vì đây là kiểm tra *toàn vẹn đường truyền*, không
 * phải bảo mật: nó chạy trên mỗi khung 2–3 MB và chỉ cần bắt lỗi cắt cụt hoặc
 * lắp sai mảnh. Hash mật mã dùng cho việc khác (đối chiếu ảnh thành phẩm).
 */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = (CRC_TABLE[(crc ^ (bytes[index] as number)) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Tin nhắn điều khiển dạng JSON, gửi trước các mảnh nhị phân. */
export type TransferControl =
  | { t: 'meta'; meta: FrameMeta }
  | { t: 'abort'; transferId: number }
  | { t: 'request'; shot: number };

export interface DecodedChunk {
  transferId: number;
  index: number;
  total: number;
  payload: Uint8Array;
}

/** Đóng gói một mảnh thành ArrayBuffer để gửi qua DataChannel. */
export function encodeChunk(
  transferId: number,
  index: number,
  total: number,
  payload: Uint8Array,
): ArrayBuffer {
  const buffer = new ArrayBuffer(HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer);
  view.setUint8(0, MAGIC);
  view.setUint32(1, transferId, true);
  view.setUint16(5, index, true);
  view.setUint16(7, total, true);
  new Uint8Array(buffer, HEADER_BYTES).set(payload);
  return buffer;
}

/** Đọc tiêu đề một mảnh. Trả về `null` nếu dữ liệu không đúng định dạng. */
export function decodeChunk(buffer: ArrayBuffer): DecodedChunk | null {
  if (buffer.byteLength <= HEADER_BYTES) return null;
  const view = new DataView(buffer);
  if (view.getUint8(0) !== MAGIC) return null;
  return {
    transferId: view.getUint32(1, true),
    index: view.getUint16(5, true),
    total: view.getUint16(7, true),
    payload: new Uint8Array(buffer, HEADER_BYTES),
  };
}

/** Số mảnh cần để gửi `bytes` byte. */
export function chunkCount(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / CHUNK_SIZE));
}

interface Incoming {
  meta: FrameMeta;
  buffer: Uint8Array<ArrayBuffer>;
  total: number;
  received: number;
  /** Đánh dấu mảnh đã nhận, để mảnh trùng không được đếm hai lần. */
  seen: Uint8Array;
}

/**
 * Lắp ghép các mảnh thành ảnh hoàn chỉnh.
 *
 * Giữ tối đa `limit` lượt chuyển đang dở: nếu một bên gửi lỗi giữa đường, dữ
 * liệu rác sẽ bị đẩy ra thay vì tích luỹ vô hạn.
 *
 * Ảnh chỉ được coi là hoàn chỉnh khi **đủ mảnh và CRC khớp**. Nếu chỉ đếm số
 * mảnh, một lần truyền bị cắt rồi nối lại có thể tạo ra tệp JPEG hỏng mà vẫn
 * "đủ mảnh" — và nó sẽ lặng lẽ đi vào ảnh nhóm như một tấm trắng.
 */
export class FrameReceiver {
  private readonly incoming = new Map<number, Incoming>();

  constructor(
    private readonly limit = 4,
    private readonly onCorrupt?: (transferId: number) => void,
  ) {}

  /** Bắt đầu nhận một lượt chuyển. Trả về `false` nếu metadata không hợp lệ. */
  expect(meta: FrameMeta): boolean {
    if (!Number.isFinite(meta.bytes) || meta.bytes <= 0 || meta.bytes > MAX_FRAME_BYTES) {
      return false;
    }
    if (this.incoming.size >= this.limit) {
      const oldest = this.incoming.keys().next();
      if (!oldest.done) this.incoming.delete(oldest.value);
    }
    this.incoming.set(meta.transferId, {
      meta,
      buffer: new Uint8Array(meta.bytes),
      total: 0,
      received: 0,
      seen: new Uint8Array(0),
    });
    return true;
  }

  /** Nhận một mảnh. Trả về ảnh hoàn chỉnh khi mảnh cuối cùng đã tới. */
  push(chunk: DecodedChunk): { meta: FrameMeta; blob: Blob } | null {
    const entry = this.incoming.get(chunk.transferId);
    if (!entry) return null;

    if (chunk.total <= 0 || chunk.index >= chunk.total) return null;
    if (entry.total === 0) {
      entry.total = chunk.total;
      entry.seen = new Uint8Array(chunk.total);
    }
    // Một lượt chuyển không thể đổi tổng số mảnh giữa đường.
    if (chunk.total !== entry.total) return null;

    const offset = chunk.index * CHUNK_SIZE;
    if (offset + chunk.payload.byteLength > entry.buffer.byteLength) return null;

    entry.buffer.set(chunk.payload, offset);
    if (entry.seen[chunk.index] === 0) {
      entry.seen[chunk.index] = 1;
      entry.received += 1;
    }

    if (entry.received < entry.total) return null;

    this.incoming.delete(chunk.transferId);
    if (crc32(entry.buffer) !== entry.meta.crc) {
      this.onCorrupt?.(chunk.transferId);
      return null;
    }

    const blob = new Blob([entry.buffer], { type: entry.meta.mime });
    return { meta: entry.meta, blob };
  }

  forget(transferId: number): void {
    this.incoming.delete(transferId);
  }

  reset(): void {
    this.incoming.clear();
  }

  get pending(): number {
    return this.incoming.size;
  }
}

/** Ngưỡng bộ đệm của DataChannel trước khi tạm dừng gửi. */
const BUFFER_HIGH = 512 * 1024;
const BUFFER_LOW = 128 * 1024;

function waitForDrain(channel: RTCDataChannel): Promise<void> {
  if (channel.bufferedAmount <= BUFFER_HIGH) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = (): void => {
      channel.removeEventListener('bufferedamountlow', done);
      resolve();
    };
    channel.bufferedAmountLowThreshold = BUFFER_LOW;
    channel.addEventListener('bufferedamountlow', done);
    // Lưới an toàn: nếu sự kiện không bao giờ tới, vẫn tiếp tục sau 3 giây.
    setTimeout(done, 3_000);
  });
}

/**
 * Gửi một ảnh qua DataChannel: metadata dạng JSON rồi tới các mảnh nhị phân.
 * Tôn trọng backpressure để không làm nghẽn kênh khi mạng yếu.
 *
 * CRC được tính ngay tại đây thay vì nhận từ bên gọi, để không có đường nào gửi
 * một khung mà không kèm dấu kiểm tra.
 */
export async function sendFrame(
  channel: RTCDataChannel,
  meta: FrameMeta,
  bytes: ArrayBuffer,
): Promise<void> {
  if (channel.readyState !== 'open') return;

  const view = new Uint8Array(bytes);
  const control: TransferControl = { t: 'meta', meta: { ...meta, crc: crc32(view) } };
  channel.send(JSON.stringify(control));

  const total = chunkCount(bytes.byteLength);
  for (let index = 0; index < total; index += 1) {
    const start = index * CHUNK_SIZE;
    const slice = view.subarray(start, Math.min(start + CHUNK_SIZE, view.byteLength));
    channel.send(encodeChunk(meta.transferId, index, total, slice));
    if (channel.bufferedAmount > BUFFER_HIGH) await waitForDrain(channel);
  }
}
