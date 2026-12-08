/**
 * Vào một phòng nhóm thật rồi chụp màn hình phòng chờ.
 * Dùng: node scripts/room-shot.mjs [baseUrl] [outputDir]
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:5173';
const outputDir = resolve(process.argv[3] ?? 'test-results/room');
await mkdir(outputDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  permissions: [],
});
await context.addInitScript(() => window.localStorage.setItem('snapora.locale', 'vi'));
const page = await context.newPage();
await page.goto(`${baseUrl}/together`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);

await page.getByLabel(/Tên của bạn|Your name/i).fill('Linh');
await page.getByRole('button', { name: /Tạo phòng|Create a room/i }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: resolve(outputDir, 'room-desktop-vi.png'), animations: 'disabled' });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
await page.screenshot({ path: resolve(outputDir, 'room-mobile-vi.png'), animations: 'disabled' });

console.log('wrote room screenshots');
await browser.close();
