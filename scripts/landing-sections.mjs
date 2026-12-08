/**
 * Chụp từng khối của trang chủ ở độ phân giải đọc được.
 * Dùng: node scripts/landing-sections.mjs [baseUrl] [outputDir]
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:5173';
const outputDir = resolve(process.argv[3] ?? 'test-results/landing-sections');
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await context.addInitScript(() => window.localStorage.setItem('snapora.locale', 'vi'));
const page = await context.newPage();
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.evaluate(async () => {
  const step = Math.round(window.innerHeight * 0.6);
  for (let y = 0; y < document.body.scrollHeight; y += step) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 120));
  }
  window.scrollTo(0, 0);
});
await page.waitForTimeout(1200);

const sections = await page.locator('main > section, main > div').all();
let i = 0;
for (const s of sections) {
  const box = await s.boundingBox();
  if (!box || box.height < 40) continue;
  const name = `${String(i).padStart(2, '0')}-${Math.round(box.height)}.png`;
  await s.screenshot({ path: resolve(outputDir, name), animations: 'disabled' });
  console.log(name);
  i++;
}
await browser.close();
