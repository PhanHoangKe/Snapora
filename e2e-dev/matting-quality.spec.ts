import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Đối chứng chất lượng cắt nền trên người thật: bản cũ (phóng mặt nạ 256 px +
 * làm mờ) so với bản hiện tại (lọc dẫn theo ảnh + khử nhiễm màu biên).
 *
 * Hai nguồn, vì mỗi nguồn nói lên một điều khác nhau:
 *
 * 1. **Ảnh tĩnh CC0** — "Tropical portrait of young happy woman with straw hat…"
 *    của Artem Beliaikin, CC0 1.0. Người trong ảnh đứng xa nên vùng người chỉ
 *    khoảng 231×280 px; đây là ca **nguồn thiếu chi tiết**, dùng để thấy giới
 *    hạn thật của phương pháp.
 * 2. **Khung hình video public domain** — "Interview with Carrie Brockwell –
 *    2023", Stephen Baker/DVIDS. Người ngồi gần camera, chi tiết tóc và tay
 *    nhiều hơn hẳn; đây là ca gần với ảnh buồng chụp.
 *
 * Cả hai đi qua đúng một bộ đo trong `matting-harness.ts`. Bài không tự kết
 * luận ảnh đẹp hay xấu — nó xuất ảnh ghép để người đọc nhìn, kèm hai con số
 * kiểm chứng lại được.
 */

const HARNESS = '/e2e-dev/matting-harness.ts';

interface Metrics {
  sharpness: number;
  sharpnessP95: number;
  fringe: number;
  bandPixels: number;
  covered: number;
  total: number;
}

interface Result {
  legacy: Metrics;
  current: Metrics;
  sheet: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
}

function report(label: string, result: Result): void {
  console.log(`ĐỐI CHỨNG CẮT NỀN — ${label}`, {
    nguon: `${result.sourceWidth}×${result.sourceHeight}`,
    ra: `${result.width}×${result.height}`,
    truoc: {
      sharpness: result.legacy.sharpness.toFixed(4),
      p95: result.legacy.sharpnessP95.toFixed(3),
      fringe: result.legacy.fringe.toFixed(2),
      band: result.legacy.bandPixels,
    },
    sau: {
      sharpness: result.current.sharpness.toFixed(4),
      p95: result.current.sharpnessP95.toFixed(3),
      fringe: result.current.fringe.toFixed(2),
      band: result.current.bandPixels,
    },
    coverage: `${(result.current.covered / result.current.total).toFixed(4)} / ${(
      result.legacy.covered / result.legacy.total
    ).toFixed(4)}`,
  });
}

test('ảnh tĩnh người thật: mép sạch hơn và không còn quầng màu phòng', async ({ page }) => {
  test.setTimeout(240_000);

  const bytes = readFileSync(resolve('e2e/fixtures/person-straw-hat-cc0.jpg'));
  const dataUrl = `data:image/jpeg;base64,${bytes.toString('base64')}`;

  await page.goto('/');
  const result = await page.evaluate(async (payload): Promise<Result> => {
    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const harness = await load(payload.harness);
    const compareCutouts = harness.compareCutouts as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
    ) => Promise<Result>;
    const cropAroundSubject = harness.cropAroundSubject as (
      source: CanvasImageSource,
      w: number,
      h: number,
      padding?: number,
    ) => Promise<HTMLCanvasElement>;

    const image = new Image();
    image.src = payload.src;
    await image.decode();
    const crop = await cropAroundSubject(image, image.naturalWidth, image.naturalHeight);
    return compareCutouts(crop, crop.width, crop.height, payload.target);
  }, { harness: HARNESS, src: dataUrl, target: 1000 });

  report('ảnh tĩnh CC0', result);
  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/matting-photo.png'),
    Buffer.from(result.sheet.split(',')[1] ?? '', 'base64'),
  );

  expect(result.current.covered / result.current.total).toBeGreaterThan(
    (result.legacy.covered / result.legacy.total) * 0.9,
  );
  // Khử nhiễm màu là phần thắng rõ nhất và không phụ thuộc độ phân giải nguồn.
  expect(result.current.fringe).toBeLessThan(result.legacy.fringe * 0.6);
  // Mép không được mềm hơn bản cũ, và lõi mép phải sắc hơn.
  expect(result.current.sharpness).toBeGreaterThanOrEqual(result.legacy.sharpness * 0.98);
  expect(result.current.sharpnessP95).toBeGreaterThan(result.legacy.sharpnessP95);
});

test('khung hình video người thật: chi tiết tóc nhiều hơn', async ({ page }) => {
  test.setTimeout(240_000);

  await page.goto('/');
  const result = await page.evaluate(async (payload): Promise<Result | null> => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!video.canPlayType('video/webm')) return null;
    video.src = payload.src;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('không giải mã được video'));
    });
    // Bỏ phần mở đầu tối; lấy lúc người thật đã rõ trong khung.
    video.currentTime = 14;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const harness = await load(payload.harness);
    const compareCutouts = harness.compareCutouts as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
    ) => Promise<Result>;
    const cropAroundSubject = harness.cropAroundSubject as (
      source: CanvasImageSource,
      w: number,
      h: number,
      padding?: number,
    ) => Promise<HTMLCanvasElement>;

    const crop = await cropAroundSubject(video, video.videoWidth, video.videoHeight);
    return compareCutouts(crop, crop.width, crop.height, payload.target);
  }, { harness: HARNESS, src: '/e2e/fixtures/person-interview-public-domain.webm', target: 1000 });

  if (!result) {
    test.skip(true, 'Chromium này không giải mã được WebM; không giả lập kết quả.');
    return;
  }

  report('khung video 14 s', result);
  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/matting-video.png'),
    Buffer.from(result.sheet.split(',')[1] ?? '', 'base64'),
  );

  expect(result.current.covered / result.current.total).toBeGreaterThan(
    (result.legacy.covered / result.legacy.total) * 0.85,
  );
  expect(result.current.fringe).toBeLessThan(result.legacy.fringe * 0.7);
  // Dải biên hẹp lại: cùng một đoạn chuyển tiếp nhưng trải trên ít điểm hơn.
  expect(result.current.bandPixels).toBeLessThan(result.legacy.bandPixels * 0.9);
});

test('thời gian cắt nền ở hai cấp chất lượng', async ({ page }) => {
  test.setTimeout(240_000);

  await page.goto('/');
  const result = await page.evaluate(async (payload): Promise<{ preview: number[]; final: number[] } | null> => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!video.canPlayType('video/webm')) return null;
    video.src = payload.src;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('không giải mã được video'));
    });
    video.currentTime = 14;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const studio = await load('/src/core/together/studio.ts');
    const cutoutFrom = studio.cutoutFrom as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
      options?: { harmonize?: number; quality?: 'preview' | 'final' },
    ) => Promise<{ canvas: HTMLCanvasElement } | null>;
    const segmentation = await load('/src/core/together/segmentation.ts');
    const warm = segmentation.warmSegmentation as () => Promise<boolean>;
    if (!(await warm())) throw new Error('mô hình tách nền không nạp được');

    const run = async (target: number, quality: 'preview' | 'final', rounds: number) => {
      const times: number[] = [];
      for (let round = 0; round < rounds; round += 1) {
        const started = performance.now();
        const cutout = await cutoutFrom(video, video.videoWidth, video.videoHeight, target, {
          harmonize: 0.7,
          quality,
        });
        times.push(performance.now() - started);
        if (cutout) {
          cutout.canvas.width = 0;
          cutout.canvas.height = 0;
        }
      }
      times.sort((a, b) => a - b);
      return times;
    };

    // Khung ngắm ~525 px; ảnh cuối ~1417 px (người trong tấm 2400×1500).
    return { preview: await run(525, 'preview', 5), final: await run(1417, 'final', 3) };
  }, { src: '/e2e/fixtures/person-interview-public-domain.webm' });

  if (!result) {
    test.skip(true, 'Chromium này không giải mã được WebM; không đo được.');
    return;
  }

  const median = (values: number[]) => values[Math.floor(values.length / 2)] ?? 0;
  console.log('THỜI GIAN CẮT NỀN (ms, một người)', {
    'khung ngắm 525px': result.preview.map((value) => value.toFixed(0)).join(' / '),
    'ảnh cuối 1417px': result.final.map((value) => value.toFixed(0)).join(' / '),
    medianPreview: median(result.preview).toFixed(0),
    medianFinal: median(result.final).toFixed(0),
  });

  expect(median(result.preview)).toBeGreaterThan(0);
  expect(median(result.final)).toBeGreaterThan(0);
});

test('phối sáng: 0 % và 70 % trên cùng một bối cảnh', async ({ page }) => {
  test.setTimeout(240_000);

  await page.goto('/');
  const result = await page.evaluate(async (payload): Promise<{
    lumaOff: number;
    lumaOn: number;
    sheet: string;
  } | null> => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!video.canPlayType('video/webm')) return null;
    video.src = payload.src;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('không giải mã được video'));
    });
    video.currentTime = 14;
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const load = new Function('path', 'return import(path)') as (
      path: string,
    ) => Promise<Record<string, unknown>>;
    const studio = await load('/src/core/together/studio.ts');
    const harness = await load('/e2e-dev/matting-harness.ts');

    const cropAroundSubject = harness.cropAroundSubject as (
      source: CanvasImageSource,
      w: number,
      h: number,
    ) => Promise<HTMLCanvasElement>;
    const cutoutFrom = studio.cutoutFrom as (
      source: CanvasImageSource,
      w: number,
      h: number,
      target: number,
      options?: { harmonize?: number; quality?: 'preview' | 'final' },
    ) => Promise<{ canvas: HTMLCanvasElement; box: { left: number; top: number; right: number; bottom: number } } | null>;
    const paintSceneBackdrop = studio.paintSceneBackdrop as (
      ctx: CanvasRenderingContext2D,
      scene: unknown,
      w: number,
      h: number,
    ) => void;
    const getStudioScene = studio.getStudioScene as (id: string) => unknown;

    const crop = await cropAroundSubject(video, video.videoWidth, video.videoHeight);
    const target = 700;
    const scene = getStudioScene('seamless');

    const off = await cutoutFrom(crop, crop.width, crop.height, target, { harmonize: 0 });
    const on = await cutoutFrom(crop, crop.width, crop.height, target, { harmonize: 0.7 });
    if (!off || !on) throw new Error('không cắt được người');

    const panelW = 700;
    const panelH = 700;
    const sheet = document.createElement('canvas');
    sheet.width = panelW * 2;
    sheet.height = panelH;
    const sheetCtx = sheet.getContext('2d');
    if (!sheetCtx) throw new Error('không tạo được canvas so sánh');

    const lumaOf = (canvas: HTMLCanvasElement): number => {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const data = ctx?.getImageData(0, 0, canvas.width, canvas.height).data;
      if (!data) return 0;
      let sum = 0;
      let count = 0;
      for (let index = 0; index < data.length; index += 4) {
        if ((data[index + 3] as number) < 200) continue;
        sum +=
          0.2126 * (data[index] as number) +
          0.7152 * (data[index + 1] as number) +
          0.0722 * (data[index + 2] as number);
        count += 1;
      }
      return count > 0 ? sum / count / 255 : 0;
    };

    for (const [panel, cutout] of [
      [0, off],
      [1, on],
    ] as const) {
      const ctx = document.createElement('canvas');
      ctx.width = panelW;
      ctx.height = panelH;
      const c = ctx.getContext('2d');
      if (!c) throw new Error('không tạo được panel');
      paintSceneBackdrop(c, scene, panelW, panelH);
      const baseline = panelH * 0.88;
      const scale = (panelH * 0.72) / (cutout.box.bottom - cutout.box.top);
      const dx = panelW / 2 - ((cutout.box.left + cutout.box.right) / 2) * scale;
      const dy = baseline - cutout.box.bottom * scale;
      c.drawImage(cutout.canvas, dx, dy, cutout.canvas.width * scale, cutout.canvas.height * scale);
      sheetCtx.drawImage(ctx, panel * panelW, 0);
    }

    return { lumaOff: lumaOf(off.canvas), lumaOn: lumaOf(on.canvas), sheet: sheet.toDataURL('image/png') };
  }, { src: '/e2e/fixtures/person-interview-public-domain.webm' });

  if (!result) {
    test.skip(true, 'Chromium này không giải mã được WebM; không đo được.');
    return;
  }

  console.log('PHỐI SÁNG', {
    'độ sáng người 0%': result.lumaOff.toFixed(4),
    'độ sáng người 70%': result.lumaOn.toFixed(4),
  });

  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/harmonize-scene.png'),
    Buffer.from(result.sheet.split(',')[1] ?? '', 'base64'),
  );

  // Bối cảnh `seamless` tối; người trong video sáng. Phối sáng phải kéo họ tối
  // lại, nhưng không được lật ngược chiều.
  expect(result.lumaOn).toBeLessThan(result.lumaOff);
  expect(result.lumaOn).toBeGreaterThan(result.lumaOff * 0.4);
});
