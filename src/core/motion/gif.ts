/**
 * Bộ mã hoá GIF89a tối giản, chạy hoàn toàn trên thiết bị.
 *
 * Không thêm dependency: GIF cần đúng ba thứ — bảng màu 256 mục, LZW và các
 * extension khung hình. Viết trực tiếp giúp kiểm soát được số khung, độ trễ và
 * thứ tự frame — những thứ dễ lệch nhất khi dùng một thư viện tổng quát.
 *
 * Bảng màu là 6×6×6 + 40 mức xám, có dithering Bayer 4×4 rất nhẹ. Đây không
 * phải ảnh GIF tối ưu nhất, nhưng đầu ra giải mã được ở mọi trình duyệt và
 * không cần tải thêm mã hay mô hình.
 */

/** 216 màu lập phương + 40 mức xám. */
export const GIF_PALETTE: Uint8Array = (() => {
  const palette = new Uint8Array(256 * 3);
  let cursor = 0;
  for (let r = 0; r < 6; r += 1) {
    for (let g = 0; g < 6; g += 1) {
      for (let b = 0; b < 6; b += 1) {
        palette[cursor] = r * 51;
        palette[cursor + 1] = g * 51;
        palette[cursor + 2] = b * 51;
        cursor += 3;
      }
    }
  }
  for (let level = 0; level < 40; level += 1) {
    const value = Math.round((level / 39) * 255);
    palette[cursor] = value;
    palette[cursor + 1] = value;
    palette[cursor + 2] = value;
    cursor += 3;
  }
  return palette;
})();

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Đổi một điểm ảnh RGB sang chỉ số bảng màu. */
export function quantize(r: number, g: number, b: number, x: number, y: number): number {
  const dither = (((BAYER[(y % 4) * 4 + (x % 4)] as number) / 16) - 0.5) * 12;
  const rr = Math.max(0, Math.min(255, r + dither));
  const gg = Math.max(0, Math.min(255, g + dither));
  const bb = Math.max(0, Math.min(255, b + dither));
  const spread = Math.max(rr, gg, bb) - Math.min(rr, gg, bb);
  if (spread < 10) {
    return 216 + Math.round((((rr + gg + bb) / 3) / 255) * 39);
  }
  return (
    Math.round(rr / 51) * 36 + Math.round(gg / 51) * 6 + Math.round(bb / 51)
  );
}

class ByteWriter {
  private readonly bytes: number[] = [];

  byte(value: number): void {
    this.bytes.push(value & 0xff);
  }

  word(value: number): void {
    this.byte(value);
    this.byte(value >> 8);
  }

  ascii(value: string): void {
    for (let index = 0; index < value.length; index += 1) this.byte(value.charCodeAt(index));
  }

  bytesFrom(array: Uint8Array): void {
    for (const value of array) this.byte(value);
  }

  result(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** Nén một dãy chỉ số bằng LZW của GIF (min code size = 8). */
export function lzwEncode(indices: Uint8Array): Uint8Array {
  const out = new ByteWriter();
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let nextCode = endCode + 1;
  let codeSize = minCodeSize + 1;
  let dictionary = new Map<number, number>();

  let bitBuffer = 0;
  let bitCount = 0;
  const emit = (code: number): void => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.byte(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  const reset = (): void => {
    dictionary = new Map();
    nextCode = endCode + 1;
    codeSize = minCodeSize + 1;
    emit(clearCode);
  };

  reset();
  let prefix = indices[0] ?? -1;
  for (let index = 1; index < indices.length; index += 1) {
    const pixel = indices[index] as number;
    const key = (prefix << 8) | pixel;
    const found = dictionary.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dictionary.set(key, nextCode);
      nextCode += 1;
      // Khi mã tiếp theo chạm 2^codeSize, mã đó không còn nằm trong độ dài hiện
      // tại nữa. Tăng ngay tại đây; decoder GIF cũng tăng ở đúng mã này.
      if (nextCode >= 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      reset();
    }
    prefix = pixel;
  }
  if (prefix >= 0) emit(prefix);
  emit(endCode);
  if (bitCount > 0) out.byte(bitBuffer & 0xff);
  return out.result();
}

/** Tạo GIF từ các khung đã lượng tử hoá. */
export function buildGif(
  frames: readonly Uint8Array[],
  width: number,
  height: number,
  fps: number,
): Uint8Array {
  if (frames.length === 0 || width < 1 || height < 1) return new Uint8Array(0);
  const out = new ByteWriter();
  const delay = Math.max(2, Math.round(100 / Math.max(1, fps)));

  out.ascii('GIF89a');
  out.word(width);
  out.word(height);
  out.byte(0xf7); // global colour table, 256 mục
  out.byte(0);
  out.byte(0);
  out.bytesFrom(GIF_PALETTE);

  // Loop vô hạn — GIF Booth phải phát lại, không dừng ở vòng đầu.
  out.byte(0x21);
  out.byte(0xff);
  out.byte(0x0b);
  out.ascii('NETSCAPE2.0');
  out.byte(0x03);
  out.byte(0x01);
  out.word(0);
  out.byte(0);

  for (const frame of frames) {
    if (frame.length !== width * height) continue;
    out.byte(0x21);
    out.byte(0xf9);
    out.byte(0x04);
    out.byte(0x00);
    out.word(delay);
    out.byte(0x00);
    out.byte(0x00);

    out.byte(0x2c);
    out.word(0);
    out.word(0);
    out.word(width);
    out.word(height);
    out.byte(0x00);
    out.byte(0x08);

    const packed = lzwEncode(frame);
    for (let offset = 0; offset < packed.length; offset += 255) {
      const size = Math.min(255, packed.length - offset);
      out.byte(size);
      for (let index = 0; index < size; index += 1) out.byte(packed[offset + index] as number);
    }
    out.byte(0x00);
  }

  out.byte(0x3b);
  return out.result();
}

/** Đếm số khung bằng cách đi theo cấu trúc GIF, không tìm byte 0x2C bừa bãi. */
export function countGifFrames(bytes: Uint8Array): number {
  if (bytes.length < 14) return 0;
  const hasPalette = (bytes[10] as number) & 0x80;
  let cursor = 13 + (hasPalette ? 3 * (1 << (((bytes[10] as number) & 0x07) + 1)) : 0);
  let count = 0;

  const skipSubBlocks = (start: number): number => {
    let index = start;
    while (index < bytes.length) {
      const size = bytes[index] as number;
      if (size === 0) return index + 1;
      index += 1 + size;
    }
    return index;
  };

  while (cursor < bytes.length) {
    const marker = bytes[cursor];
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      cursor = skipSubBlocks(cursor + 2);
      continue;
    }
    if (marker === 0x2c) {
      count += 1;
      // marker (1) + descriptor (9) + LZW min code size (1) trước khối dữ liệu.
      cursor += 11;
      cursor = skipSubBlocks(cursor);
      continue;
    }
    break;
  }
  return count;
}

/** Mã hoá các canvas thành GIF. */
export function encodeGif(canvases: readonly HTMLCanvasElement[], fps: number): Blob {
  const width = canvases[0]?.width ?? 0;
  const height = canvases[0]?.height ?? 0;
  const frames: Uint8Array[] = [];
  for (const canvas of canvases) {
    if (canvas.width !== width || canvas.height !== height) continue;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const indices = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        indices[y * width + x] = quantize(
          pixels[offset] as number,
          pixels[offset + 1] as number,
          pixels[offset + 2] as number,
          x,
          y,
        );
      }
    }
    frames.push(indices);
  }
  const bytes = buildGif(frames, width, height, fps);
  // Một số bản TypeScript khai báo Uint8Array với buffer có thể là SharedArrayBuffer,
  // trong khi Blob chỉ nhận ArrayBuffer. Sao chép vào buffer riêng để vừa đúng kiểu,
  // vừa chắc chắn Blob không bị thay đổi nếu mảng gốc tái sử dụng sau này.
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Blob([copy.buffer as ArrayBuffer], { type: 'image/gif' });
}
