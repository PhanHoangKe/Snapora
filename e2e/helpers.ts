import type { BrowserContext, Page } from '@playwright/test';

/** Đọc kích thước thật của ảnh JPEG/PNG từ header nhị phân. */
export function readImageSize(buffer: Buffer): { width: number; height: number; type: string } {
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50) {
    return {
      type: 'png',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset < buffer.length - 9) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1] ?? 0;
      const length = buffer.readUInt16BE(offset + 2);
      // SOF0..SOF15, bỏ qua các marker không phải khung ảnh.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return {
          type: 'jpeg',
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + length;
    }
  }

  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { type: 'webp', width: 0, height: 0 };
  }

  return { type: 'unknown', width: 0, height: 0 };
}

/** Bề rộng tài liệu vượt quá khung nhìn hay không. */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
}

/**
 * Ép ngôn ngữ giao diện trước khi ứng dụng khởi động.
 *
 * Snapora mặc định là tiếng Việt và **không** suy ra ngôn ngữ từ trình duyệt, nên
 * các bài kiểm thử dùng chữ tiếng Anh phải đặt lựa chọn này từ trước. Bài kiểm
 * thử riêng cho i18n sẽ kiểm tra chính mặc định tiếng Việt.
 */
export async function useLocale(
  target: Page | BrowserContext,
  locale: 'vi' | 'en',
): Promise<void> {
  await target.addInitScript((value) => {
    try {
      window.localStorage.setItem('snapora.locale', value);
    } catch {
      // about:blank không có localStorage — bỏ qua.
    }
  }, locale);
}

export async function useEnglish(target: Page | BrowserContext): Promise<void> {
  await useLocale(target, 'en');
}
