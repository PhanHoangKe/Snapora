import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { useEnglish } from './helpers';

/**
 * Quét WCAG 2.2 AA bằng axe-core.
 * Chỉ báo lỗi mức serious/critical — các gợi ý "best practice" không chặn build.
 */
async function scan(page: import('@playwright/test').Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );

  if (blocking.length > 0) {
    console.log(
      `axe [${label}]:\n` +
        blocking
          .map(
            (v) =>
              `  ${v.id} (${v.impact}) — ${v.help}\n    ${v.nodes
                .slice(0, 3)
                .map((n) => n.target.join(' '))
                .join('\n    ')}`,
          )
          .join('\n'),
    );
  }

  expect(blocking, `Vi phạm accessibility nghiêm trọng trên ${label}`).toHaveLength(0);
}

test.beforeEach(async ({ page }) => {
  await useEnglish(page);
});

test('landing page không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(1200);
  await scan(page, 'landing');
});

test('booth không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
  await page.goto('/booth');
  await page.waitForTimeout(800);
  await scan(page, 'booth');
});

test('studio không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
  await page.goto('/studio');
  await page.waitForTimeout(800);
  await scan(page, 'studio');
});

test('memories không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
  await page.goto('/memories');
  await page.waitForTimeout(800);
  await scan(page, 'memories');
});

test('sảnh nhóm không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
  await page.goto('/together');
  await page.waitForTimeout(1000);
  await scan(page, 'together');
});

test('có thể điều hướng bằng bàn phím tới nút chụp', async ({ page }) => {
  await page.goto('/booth');
  await page.waitForTimeout(600);

  const start = page.getByRole('button', { name: /Start the camera/i });
  await start.focus();
  await expect(start).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /Upload a photo/i })).toBeFocused();
});

test('nút chụp có nhãn truy cập được', async ({ page }) => {
  await page.goto('/booth');
  await expect(page.getByRole('button', { name: 'Take a photo' })).toBeVisible();
});

test('bỏ qua điều hướng đưa focus vào nội dung chính', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: /Skip to content/i });
  await expect(skip).toBeFocused();
});
