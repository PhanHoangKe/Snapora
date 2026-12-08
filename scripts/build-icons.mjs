/**
 * Sinh icon PWA từ `public/favicon.svg`.
 *
 * Một nguồn duy nhất cho nhận diện: sửa SVG rồi chạy lại script này thay vì
 * xuất tay từng kích thước (dễ lệch màu và lệch góc bo).
 *
 * Dùng: node scripts/build-icons.mjs
 */
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const svg = await readFile(resolve('public/favicon.svg'), 'utf8');
const sizes = [192, 512];

const browser = await chromium.launch();
for (const size of sizes) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  const html = `<!doctype html><html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px">${svg.replace(
      'width="64" height="64"',
      `width="${size}" height="${size}"`,
    )}</div>
  </body></html>`;
  await page.setContent(html);
  const buffer = await page.locator('div').first().screenshot({ omitBackground: true });
  await writeFile(resolve(`public/icons/icon-${size}.png`), buffer);
  await page.close();
  console.log(`icon-${size}.png`);
}
await browser.close();
