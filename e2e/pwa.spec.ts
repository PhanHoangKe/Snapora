import { expect, test } from '@playwright/test';
import { readImageSize, useEnglish } from './helpers';

/**
 * PWA được kiểm chứng trên bản build production thật, không phải mô phỏng
 * service worker bằng tay. Sau khi shell đã nạp, tắt mạng ở cấp context rồi mới
 * chụp — nếu có tài nguyên nào chưa được cache, bài này sẽ lỗi chứ không "pass
 * giả" vì camera vẫn chạy.
 */
test.describe('Snapora PWA', () => {
  test.beforeEach(async ({ page }) => {
    await useEnglish(page);
  });

  test('cài được shell, mở lại khi offline và vẫn chụp/xuất ảnh', async ({ page, context }) => {
    test.slow();

    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect
      .poll(async () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true);

    // Lần đầu cài đặt, claim() cũng phát controllerchange — không được hiểu
    // nhầm thành "có bản cập nhật đang chờ" và hiện banner vô lý.
    await expect(page.getByText(/new version is ready/i)).toHaveCount(0);

    const cacheNames = await page.evaluate(() => caches.keys());
    expect(cacheNames.some((name) => name.startsWith('snapora-shell-'))).toBe(true);

    const manifest = await page.evaluate(async () => {
      const response = await fetch('/manifest.webmanifest');
      return (await response.json()) as { icons: { sizes: string }[] };
    });
    expect(manifest.icons.map((icon) => icon.sizes)).toContain('192x192');
    expect(manifest.icons.map((icon) => icon.sizes)).toContain('512x512');

    await context.setOffline(true);
    await page.goto('/booth');
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /Start the camera/i }).click();
    await expect(page.getByText('1920×1080')).toBeVisible({ timeout: 15_000 });
    for (let index = 0; index < 3; index += 1) {
      await page.getByRole('button', { name: /Timer/i }).click();
    }
    await page.getByRole('button', { name: 'Take a photo' }).click();
    await expect(page.getByText('4/4').first()).toBeVisible({ timeout: 60_000 });

    await page.getByRole('link', { name: /Continue to studio/i }).click();
    await expect(page).toHaveURL(/\/studio/);
    await page.getByRole('button', { name: 'Film', exact: true }).click();
    await page.getByRole('button', { name: /Cinema/ }).first().click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Export/ }).click();
    await page.getByRole('button', { name: /Download/i }).click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const file = Buffer.concat(chunks);
    const size = readImageSize(file);
    expect(size.type).toBe('jpeg');
    expect(size.width).toBe(600);
    expect(size.height).toBe(1840);

    await context.setOffline(false);
  });

  test('Together báo rõ khi offline thay vì treo ở màn hình chờ', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();

    await context.setOffline(true);
    await page.goto('/together');
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();
    await expect(page.getByText(/This device is offline/)).toBeVisible();

    await context.setOffline(false);
  });
});
