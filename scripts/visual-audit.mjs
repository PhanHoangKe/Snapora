/**
 * Chụp ảnh giao diện thật để phản biện thị giác.
 *
 * Dùng: node scripts/visual-audit.mjs [baseUrl] [outputDir]
 * Mặc định: http://127.0.0.1:5173 và test-results/visual-audit.
 * Không chạy trong CI; đây là công cụ so sánh trước/sau, không phải test tự động.
 */

import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:5173';
const outputDir = resolve(process.argv[3] ?? 'test-results/visual-audit');
const routes = [
  ['landing', '/'],
  ['booth', '/booth'],
  ['studio', '/studio'],
  ['together', '/together'],
  ['memories', '/memories'],
];
const viewports = [
  ['desktop', { width: 1440, height: 900 }],
  ['tablet', { width: 834, height: 1112 }],
  ['mobile', { width: 390, height: 844 }],
];
const locales = ['vi', 'en'];

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch();

for (const [viewportName, viewport] of viewports) {
  for (const locale of locales) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    await context.addInitScript((value) => {
      window.localStorage.setItem('snapora.locale', value);
    }, locale);
    const page = await context.newPage();
    for (const [routeName, path] of routes) {
      await page.goto(`${baseUrl}${path}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      // Cuộn hết trang để IntersectionObserver bật hiệu ứng hiện dần; nếu không,
      // ảnh chụp sẽ ghi lại các khối còn ẩn và ta dễ kết luận sai là bố cục trống.
      await page.evaluate(async () => {
        const step = Math.round(window.innerHeight * 0.7);
        for (let y = 0; y < document.body.scrollHeight; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(700);
      const file = `${viewportName}-${locale}-${routeName}.png`;
      await page.screenshot({
        path: resolve(outputDir, file),
        fullPage: routeName === 'landing',
        animations: 'disabled',
      });
      console.log(file);
    }
    await context.close();
  }
}

await browser.close();
