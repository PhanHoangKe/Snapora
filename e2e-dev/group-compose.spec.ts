import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { ComposeReading } from './compose-harness';

/**
 * Ảnh nhóm thật từ ba nguồn thật, dựng bằng chính bộ ghép của sản phẩm.
 *
 * Ba nguồn được chọn vì chúng khác nhau đúng ở những thứ làm ảnh nhóm sai:
 *
 * - `street` — nam, áo khoác tối, nền chợ bận rộn, nắng lạnh, khung ba phần tư.
 * - `coffee` — nữ, váy hoa văn, tường trát, nắng ấm chiếu ngang, khung ba phần tư.
 * - `interview` — nữ, tóc vàng, phông phẳng trong nhà, **chỉ đầu và ngực**.
 *
 * Nguồn thứ ba là ca thử thật của lỗi cũ: silhouette của cô ấy thấp hơn hai
 * người kia rất nhiều, nên bộ ghép cũ phóng cô ấy lên gấp ba và cắt ngang ngực.
 * Bài này kiểm chứng rằng bộ ghép mới **không** làm thế, và nếu không dựng được
 * ảnh đúng thì nó nói ra thay vì ghép bừa.
 */

const HARNESS = '/e2e-dev/compose-harness.ts';

function dataUrlOf(path: string, mime: string): string {
  return `data:${mime};base64,${readFileSync(resolve(path)).toString('base64')}`;
}

function save(name: string, image: string, preview?: string): void {
  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(resolve(`test-results/${name}.png`), Buffer.from(image.split(',')[1] ?? '', 'base64'));
  if (preview) {
    writeFileSync(resolve(`test-results/${name}-preview.png`), Buffer.from(preview.split(',')[1] ?? '', 'base64'));
  }
}

function report(title: string, reading: ComposeReading): void {
  const lines = [`\n${title}`, `khung chung: ${reading.plan.framing} (${reading.plan.coverage})`];
  for (const person of reading.people) {
    lines.push(
      `  ${person.label.padEnd(10)} ${person.framing.padEnd(8)} phủ ${person.coverage} ` +
        `đầu ${person.headHeight}×${person.headWidth}px (nguồn ${person.sourceHeadPx}px) ` +
        `cao/rộng ${(person.headHeight / Math.max(1, person.headWidth)).toFixed(2)} ` +
        `[đỉnh ${person.headTop} đáy ${person.bottom} thân ${person.bodyHeight} nhìn ${person.visibleHeight}]`,
    );
  }
  lines.push(`  đầu trên ảnh cuối: ${reading.drawnHeads.join(' / ')} px`);
  lines.push(`  đầu kế hoạch: ${Math.round(reading.plan.headHeight)} px · đáy ${Math.round(reading.plan.baseline)}`);
  lines.push(`  x: ${reading.plan.placements.map((p) => Math.round(p.x)).join(' / ')} · scale: ${reading.plan.placements.map((p) => p.scale.toFixed(3)).join(' / ')}`);
  for (const p of reading.plan.placements) {
    const person = reading.people.find((x) => x.label === p.id);
    const drawn = person ? Math.round((p.sourceHeight - person.headTop) * p.scale) : -1;
    lines.push(`  vẽ ${p.id.padEnd(10)} đỉnh ${Math.round(p.headTop)} cao ${drawn} ⇒ đáy ${Math.round(p.headTop + drawn)} (khung ${1500})`);
  }
  lines.push(`  sàn: ${reading.plan.floor ? 'có' : 'không'} · chặn: ${reading.plan.blockers.length}`);
  console.log(lines.join('\n'));
}

test('ba người thật, ba khung khác nhau: ảnh nhóm dựng được và đầu bằng nhau', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');

  const sources = [
    { label: 'street', dataUrl: dataUrlOf('e2e/fixtures/person-street-cc0.jpg', 'image/jpeg') },
    { label: 'coffee', dataUrl: dataUrlOf('e2e/fixtures/person-coffee-cc0.jpg', 'image/jpeg') },
    { label: 'seated', dataUrl: dataUrlOf('e2e/fixtures/person-seated-cc0.jpg', 'image/jpeg') },
  ];

  const reading = await page.evaluate(
    async (payload): Promise<ComposeReading> => {
      const load = new Function('path', 'return import(path)') as (
        path: string,
      ) => Promise<Record<string, unknown>>;
      const harness = await load(payload.harness);
      const composeFromSources = harness.composeFromSources as (
        sources: { label: string; dataUrl: string }[],
        sceneId: string,
        harmonize: number,
      ) => Promise<ComposeReading>;

      return composeFromSources(payload.sources, 'seamless', 0.7);
    },
    { harness: HARNESS, sources },
  );

  report('ẢNH NHÓM 3 NGƯỜI — bối cảnh seamless', reading);
  save('group-real-3', reading.image, reading.preview);

  // 1. Không ai bị chặn: ba nguồn này đều đủ dữ liệu để ghép.
  expect(reading.plan.blockers).toEqual([]);

  // 2. Khung chung là khung **chặt nhất**, không phải trung bình.
  const tightest = Math.min(...reading.people.map((person) => person.coverage));
  expect(reading.plan.coverage).toBeCloseTo(tightest, 3);

  // 3. Đầu ba người trên ảnh cuối phải xấp xỉ nhau — đây là điều kiện để ảnh
  //    đọc ra "ba người đứng cạnh nhau" thay vì "ba cái đầu cỡ khác nhau".
  const heads = reading.drawnHeads;
  const smallest = Math.min(...heads);
  const largest = Math.max(...heads);
  expect(largest / smallest).toBeLessThan(1.06);

  // 4. Không ai bị vẽ quá phần cơ thể có thật: bộ ghép chỉ được cắt bớt.
  for (const person of reading.people) {
    expect(person.headClipped).toBe(false);
  }
});

test('nguồn cận mặt không bị phóng to: so bản cũ và bản mới trên cùng dữ liệu', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');

  const reading = await page.evaluate(
    async (payload): Promise<ComposeReading & { legacyHeadRatio: number }> => {
      const load = new Function('path', 'return import(path)') as (
        path: string,
      ) => Promise<Record<string, unknown>>;
      const harness = await load(payload.harness);
      const frameFromVideo = harness.frameFromVideo as (url: string, at: number) => Promise<string>;
      const composeFromSources = harness.composeFromSources as (
        sources: { label: string; dataUrl: string }[],
        sceneId: string,
        harmonize: number,
      ) => Promise<ComposeReading>;

      const full = payload.full as { label: string; dataUrl: string };
      const video = payload.video as { label: string; dataUrl: string };
      const frame = await frameFromVideo(video.dataUrl, 14);
      const result = await composeFromSources(
        [full, { label: video.label, dataUrl: frame }],
        'seamless',
        0.7,
      );

      // Bản cũ chuẩn hoá theo **chiều cao silhouette nhìn thấy**, nên đầu của
      // người cận mặt bị phóng lên đúng bằng nghịch đảo tỉ lệ khung của họ:
      //   đầu_vẽ = đích / (7,4 · coverage)  ⇒  tỉ lệ = coverage_max / coverage_min.
      // Con số này là hệ số sai của bản cũ, đo trên chính hai nguồn này.
      const coverages = result.people.map((person) => person.coverage);
      const legacyHeadRatio = Math.max(...coverages) / Math.min(...coverages);

      return { ...result, legacyHeadRatio };
    },
    {
      harness: HARNESS,
      full: { label: 'coffee', dataUrl: dataUrlOf('e2e/fixtures/person-coffee-cc0.jpg', 'image/jpeg') },
      video: {
        label: 'interview',
        dataUrl: dataUrlOf('e2e/fixtures/person-interview-public-domain.webm', 'video/webm'),
      },
    },
  );

  report('ẢNH NHÓM 2 NGƯỜI — ba phần tư + cận mặt', reading);
  console.log(`  tỉ lệ silhouette (bản cũ sẽ phóng theo tỉ lệ này): ${reading.legacyHeadRatio.toFixed(2)}×`);
  save('group-real-2', reading.image, reading.preview);

  const heads = reading.drawnHeads;
  const ratio = Math.max(...heads) / Math.min(...heads);
  expect(ratio).toBeLessThan(1.06);
  // Bản cũ sẽ cho tỉ lệ bằng tỉ lệ silhouette — nghĩa là sai hơn 2 lần.
  expect(reading.legacyHeadRatio).toBeGreaterThan(1.8);
});
