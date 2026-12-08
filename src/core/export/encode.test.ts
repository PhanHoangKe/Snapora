import { describe, expect, it } from 'vitest';
import { getTemplate } from '../templates';
import { applyJpegDensity, buildFilename, computePrintInfo, formatBytes } from './encode';

describe('computePrintInfo', () => {
  it('báo đúng 300 DPI ở kích thước thiết kế', () => {
    const template = getTemplate('korean-four-cut');
    const info = computePrintInfo(template, template.width);
    expect(info).not.toBeNull();
    expect(info?.dpi).toBe(300);
    expect(info?.widthIn).toBe(2);
  });

  it('DPI tăng gấp đôi khi xuất gấp đôi kích thước', () => {
    const template = getTemplate('korean-four-cut');
    const info = computePrintInfo(template, template.width * 2);
    expect(info?.dpi).toBe(600);
  });

  it('trả về null khi template không có kích thước in', () => {
    const template = getTemplate('y2k-stack');
    expect(template.printSize).toBeNull();
    expect(computePrintInfo(template, 2000)).toBeNull();
  });
});

describe('buildFilename', () => {
  it('có đuôi tệp theo định dạng', () => {
    const template = getTemplate('polaroid');
    const date = new Date(2026, 11, 6, 9, 5);
    expect(buildFilename(template, 'jpeg', date)).toBe('snapora-polaroid-20261206-0905.jpg');
    expect(buildFilename(template, 'png', date)).toBe('snapora-polaroid-20261206-0905.png');
    expect(buildFilename(template, 'webp', date)).toBe('snapora-polaroid-20261206-0905.webp');
  });
});

describe('formatBytes', () => {
  it('chọn đơn vị phù hợp', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe('3.0 GB');
  });
});

function readBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe('applyJpegDensity', () => {
  function makeJpegHeader(): Uint8Array<ArrayBuffer> {
    // SOI + APP0/JFIF với density mặc định 72 dpi.
    const app0 = [
      0xff, 0xe0, 0x00, 0x10,
      0x4a, 0x46, 0x49, 0x46, 0x00,
      0x01, 0x01,
      0x00,
      0x00, 0x48,
      0x00, 0x48,
      0x00, 0x00,
    ];
    const tail = [0xff, 0xda, 0x00, 0x02, 0x00, 0x00];
    return new Uint8Array([0xff, 0xd8, ...app0, ...tail]);
  }

  it('ghi lại DPI vào JFIF header', async () => {
    const blob = new Blob([makeJpegHeader()], { type: 'image/jpeg' });
    const patched = await applyJpegDensity(blob, 300);
    const bytes = await readBytes(patched);
    expect(bytes[13]).toBe(1);
    expect((bytes[14] ?? 0) << 8 | (bytes[15] ?? 0)).toBe(300);
    expect((bytes[16] ?? 0) << 8 | (bytes[17] ?? 0)).toBe(300);
  });

  it('trả nguyên bản khi không phải JPEG', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 4]) as Uint8Array<ArrayBuffer>], {
      type: 'image/jpeg',
    });
    expect(await applyJpegDensity(blob, 300)).toBe(blob);
  });

  it('bỏ qua DPI không hợp lệ', async () => {
    const blob = new Blob([makeJpegHeader()], { type: 'image/jpeg' });
    expect(await applyJpegDensity(blob, 0)).toBe(blob);
    expect(await applyJpegDensity(blob, 5000)).toBe(blob);
  });
});
