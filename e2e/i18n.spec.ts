import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { horizontalOverflow } from './helpers';

/**
 * Kiểm thử hệ đa ngôn ngữ.
 *
 * Bốn điều bắt buộc phải đúng: mặc định là tiếng Việt **bất kể** ngôn ngữ trình
 * duyệt, chuyển ngôn ngữ không tải lại trang, lựa chọn được ghi nhớ cho lần sau,
 * và việc đổi ngôn ngữ không làm mất trạng thái camera đang chạy.
 *
 * Nút chuyển ngôn ngữ được chọn theo thuộc tính `lang` chứ không theo nhãn —
 * nhãn của chính nút cũng đổi theo ngôn ngữ, nên tìm theo nhãn sẽ tự vô hiệu
 * ngay sau khi bấm.
 */

const ROUTES = ['/', '/booth', '/studio', '/memories', '/together'];

const toEnglish = (page: Page) => page.locator('button[lang="en"]:visible').first();
const toVietnamese = (page: Page) => page.locator('button[lang="vi"]:visible').first();

test.describe('Đa ngôn ngữ', () => {
  test('mặc định là tiếng Việt dù trình duyệt dùng ngôn ngữ khác', async ({ page }) => {
    // Playwright mặc định chạy với en-US; Snapora phải bỏ qua điều đó.
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page.locator('html')).toHaveAttribute('data-locale', 'vi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Đời thường vẫn trôi');
    await expect(page).toHaveTitle(/Snapora/);

    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect((description ?? '').length).toBeGreaterThan(20);
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'vi_VN');
  });

  test('chuyển sang tiếng Anh ngay lập tức, không tải lại trang', async ({ page }) => {
    await page.goto('/');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toContainText('Đời thường vẫn trôi');

    // Đánh dấu tài liệu để phát hiện một lần tải lại ngoài ý muốn.
    await page.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
    });

    await toEnglish(page).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(heading).toContainText('Life happens');

    const survived = await page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload === true,
    );
    expect(survived).toBe(true);
  });

  test('ghi nhớ lựa chọn sau khi tải lại và đổi lại được', async ({ page }) => {
    await page.goto('/');
    await toEnglish(page).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Life happens');

    await toVietnamese(page).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Đời thường vẫn trôi');
  });

  test('đổi ngôn ngữ không làm mất luồng camera đang chạy', async ({ page }) => {
    await page.goto('/booth');
    await page.getByRole('button', { name: 'Bật camera' }).first().click();

    const streamId = () =>
      page
        .locator('video')
        .first()
        .evaluate((element) => {
          const stream = (element as HTMLVideoElement).srcObject as MediaStream | null;
          return stream ? stream.id : null;
        });

    await expect.poll(streamId, { timeout: 25_000 }).not.toBeNull();
    const before = await streamId();

    await toEnglish(page).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('button', { name: 'Take a photo' })).toBeVisible();

    const after = await streamId();
    expect(after).toBe(before);
  });

  test('không tràn ngang ở cả hai ngôn ngữ', async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForTimeout(600);
      expect(await horizontalOverflow(page), `tiếng Việt — ${route}`).toBeLessThanOrEqual(1);

      await toEnglish(page).click();
      await page.waitForTimeout(350);
      expect(await horizontalOverflow(page), `tiếng Anh — ${route}`).toBeLessThanOrEqual(1);
    }
  });

  test('nút chuyển ngôn ngữ có nhãn dịch và trạng thái đúng', async ({ page }) => {
    await page.goto('/');
    const viButton = toVietnamese(page);
    const enButton = toEnglish(page);

    await expect(viButton).toHaveAttribute('aria-pressed', 'true');
    await expect(enButton).toHaveAttribute('aria-pressed', 'false');
    await expect(enButton).toHaveAttribute('aria-label', /Chuyển sang tiếng Anh/);

    await enButton.click();
    await expect(toEnglish(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(toVietnamese(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(toVietnamese(page)).toHaveAttribute('aria-label', /Switch to Vietnamese/);
  });
});
