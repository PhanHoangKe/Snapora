import { describe, expect, it } from 'vitest';
import { buildGif, countGifFrames, lzwEncode, quantize } from './gif';

/** Bộ giải mã LZW độc lập, viết riêng để không dùng lại giả định của bộ mã hoá. */
function lzwDecode(bytes: Uint8Array): Uint8Array {
  const clear = 256;
  const end = 257;
  let codeSize = 9;
  let next = 258;
  let dictionary: number[][] = Array.from({ length: 256 }, (_, index) => [index]);
  let bit = 0;
  const readCode = (): number => {
    let value = 0;
    for (let offset = 0; offset < codeSize; offset += 1) {
      const byte = bytes[(bit >> 3) as number] as number;
      value |= ((byte >> (bit & 7)) & 1) << offset;
      bit += 1;
    }
    return value;
  };

  const output: number[] = [];
  let previous: number[] | null = null;
  for (;;) {
    const code = readCode();
    if (code === end) break;
    if (code === clear) {
      codeSize = 9;
      next = 258;
      dictionary = Array.from({ length: 256 }, (_, index) => [index]);
      previous = null;
      continue;
    }
    const entry: number[] | null =
      code < dictionary.length
        ? (dictionary[code] as number[])
        : previous
          ? [...previous, previous[0] as number]
          : null;
    if (!entry) throw new Error(`invalid code ${code}`);
    output.push(...entry);
    if (previous) {
      dictionary[next] = [...previous, entry[0] as number];
      next += 1;
      // GIF dùng early change: decoder thêm entry chậm encoder một mã, nên đổi
      // độ dài mã ở 2^size - 1. Dùng cùng ngưỡng với encoder sẽ đọc lệch bit.
      if (next >= (1 << codeSize) - 1 && codeSize < 12) codeSize += 1;
    }
    previous = entry;
    if (bit + codeSize > bytes.length * 8) throw new Error('truncated');
  }
  return Uint8Array.from(output);
}

describe('GIF LZW', () => {
  it('giải mã lại đúng dãy chỉ số', () => {
    const source = new Uint8Array(600);
    for (let index = 0; index < source.length; index += 1) {
      source[index] = index < 300 ? index % 256 : (index * 7) % 256;
    }
    expect(lzwDecode(lzwEncode(source))).toEqual(source);
  });

  it('xử lý dãy lặp dài — trường hợp dễ lệch độ dài mã', () => {
    const source = new Uint8Array(4096).fill(7);
    expect(lzwDecode(lzwEncode(source))).toEqual(source);
  });
});

describe('bảng màu và cấu trúc GIF', () => {
  it('lượng tử hoá màu trung tính vào dải xám và nằm trong bảng 256 màu', () => {
    expect(quantize(128, 129, 127, 0, 0)).toBeGreaterThanOrEqual(216);
    expect(quantize(200, 40, 60, 3, 2)).toBeLessThan(216);
    expect(quantize(255, 0, 0, 1, 1)).toBeLessThan(256);
  });

  it('ghi đúng số khung và kích thước', () => {
    const width = 4;
    const height = 3;
    const frames = [
      new Uint8Array(width * height).fill(0),
      new Uint8Array(width * height).fill(200),
      new Uint8Array(width * height).fill(30),
    ];
    const gif = buildGif(frames, width, height, 10);
    expect(String.fromCharCode(...gif.subarray(0, 6))).toBe('GIF89a');
    expect(gif[6]! | (gif[7]! << 8)).toBe(width);
    expect(gif[8]! | (gif[9]! << 8)).toBe(height);
    expect(gif[gif.length - 1]).toBe(0x3b);
    expect(countGifFrames(gif)).toBe(3);
  });
});
