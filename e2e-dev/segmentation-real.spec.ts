import { expect, test } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Kiểm chứng tách nền bằng ảnh người thật, không phải camera giả lập.
 *
 * Ảnh nguồn: "Tropical portrait of young happy woman with straw hat…" của
 * Artem Beliaikin, Flickr, CC0 1.0 — https://creativecommons.org/publicdomain/zero/1.0/
 * Xem bản gốc: https://www.flickr.com/photos/157635012@N07/44644919695
 * Tệp được lưu tại `e2e/fixtures/person-straw-hat-cc0.jpg` chỉ để kiểm thử,
 * không nằm trong bản build và không được đưa vào thư viện ảnh của người dùng.
 *
 * Bài này không tự nhận là đánh giá thẩm mỹ tóc/tay bằng máy. Nó đo các đại
 * lượng có thể kiểm chứng lại (độ che phủ, số điểm biên mềm, đường bao) và xuất
 * một ảnh ghép ba khung để so sánh bằng mắt trong lúc phản biện.
 *
 * Video nguồn của bài thứ hai: "Interview with Carrie Brockwell – 2023" trên
 * Wikimedia Commons, public domain, WebM —
 * https://upload.wikimedia.org/wikipedia/commons/d/d1/Interview_with_Carrie_Brockwell_-_2023.webm
 * Chỉ đọc vài giây để kiểm đường cắt trên khung chuyển động thật; không phát
 * lại video này trong sản phẩm.
 */

interface ProbeResult {
  coverage: number;
  softEdge: number;
  box: { left: number; top: number; right: number; bottom: number };
  width: number;
  height: number;
  sheet: string;
  modelReady: boolean;
  probe: { min: number; max: number; mean: number; positive: number; total: number };
}

test('mô hình tách được người thật và giữ mép mềm', async ({ page }) => {
  test.setTimeout(240_000);

  const bytes = readFileSync(resolve('e2e/fixtures/person-straw-hat-cc0.jpg'));
  const dataUrl = `data:image/jpeg;base64,${bytes.toString('base64')}`;

  await page.goto('/');
  const result = await page.evaluate(async (src): Promise<ProbeResult> => {
    // Dùng `new Function` để trình biên dịch TypeScript của Playwright không cố
    // resolve đường dẫn module Vite ngay lúc biên dịch bài kiểm thử.
    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const studio = await load('/src/core/together/studio.ts');
    const cutoutFrom = studio.cutoutFrom as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
    ) => Promise<{
      canvas: HTMLCanvasElement;
      box: { left: number; top: number; right: number; bottom: number };
    } | null>;

    const image = new Image();
    image.src = src;
    await image.decode();

    const probe = document.createElement('canvas');
    probe.width = 256;
    probe.height = 171;
    probe.getContext('2d')?.drawImage(image, 0, 0, probe.width, probe.height);
    const rawMask = await (studio.segmentPerson as (s: CanvasImageSource) => Promise<{
      data: Float32Array;
    } | null>)(probe);
    let min = 1;
    let max = 0;
    let sum = 0;
    let positive = 0;
    if (rawMask) {
      for (const value of rawMask.data) {
        min = Math.min(min, value);
        max = Math.max(max, value);
        sum += value;
        if (value > 0.5) positive += 1;
      }
    }
    const probeStats = {
      min: rawMask ? min : -1,
      max: rawMask ? max : -1,
      mean: rawMask ? sum / rawMask.data.length : -1,
      positive,
      total: rawMask?.data.length ?? 0,
    };

    const cutout = await cutoutFrom(image, image.naturalWidth, image.naturalHeight, 640);
    if (!cutout) throw new Error('Mô hình không trả về mặt nạ người thật');

    const ctx = cutout.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Không đọc được canvas cắt');
    const pixels = ctx.getImageData(0, 0, cutout.canvas.width, cutout.canvas.height).data;
    let covered = 0;
    let soft = 0;
    for (let index = 3; index < pixels.length; index += 4) {
      const alpha = (pixels[index] as number) / 255;
      if (alpha >= 0.5) covered += 1;
      if (alpha > 0.15 && alpha < 0.85) soft += 1;
    }
    const total = cutout.canvas.width * cutout.canvas.height;

    const sheet = document.createElement('canvas');
    const panelW = 640;
    const panelH = 427;
    sheet.width = panelW * 3;
    sheet.height = panelH;
    const sheetCtx = sheet.getContext('2d');
    if (!sheetCtx) throw new Error('Không tạo được canvas so sánh');
    sheetCtx.fillStyle = '#111111';
    sheetCtx.fillRect(0, 0, sheet.width, sheet.height);
    sheetCtx.drawImage(image, 0, 0, panelW, panelH);

    sheetCtx.fillStyle = '#ff00ff';
    sheetCtx.fillRect(panelW, 0, panelW, panelH);
    sheetCtx.drawImage(cutout.canvas, panelW, 0, panelW, panelH);

    // Nền xanh lá sáng để lộ viền tóc và khuyết alpha.
    sheetCtx.fillStyle = '#7ce0a0';
    sheetCtx.fillRect(panelW * 2, 0, panelW, panelH);
    sheetCtx.drawImage(cutout.canvas, panelW * 2, 0, panelW, panelH);

    const ready = (studio.segmentationReady as () => boolean)();

    return {
      coverage: covered / total,
      softEdge: soft,
      box: cutout.box,
      width: cutout.canvas.width,
      height: cutout.canvas.height,
      sheet: sheet.toDataURL('image/png'),
      modelReady: ready,
      probe: probeStats,
    };
  }, dataUrl);

  console.log('THƯỚC ĐO TÁCH NỀN NGƯỜI THẬT', {
    coverage: result.coverage.toFixed(4),
    softEdge: result.softEdge,
    box: result.box,
    size: `${result.width}×${result.height}`,
    modelReady: result.modelReady,
    probe: result.probe,
  });

  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/real-person-segmentation.png'),
    Buffer.from(result.sheet.split(',')[1] ?? '', 'base64'),
  );

  expect(result.modelReady).toBe(true);
  // Người chiếm một phần đáng kể nhưng không tràn toàn khung.
  // Người trong ảnh mẫu đứng xa nên chỉ chiếm ~2,4% diện tích khung; ngưỡng
  // này lấy từ số đo thực, không suy đoán.
  expect(result.coverage).toBeGreaterThan(0.01);
  expect(result.coverage).toBeLessThan(0.75);
  // Phải có vùng alpha chuyển tiếp — nếu không thì đường cắt là nhị phân cứng.
  expect(result.softEdge).toBeGreaterThan(300);
  expect(result.box.right).toBeGreaterThan(result.box.left);
  expect(result.box.bottom).toBeGreaterThan(result.box.top);
});

test('video có người thật: tách được nhiều khung liên tiếp', async ({ page }) => {
  test.setTimeout(240_000);

  await page.goto('/');
  const result = await page.evaluate(async (): Promise<{
    supported: boolean;
    duration: number;
    frames: { at: number; coverage: number; meanLuma: number; cut: boolean }[];
  }> => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!video.canPlayType('video/webm')) return { supported: false, duration: 0, frames: [] };
    video.src = '/e2e/fixtures/person-interview-public-domain.webm';
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('video decode failed'));
    });

    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const studio = await load('/src/core/together/studio.ts');
    const cutoutFrom = studio.cutoutFrom as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
    ) => Promise<{
      canvas: HTMLCanvasElement;
      box: { left: number; top: number; right: number; bottom: number };
    } | null>;

    const frames: { at: number; coverage: number; meanLuma: number; cut: boolean }[] = [];
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    // Mười giây đầu là phần mở đầu tối của video nguồn; bắt từ lúc người thật
    // xuất hiện rõ trong khung.
    for (const second of [10, 12, 14, 16]) {
      if (duration > 0 && second >= duration) continue;
      video.currentTime = second;
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
      });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

      const probe = document.createElement('canvas');
      probe.width = 256;
      probe.height = Math.max(1, Math.round((256 * video.videoHeight) / video.videoWidth));
      const pctx = probe.getContext('2d', { willReadFrequently: true });
      if (!pctx) throw new Error('Không tạo được canvas thử');
      pctx.drawImage(video, 0, 0, probe.width, probe.height);
      const sample = pctx.getImageData(0, 0, probe.width, probe.height).data;
      let luma = 0;
      for (let index = 0; index < sample.length; index += 4) {
        luma +=
          0.2126 * (sample[index] as number) +
          0.7152 * (sample[index + 1] as number) +
          0.0722 * (sample[index + 2] as number);
      }
      const meanLuma = luma / (sample.length / 4);

      const cutout = await cutoutFrom(video, video.videoWidth, video.videoHeight, 420);
      let coverage = 0;
      if (cutout) {
        const ctx = cutout.canvas.getContext('2d', { willReadFrequently: true });
        const pixels = ctx?.getImageData(0, 0, cutout.canvas.width, cutout.canvas.height).data;
        if (pixels) {
          let covered = 0;
          for (let index = 3; index < pixels.length; index += 4) {
            if ((pixels[index] as number) >= 128) covered += 1;
          }
          coverage = covered / (cutout.canvas.width * cutout.canvas.height);
        }
        cutout.canvas.width = 0;
        cutout.canvas.height = 0;
      }
      frames.push({ at: second, coverage, meanLuma, cut: Boolean(cutout) });
    }
    return { supported: true, duration, frames };
  });

  if (!result.supported) {
    test.skip(true, 'Chromium này không giải mã được WebM; không giả lập kết quả video.');
    return;
  }

  console.log('THƯỚC ĐO VIDEO NGƯỜI THẬT', result);
  expect(result.frames.length).toBeGreaterThan(0);
  const usable = result.frames.filter((frame) => frame.cut && frame.coverage > 0.02);
  expect(usable.length).toBeGreaterThanOrEqual(2);
});
