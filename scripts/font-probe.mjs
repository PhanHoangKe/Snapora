// Kiểm tra font thực tế đang render ký tự tiếng Việt (không đoán theo tên subset).
// So sánh bề rộng glyph giữa font đích và font dự phòng: nếu trùng khít nhau thì
// trình duyệt đã fallback, tức là font đích thiếu glyph.
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);

const result = await page.evaluate(async () => {
  const families = ['Fraunces Variable', 'Inter Variable', 'Roboto Mono'];
  const samples = ['ữ', 'ộ', 'ạ', 'Đ', 'ă', 'ố', 'ệ', 'Ư'];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const measure = (family, ch) => {
    ctx.font = `64px "${family}"`;
    return ctx.measureText(ch).width;
  };
  const out = {};
  for (const family of families) {
    const fallback = ctx.measureText.bind(ctx);
    void fallback;
    const rows = [];
    for (const ch of samples) {
      const own = measure(family, ch);
      const generic = (() => {
        ctx.font = '64px monospace';
        const mono = ctx.measureText(ch).width;
        ctx.font = '64px serif';
        const serif = ctx.measureText(ch).width;
        ctx.font = '64px sans-serif';
        const sans = ctx.measureText(ch).width;
        return { mono, serif, sans };
      })();
      const matchedFallback = Object.entries(generic).find(([, w]) => Math.abs(w - own) < 0.01);
      rows.push({ ch, width: Number(own.toFixed(2)), fallback: matchedFallback?.[0] ?? null });
    }
    out[family] = rows;
  }
  return out;
});

console.log(JSON.stringify(result, null, 2));
await browser.close();
