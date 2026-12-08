import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from '@playwright/test';
import type { ComposeReading } from './compose-harness';

/**
 * Đo xem bước hiệu chỉnh ánh sáng đang **làm gì** với từng người.
 *
 * Cùng nguồn, cùng bố cục, chỉ đổi độ mạnh hiệu chỉnh — nên mọi khác biệt về độ
 * sáng đo được đều do bước đó gây ra, không do phép xếp. Đây là cách kiểm tra
 * câu "kéo độ sáng trung bình về một giá trị" có đang làm cháy mặt hay không.
 */

const HARNESS = '/e2e-dev/compose-harness.ts';

function dataUrlOf(path: string, mime: string): string {
  return `data:${mime};base64,${readFileSync(resolve(path)).toString('base64')}`;
}

test('hiệu chỉnh ánh sáng: mạnh 0 và 1 cho ra ảnh khác nhau ở đâu', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');

  const sources = [
    { label: 'street', dataUrl: dataUrlOf('e2e/fixtures/person-street-cc0.jpg', 'image/jpeg') },
    { label: 'coffee', dataUrl: dataUrlOf('e2e/fixtures/person-coffee-cc0.jpg', 'image/jpeg') },
    { label: 'seated', dataUrl: dataUrlOf('e2e/fixtures/person-seated-cc0.jpg', 'image/jpeg') },
  ];

  mkdirSync(resolve('test-results'), { recursive: true });

  for (const strength of [0, 0.5, 1]) {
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
        return composeFromSources(payload.sources, 'seamless', payload.strength);
      },
      { harness: HARNESS, sources, strength },
    );
    writeFileSync(
      resolve(`test-results/harmonize-${String(strength).replace('.', '_')}.png`),
      Buffer.from(reading.image.split(',')[1] ?? '', 'base64'),
    );
    console.log(
      `h=${strength}: ${reading.people.map((p) => `${p.label} phủ ${p.coverage}`).join(' · ')}`,
    );
  }
});
