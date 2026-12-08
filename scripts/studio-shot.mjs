/**
 * Chụp từng tab của panel studio cùng hộp thoại xuất ảnh, sau khi nạp ảnh mẫu.
 * Dùng: node scripts/studio-shot.mjs [baseUrl] [outputDir]
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:5173';
const outputDir = resolve(process.argv[3] ?? 'test-results/studio');
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => window.localStorage.setItem('snapora.locale', 'vi'));
const page = await context.newPage();

await page.goto(`${baseUrl}/booth`, { waitUntil: 'networkidle' });
const input = page.locator('input[type="file"]').first();
await input.setInputFiles([
  resolve('public/demo/frame-01.jpg'),
  resolve('public/demo/frame-02.jpg'),
  resolve('public/demo/frame-03.jpg'),
  resolve('public/demo/frame-01.jpg'),
]);
await page.waitForTimeout(1200);

// Điều hướng trong ứng dụng để giữ nguyên store ảnh trong bộ nhớ.
await page.locator('a[href="/studio"]').first().click();
await page.waitForURL('**/studio');
await page.waitForLoadState('networkidle');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(900);
await page.screenshot({ path: resolve(outputDir, 'studio-full.png'), animations: 'disabled' });

const tabs = await page.getByRole('group', { name: /công cụ|tools/i }).getByRole('button').all();
console.log('tabs', tabs.length);
for (let i = 0; i < tabs.length; i++) {
  await tabs[i].click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: resolve(outputDir, `studio-tab-${i}.png`), animations: 'disabled' });
}

// Hộp thoại xuất ảnh
const exportButton = page.getByRole('button', { name: /xuất ảnh|export/i }).first();
if ((await exportButton.count()) && (await exportButton.isEnabled())) {
  await exportButton.click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: resolve(outputDir, 'studio-export.png'), animations: 'disabled' });
}

console.log('wrote studio screenshots');
await browser.close();
