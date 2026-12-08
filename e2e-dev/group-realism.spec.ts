import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Nhất quán ánh sáng giữa hai người thật ở hai điều kiện sáng khác nhau.
 *
 * Bài này là bước gần nhất với câu hỏi quyết định của sản phẩm mà dữ liệu công
 * khai cho phép: hai người thật, hai nguồn sáng thật khác nhau, ghép vào cùng
 * một bối cảnh studio. Nó **không** thay được bài kiểm chứng cuối (2–5 người
 * trong một cuộc gọi thật ở hai phòng thật) — xem `docs/QUALITY-REPORT.md`.
 *
 * Điều kiện để coi là đạt, và vì sao phải có cả ba:
 *
 * 1. Hai người **gần nhau hơn** về độ sáng và nhiệt độ màu sau khi hiệu chỉnh.
 * 2. Cả hai **đi về phía độ sáng của bối cảnh**, không phải về một giá trị
 *    chung nào đó. Chỉ kiểm tra (1) thì một phép kéo lệch đều cũng qua.
 * 3. Không ai bị kéo lệch quá xa — hiệu chỉnh là chỉnh ánh sáng, không phải
 *    thay màu da.
 */

interface Reading {
  label: string;
  luma: number;
  warmth: number;
  deviation: number;
  samples: number;
  touchesEdge: { top: boolean; bottom: boolean; left: boolean; right: boolean } | null;
}

interface Stage {
  people: Reading[];
  lumaSpread: number;
  warmthSpread: number;
}

interface GroupResult {
  targetLuma: number;
  off: Stage;
  on: Stage;
  sheet: string;
  composite: string;
  cellSize: number;
}

type GroupSource = { label: string; image: CanvasImageSource; width: number; height: number };

const HARNESS = '/e2e-dev/group-harness.ts';
const VIDEO = '/e2e/fixtures/person-interview-public-domain.webm';

function photoUrl(): string {
  return `data:image/jpeg;base64,${readFileSync(
    resolve('e2e/fixtures/person-straw-hat-cc0.jpg'),
  ).toString('base64')}`;
}

/** Chạy phép đo trong trang; `null` nghĩa là trình duyệt không giải mã được WebM. */
async function run(
  page: import('@playwright/test').Page,
  sceneId: string,
): Promise<GroupResult | null> {
  return page.evaluate(
    async (payload): Promise<GroupResult | null> => {
      const load = new Function('path', 'return import(path)') as (
        path: string,
      ) => Promise<Record<string, unknown>>;
      const harness = await load(payload.harness);
      const build = harness.fixtureSources as (options: {
        photoUrl: string;
        videoUrl: string;
      }) => Promise<GroupSource[] | null>;
      const evaluateGroup = harness.evaluateGroup as (
        sources: GroupSource[],
        scene: string,
      ) => Promise<GroupResult>;

      const sources = await build({ photoUrl: payload.photo, videoUrl: payload.video });
      if (!sources) return null;
      return evaluateGroup(sources, payload.scene);
    },
    { harness: HARNESS, photo: photoUrl(), video: VIDEO, scene: sceneId },
  );
}

function logResult(label: string, result: GroupResult): void {
  const { off, on, targetLuma } = result;
  console.log(label, {
    'đích độ sáng': targetLuma.toFixed(3),
    trước: off.people.map((p) => `${p.label}: luma ${p.luma.toFixed(3)}, ấm ${p.warmth.toFixed(3)}`),
    sau: on.people.map((p) => `${p.label}: luma ${p.luma.toFixed(3)}, ấm ${p.warmth.toFixed(3)}`),
    lumaSpread: `${off.lumaSpread.toFixed(3)} → ${on.lumaSpread.toFixed(3)}`,
    warmthSpread: `${off.warmthSpread.toFixed(3)} → ${on.warmthSpread.toFixed(3)}`,
    chamMep: on.people.map((p) => `${p.label}: ${JSON.stringify(p.touchesEdge)}`),
  });
}

test('hai người thật, hai nguồn sáng khác nhau: mức 0 % và 70 %', async ({ page }) => {
  test.setTimeout(420_000);

  await page.goto('/');
  const result = await run(page, 'seamless');
  if (!result) {
    test.skip(true, 'Chromium này không giải mã được WebM; không thay bằng ảnh giả.');
    return;
  }

  logResult('NHẤT QUÁN ÁNH SÁNG — HAI NGUỒN SÁNG', result);

  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/light-consistency.png'),
    Buffer.from(result.sheet.split(',')[1] ?? '', 'base64'),
  );
  writeFileSync(
    resolve('test-results/group-clipped-source.png'),
    Buffer.from(result.composite.split(',')[1] ?? '', 'base64'),
  );

  const { off, on, targetLuma } = result;

  // Cả hai người đều phải được đo; nếu một người không cắt được thì bài đo
  // không có quyền nói gì về ghép nhóm.
  expect(off.people).toHaveLength(2);
  for (const person of off.people) {
    expect(person.samples).toBeGreaterThan(64);
  }

  // (1) Khoảng cách giữa hai người phải thu lại ở cả hai chiều.
  expect(on.lumaSpread).toBeLessThan(off.lumaSpread);
  expect(on.warmthSpread).toBeLessThan(off.warmthSpread);

  // (2) Mỗi người phải đi về phía đích, và không vượt qua đích.
  for (const person of on.people) {
    const before = off.people.find((candidate) => candidate.label === person.label);
    expect(before).toBeDefined();
    if (!before) continue;
    expect(Math.abs(person.luma - targetLuma)).toBeLessThanOrEqual(
      Math.abs(before.luma - targetLuma) + 0.001,
    );
  }

  // (3) Không ai bị đổi sáng quá tay: hiệu chỉnh là chỉnh ánh sáng, không phải
  // thay ảnh. Quá 60 % là dấu hiệu phép kéo đang sai chứ không phải mạnh.
  for (const person of on.people) {
    const before = off.people.find((candidate) => candidate.label === person.label);
    if (!before || before.luma <= 0.02) continue;
    expect(Math.abs(person.luma - before.luma) / before.luma).toBeLessThan(0.6);
  }
});

test('hiệu chỉnh bám theo bối cảnh, không phải một bộ lọc cố định', async ({ page }) => {
  test.setTimeout(420_000);

  await page.goto('/');
  // `seamless` là phông than tối, `paper` là phông sáng. Cùng hai người, cùng
  // mức hiệu chỉnh — nếu ra cùng một kết quả thì phép chỉnh không hề phụ thuộc
  // bối cảnh, và đó chỉ là một bộ lọc trá hình.
  const dark = await run(page, 'seamless');
  const light = await run(page, 'paper');
  if (!dark || !light) {
    test.skip(true, 'Chromium này không giải mã được WebM; không thay bằng ảnh giả.');
    return;
  }

  const mean = (stage: Stage) =>
    stage.people.reduce((sum, person) => sum + person.luma, 0) / Math.max(stage.people.length, 1);

  const darkMean = mean(dark.on);
  const lightMean = mean(light.on);

  console.log('PHỤ THUỘC BỐI CẢNH', {
    'đích phông tối': dark.targetLuma.toFixed(3),
    'đích phông sáng': light.targetLuma.toFixed(3),
    'người trên phông tối': darkMean.toFixed(3),
    'người trên phông sáng': lightMean.toFixed(3),
  });

  mkdirSync(resolve('test-results'), { recursive: true });
  writeFileSync(
    resolve('test-results/light-consistency-paper.png'),
    Buffer.from(light.sheet.split(',')[1] ?? '', 'base64'),
  );

  // Đích của hai bối cảnh phải khác nhau — nếu bằng nhau thì bảng cảnh sai.
  expect(light.targetLuma).toBeGreaterThan(dark.targetLuma + 0.1);
  // Và người ghép lên phông sáng phải sáng hơn người ghép lên phông tối.
  expect(lightMean).toBeGreaterThan(darkMean + 0.02);
});
