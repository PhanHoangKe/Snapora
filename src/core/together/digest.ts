/**
 * Dấu vân tay nội dung của một tấm ảnh đã ghép.
 *
 * Mục đích: trả lời câu hỏi "hai máy có ra **cùng một bức ảnh** không?" — câu
 * hỏi mà kích thước ảnh không trả lời được. Hai máy có thể cùng ra 2400×1500
 * nhưng một bên có người A ở ô của người B, hoặc một ô trắng vì thiếu khung.
 *
 * Hash được tính trên **điểm ảnh**, không phải trên tệp JPEG: bộ mã hoá JPEG
 * của mỗi trình duyệt có thể cho ra byte khác nhau từ cùng một bitmap, nên so
 * sánh tệp sẽ báo lệch giả.
 *
 * Đây là công cụ *kiểm chứng*, không phải bảo mật: nó không được gửi kèm ảnh và
 * không thay thế chữ ký số.
 */

/** Rút gọn mảng điểm ảnh để hash chạy nhanh trên ảnh lớn. */
function sampleStep(width: number, height: number): number {
  const pixels = width * height;
  // Khoảng 200 nghìn điểm là đủ để phát hiện lệch nội dung, kể cả lệch một ô.
  return Math.max(1, Math.floor(pixels / 200_000));
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

/** FNV-1a 64-bit, dùng khi không có Web Crypto (ngữ cảnh không bảo mật). */
function fnv1a(bytes: Uint8Array, step: number): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < bytes.length; index += step) {
    hash ^= BigInt(bytes[index] as number);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Băm một chuỗi ngắn (danh sách id đã chốt, bố cục...).
 *
 * Không dùng Web Crypto ở đây vì giá trị cần có ngay trong lúc ghép ảnh và chỉ
 * để đối chiếu, không để bảo mật. FNV-1a đủ để phát hiện khác biệt giữa hai
 * danh sách người.
 */
export function stringDigest(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const bytes = new TextEncoder().encode(value);
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

/**
 * Hash nội dung của canvas.
 *
 * Bỏ qua kênh alpha vì ảnh nhóm luôn đục; giữ ba kênh màu và lấy mẫu đều theo
 * bước cố định để hai máy cùng bitmap luôn ra cùng hash.
 */
export async function canvasDigest(canvas: HTMLCanvasElement): Promise<string> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 'unavailable';

  const { width, height } = canvas;
  if (width === 0 || height === 0) return 'empty';

  const data = ctx.getImageData(0, 0, width, height).data;
  const step = sampleStep(width, height) * 4;

  // Gom ba kênh màu thành một dải liền, bỏ alpha.
  const count = Math.ceil(data.length / step);
  const packed = new Uint8Array(count * 3);
  let cursor = 0;
  for (let index = 0; index < data.length; index += step) {
    packed[cursor] = data[index] as number;
    packed[cursor + 1] = data[index + 1] as number;
    packed[cursor + 2] = data[index + 2] as number;
    cursor += 3;
  }

  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      return toHex(await subtle.digest('SHA-256', packed));
    } catch {
      // Rơi xuống FNV nếu trình duyệt từ chối.
    }
  }
  return fnv1a(packed, 1);
}
