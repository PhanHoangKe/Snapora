import { expect, test } from '@playwright/test';
import { readImageSize, useEnglish } from './helpers';

test.describe('Booth → Studio → Export', () => {
  test.beforeEach(async ({ page }) => {
    await useEnglish(page);
  });

  test('chụp đủ bốn khung, chỉnh sửa và xuất ảnh đúng kích thước', async ({ page }) => {
    test.slow();

    await page.goto('/booth');

    // Trước khi bấm, camera phải tắt.
    await expect(page.getByText('The camera is off')).toBeVisible();

    await page.getByRole('button', { name: /Start the camera/i }).click();
    await expect(page.getByText('1920×1080')).toBeVisible({ timeout: 15_000 });

    // Rút ngắn thời gian: tắt timer để chụp ngay.
    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('button', { name: /Timer/i }).click();
    }
    await expect(page.getByRole('button', { name: /Timer/i })).toContainText('No timer');

    await page.getByRole('button', { name: 'Take a photo' }).click();

    // Chờ tới khi đủ 4/4.
    await expect(page.getByText('4/4').first()).toBeVisible({ timeout: 60_000 });

    await page.getByRole('link', { name: /Continue to studio/i }).click();
    await expect(page).toHaveURL(/\/studio/);

    // Bốn khung phải có ảnh: canvas không còn lớp phủ "This layout is empty".
    await expect(page.getByText('This layout is empty')).toHaveCount(0);

    // Đổi film stock.
    await page.getByRole('button', { name: 'Film', exact: true }).click();
    await page.getByRole('button', { name: /Cinema/ }).first().click();

    // Mở export và tải JPEG.
    await page.getByRole('button', { name: /^Export/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('300 dpi');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download/i }).click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();

    const buffer = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of buffer) chunks.push(chunk as Buffer);
    const file = Buffer.concat(chunks);

    const size = readImageSize(file);
    expect(size.type).toBe('jpeg');
    expect(size.width).toBe(600);
    expect(size.height).toBe(1840);
    expect(file.length).toBeGreaterThan(10_000);

    // DPI thật phải được ghi vào header JFIF để hộp thoại in dùng đúng khổ.
    expect(file[13]).toBe(1);
    const dpiX = (file[14]! << 8) | file[15]!;
    const dpiY = (file[16]! << 8) | file[17]!;
    expect(dpiX).toBe(300);
    expect(dpiY).toBe(300);
  });

  test('chụp lại một khung không làm mất các khung khác', async ({ page }) => {
    test.slow();
    await page.goto('/booth');
    await page.getByRole('button', { name: /Start the camera/i }).click();
    await expect(page.getByText('1920×1080')).toBeVisible({ timeout: 15_000 });

    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('button', { name: /Timer/i }).click();
    }
    await page.getByRole('button', { name: 'Take a photo' }).click();
    await expect(page.getByText('4/4').first()).toBeVisible({ timeout: 60_000 });

    // Chụp lại khung 2 — vẫn phải giữ 4/4.
    await page.getByRole('button', { name: 'Frame 02 — retake' }).click();
    await page.waitForTimeout(1500);
    await expect(page.getByText('4/4').first()).toBeVisible();
  });

  test('camera tắt khi rời trang booth', async ({ page }) => {
    await page.goto('/booth');
    await page.getByRole('button', { name: /Start the camera/i }).click();
    await expect(page.getByText('1920×1080')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('link', { name: /^Studio/ }).click();
    await expect(page).toHaveURL(/\/studio/);
    // Chờ trang studio render xong hẳn trước khi kiểm tra tài nguyên.
    await expect(page.getByRole('button', { name: /^Export/ })).toBeVisible();

    const activeTracks = await page.evaluate(() => {
      // Không còn thẻ video nào giữ stream sau khi rời booth.
      const videos = Array.from(document.querySelectorAll('video'));
      return videos.filter((video) => video.srcObject !== null).length;
    });
    expect(activeTracks).toBe(0);
  });
});
