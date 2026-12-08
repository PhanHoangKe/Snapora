/**
 * Kiểm chứng mã hoá/giải mã thật của Snapora Motion trên trình duyệt.
 *
 * Không dùng chính hàm đếm khung của bộ mã hoá làm bằng chứng duy nhất: GIF được
 * giải mã bằng ImageDecoder (WebCodecs) của Chromium, video được mở lại bằng
 * thẻ <video> rồi mới đọc pixel. Nếu trình duyệt không có codec, bài test bỏ qua
 * và nói rõ — không giả lập kết quả.
 */

import { expect, test } from '@playwright/test';

test('GIF: mã hoá rồi giải mã bằng bộ giải mã của trình duyệt', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const loader = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const gif = await loader('/src/core/motion/gif.ts');
    const encodeGif = gif['encodeGif'] as (
      canvases: HTMLCanvasElement[],
      fps: number,
    ) => Blob;
    const countGifFrames = gif['countGifFrames'] as (bytes: Uint8Array) => number;

    const colors: [number, number, number][] = [
      [220, 30, 30],
      [30, 200, 70],
      [40, 70, 220],
    ];
    const canvases = colors.map(([r, g, b]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không tạo được canvas');
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, 0, 48, 32);
      return canvas;
    });

    const blob = encodeGif(canvases, 8);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const parsed =
      String.fromCharCode(...bytes.subarray(0, 6)) +
      ':' +
      (bytes[6] as number) +
      'x' +
      (bytes[8] as number);

    // Bộ giải mã độc lập: ImageDecoder của WebCodecs, không phải mã của Snapora.
    let browserFrames = -1;
    let browserFirstPixel: [number, number, number] | null = null;
    let decoderAvailable = false;
    const Decoder = (globalThis as unknown as {
      ImageDecoder?: new (options: { data: Uint8Array; type: string }) => {
        completed: Promise<void>;
        decode: (options: { frameIndex: number }) => Promise<{ image: ImageBitmap }>;
        close: () => void;
      };
    }).ImageDecoder;

    if (Decoder) {
      decoderAvailable = true;
      const decoder = new Decoder({ data: bytes, type: 'image/gif' });
      await decoder.completed;
      // Chromium không暴露 frameCount trên track GIF. Đếm bằng cách giải mã từng
      // khung cho tới khi trình duyệt báo ngoài phạm vi — đây là bộ giải mã thật.
      let firstImage: ImageBitmap | null = null;
      for (let index = 0; index < 16; index += 1) {
        try {
          const { image } = await decoder.decode({ frameIndex: index });
          if (index === 0) firstImage = image;
          else image.close();
          browserFrames = index + 1;
        } catch {
          break;
        }
      }
      const { image } = firstImage
        ? { image: firstImage }
        : await decoder.decode({ frameIndex: 0 });
      const probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      const pctx = probe.getContext('2d');
      if (pctx) {
        pctx.drawImage(image, 0, 0, 1, 1);
        const pixel = pctx.getImageData(0, 0, 1, 1).data;
        browserFirstPixel = [pixel[0] as number, pixel[1] as number, pixel[2] as number];
      }
      image.close();
      decoder.close();
    }

    // Ngay cả khi không có ImageDecoder, <img> vẫn phải giải mã được khung đầu.
    const url = URL.createObjectURL(blob);
    const imageElement = new Image();
    imageElement.src = url;
    await imageElement.decode();
    const imageSize = [imageElement.naturalWidth, imageElement.naturalHeight];
    URL.revokeObjectURL(url);

    return {
      blobType: blob.type,
      byteLength: blob.size,
      parsed,
      ownCount: countGifFrames(bytes),
      decoderAvailable,
      browserFrames,
      browserFirstPixel,
      imageSize,
    };
  });

  expect(result.blobType).toBe('image/gif');
  expect(result.byteLength).toBeGreaterThan(100);
  expect(result.parsed).toBe('GIF89a:48x32');
  expect(result.imageSize).toEqual([48, 32]);
  expect(result.ownCount).toBe(3);
  if (result.decoderAvailable) {
    expect(result.browserFrames).toBe(3);
    // Màu đầu phải đỏ sau khi lượng tử hoá 6×6×6.
    expect(result.browserFirstPixel?.[0]).toBeGreaterThan(170);
    expect(result.browserFirstPixel?.[1]).toBeLessThan(90);
    expect(result.browserFirstPixel?.[2]).toBeLessThan(90);
  } else {
    console.log('Chromium không có ImageDecoder; chỉ kiểm chứng được khung đầu qua <img>.');
  }
});

test('video: MediaRecorder mã hoá rồi thẻ <video> phát lại được', async ({ page }) => {
  await page.goto('/');

  const result = await page.evaluate(async () => {
    const loader = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const videoModule = await loader('/src/core/motion/video.ts');
    const supported = videoModule['supportedVideoFormats'] as () => {
      mimeType: string;
      extension: string;
    }[];
    const encodeVideo = videoModule['encodeVideo'] as (
      canvases: HTMLCanvasElement[],
      fps: number,
      format: { mimeType: string; extension: string },
    ) => Promise<Blob | null>;

    const formats = supported();
    const empty = {
      supported: false,
      encoded: false,
      mime: '',
      bytes: 0,
      duration: 0,
      width: 0,
      height: 0,
      meanLuma: 0,
    };
    if (formats.length === 0) return empty;

    const canvases = [0, 1, 2, 3].map((index) => {
      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không tạo được canvas');
      ctx.fillStyle = index % 2 === 0 ? '#d6462b' : '#1f6f4a';
      ctx.fillRect(0, 0, 96, 64);
      return canvas;
    });

    const blob = await encodeVideo(canvases, 8, formats[0] as NonNullable<typeof formats[0]>);
    if (!blob) return { ...empty, supported: true, mime: formats[0]?.mimeType ?? '' };

    const url = URL.createObjectURL(blob);
    const element = document.createElement('video');
    element.muted = true;
    element.preload = 'auto';
    element.src = url;
    await new Promise<void>((resolve, reject) => {
      element.onloadedmetadata = () => resolve();
      element.onerror = () => reject(new Error('Không giải mã được video'));
    });
    element.currentTime = Math.min(0.12, Math.max(0, element.duration / 2));
    await new Promise<void>((resolve) => {
      element.onseeked = () => resolve();
    });
    const probe = document.createElement('canvas');
    probe.width = 16;
    probe.height = 16;
    const ctx = probe.getContext('2d');
    let meanLuma = 0;
    if (ctx) {
      ctx.drawImage(element, 0, 0, 16, 16);
      const pixels = ctx.getImageData(0, 0, 16, 16).data;
      let sum = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        sum +=
          0.2126 * (pixels[index] as number) +
          0.7152 * (pixels[index + 1] as number) +
          0.0722 * (pixels[index + 2] as number);
      }
      meanLuma = sum / (pixels.length / 4);
    }
    const result = {
      supported: true,
      encoded: true,
      mime: blob.type,
      bytes: blob.size,
      duration: element.duration,
      width: element.videoWidth,
      height: element.videoHeight,
      meanLuma,
    };
    URL.revokeObjectURL(url);
    return result;
  });

  if (!result.supported) {
    test.skip(true, 'Trình duyệt này không có codec video được hỗ trợ; không giả lập kết quả.');
    return;
  }

  expect(result.encoded).toBe(true);
  if (!result.encoded) return;
  expect(result.mime).toContain('video/');
  expect(result.bytes).toBeGreaterThan(0);
  expect(result.duration).toBeGreaterThan(0);
  expect(result.width).toBe(96);
  expect(result.height).toBe(64);
  expect(result.meanLuma).toBeGreaterThan(5);
});
