import { expect, test } from '@playwright/test';
import { useEnglish } from './helpers';

/**
 * Luồng Motion từ ảnh thật do booth chụp: preview phải có khung, tệp tải về
 * phải là GIF hợp lệ. Không kiểm chứng bằng chính hàm đếm khung của bộ mã hoá —
 * e2e-dev/motion-export.spec.ts giải mã độc lập bằng ImageDecoder của trình duyệt.
 */
test.describe('Snapora Motion', () => {
  test.beforeEach(async ({ page }) => {
    await useEnglish(page);
  });

  test('xuat GIF tu studio sau khi chup du khung', async ({ page }) => {
    test.slow();

    await page.goto('/booth');
    await page.getByRole('button', { name: /Start the camera/i }).click();
    await expect(page.getByText('1920×1080')).toBeVisible({ timeout: 15_000 });
    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('button', { name: /Timer/i }).click();
    }
    await page.getByRole('button', { name: 'Take a photo' }).click();
    await expect(page.getByText('4/4').first()).toBeVisible({ timeout: 60_000 });
    await page.getByRole('link', { name: /Continue to studio/i }).click();
    await expect(page).toHaveURL(/\/studio/);

    await page.getByRole('button', { name: 'Motion' }).click();
    await expect(page.getByText('Moments that move')).toBeVisible();
    await expect(
      page.getByRole('img', { name: 'Preview of the first motion frame' }),
    ).toBeVisible();
    await expect(page.getByText(/frames ·/)).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Create file' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('snapora-gif.gif');

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    const file = Buffer.concat(chunks);
    expect(file.subarray(0, 6).toString('ascii')).toBe('GIF89a');
    expect(file.readUInt16LE(6)).toBeGreaterThan(0);
    expect(file.readUInt16LE(8)).toBeGreaterThan(0);
    expect(file[file.length - 1]).toBe(0x3b);
    expect(file.length).toBeGreaterThan(10_000);
  });
});
