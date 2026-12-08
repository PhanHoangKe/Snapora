import { expect, test } from '@playwright/test';
import { horizontalOverflow, useEnglish } from './helpers';

test.beforeEach(async ({ page }) => {
  await useEnglish(page);
});

const ROUTES = ['/', '/booth', '/studio', '/together', '/memories'];

for (const route of ROUTES) {
  test(`${route} không tràn ngang ở kích thước di động`, async ({ page }) => {
    await page.goto(route);
    await page.waitForTimeout(900);
    const overflow = await horizontalOverflow(page);
    expect(overflow, `Trang ${route} tràn ngang ${overflow}px`).toBeLessThanOrEqual(1);
  });
}

test('landing hiển thị đúng bố cục một cột trên di động', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  const box = await heading.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(viewport).not.toBeNull();
  if (box && viewport) {
    // Tiêu đề không được rộng hơn khung nhìn.
    expect(box.width).toBeLessThanOrEqual(viewport.width);
  }
});

test('menu di động mở và đóng được', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, 'Chỉ áp dụng cho khung nhìn di động');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();

  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toHaveCount(0);
});

test('nút chụp nằm trong vùng nhìn thấy trên di động', async ({ page }) => {
  await page.goto('/booth');
  await page.waitForTimeout(700);
  const shutter = page.getByRole('button', { name: 'Take a photo' });
  await expect(shutter).toBeInViewport();
});
