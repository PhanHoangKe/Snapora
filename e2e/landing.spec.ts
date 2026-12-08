import { expect, test } from '@playwright/test';
import { horizontalOverflow, useEnglish } from './helpers';

test.describe('Landing page', () => {
  test.beforeEach(async ({ page }) => {
    await useEnglish(page);
  });

  test('hiển thị tiêu đề và lối vào booth', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Life happens');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Make it a memory');

    const cta = page.getByRole('link', { name: /Enter the booth/i }).first();
    await expect(cta).toBeVisible();
    await cta.click();
    await expect(page).toHaveURL(/\/booth/);
  });

  test('dải chữ chạy và các phần nội dung đều hiện', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#frames')).toBeVisible();
    await expect(page.locator('#film')).toBeVisible();
    await expect(page.locator('#privacy')).toBeVisible();
  });

  test('thư viện khung liệt kê toàn bộ template', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('#frames a[href^="/booth?template="]');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBe(13);
  });

  test('chọn một khung trong thư viện sẽ mở booth với khung đó', async ({ page }) => {
    await page.goto('/');
    await page.locator('#frames a[href="/booth?template=polaroid"]').click();
    await expect(page).toHaveURL(/template=polaroid/);
    await expect(page.getByText('Polaroid', { exact: false }).first()).toBeVisible();
  });

  test('canvas minh hoạ thực sự được render, không phải ảnh tĩnh', async ({ page }) => {
    await page.goto('/');
    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible();
    const painted = await canvas.evaluate((element) => {
      const el = element as HTMLCanvasElement;
      const ctx = el.getContext('2d');
      if (!ctx) return false;
      const data = ctx.getImageData(0, 0, Math.min(20, el.width), Math.min(20, el.height)).data;
      // Có pixel không trong suốt nghĩa là đã vẽ nội dung.
      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 0) > 0) return true;
      }
      return false;
    });
    expect(painted).toBe(true);
  });

  test('không có tràn ngang ở desktop', async ({ page }) => {
    await page.goto('/');
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });
});
