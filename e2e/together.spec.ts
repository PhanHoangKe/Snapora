import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { useEnglish } from './helpers';

/**
 * Snapora Together — luồng đầy đủ với hai trình duyệt thật.
 *
 * Hai context riêng biệt đóng vai hai người ở hai máy: tạo phòng, vào phòng bằng
 * mã, bật camera, bấm sẵn sàng, chụp đồng bộ, rồi kiểm tra cả hai nhận được
 * cùng một tấm ảnh. WebRTC chạy thật giữa hai context nên bài kiểm thử này bao
 * luôn phần tín hiệu, phần truyền khung hình và phần ghép ảnh.
 */

async function openRoom(browser: Browser, name: string, code?: string): Promise<{
  context: BrowserContext;
  page: Page;
}> {
  const baseURL = test.info().project.use.baseURL ?? 'http://127.0.0.1:4173';
  const context = await browser.newContext({ baseURL, permissions: ['camera'] });
  await useEnglish(context);
  const page = await context.newPage();
  await page.goto(code ? `/together/${code}` : '/together');
  await page.getByPlaceholder('The name others will see').fill(name);
  return { context, page };
}

async function enableCameraAndReady(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Turn on camera' }).first().click();
  await expect(page.getByRole('button', { name: 'Not ready' })).toBeEnabled({ timeout: 25_000 });
  await page.getByRole('button', { name: 'Not ready' }).click();
  await expect(page.getByRole('button', { name: 'Ready' })).toBeVisible();
  // Quyền chia sẻ ảnh là một bước riêng: chủ phòng không được chụp khi thiếu.
  await page.getByRole('button', { name: 'Share my frame' }).click();
  await expect(page.getByRole('button', { name: 'Sharing consent given' })).toBeVisible();
}

test.describe('Snapora Together', () => {
  test.beforeEach(async ({ page }) => {
    await useEnglish(page);
  });

  test('tạo phòng, mời một người và chụp đồng bộ', async ({ browser }) => {
    test.slow();

    const host = await openRoom(browser, 'An');
    await host.page.getByRole('button', { name: 'Create a room' }).click();

    await expect(host.page).toHaveURL(/\/together\/[A-Z0-9]{8}/, { timeout: 20_000 });
    const code = host.page.url().split('/').pop() ?? '';
    expect(code).toHaveLength(8);

    // Chủ phòng thấy mã phòng và liên kết mời.
    await expect(host.page.getByText(`Room ${code}`)).toBeVisible();

    const guest = await openRoom(browser, 'Binh', code);
    await expect(guest.page.getByPlaceholder('For example: 7KQ4-M2XB')).toHaveValue(
      `${code.slice(0, 4)}-${code.slice(4)}`,
    );
    await guest.page.getByRole('button', { name: /Enter the room/ }).click();

    // Hai bên nhận ra nhau.
    await expect(host.page.getByText('Binh').first()).toBeVisible({ timeout: 20_000 });
    await expect(guest.page.getByText('An').first()).toBeVisible({ timeout: 20_000 });

    await enableCameraAndReady(host.page);
    await enableCameraAndReady(guest.page);

    // WebRTC cần một nhịp để thiết lập xong trước khi khung hình được gửi.
    await expect
      .poll(
        async () => host.page.getByText(/2\/2 ready/).count(),
        { timeout: 25_000 },
      )
      .toBeGreaterThan(0);
    await host.page.waitForTimeout(1500);

    const start = host.page.getByRole('button', { name: 'Take the group photo' });
    await expect(start).toBeEnabled({ timeout: 20_000 });
    await start.click();

    const hostPhoto = host.page.getByAltText('Your group photo');
    const guestPhoto = guest.page.getByAltText('Your group photo');
    await expect(hostPhoto).toBeVisible({ timeout: 60_000 });
    await expect(guestPhoto).toBeVisible({ timeout: 60_000 });

    const hostSize = await hostPhoto.evaluate((element) => ({
      width: (element as HTMLImageElement).naturalWidth,
      height: (element as HTMLImageElement).naturalHeight,
    }));
    const guestSize = await guestPhoto.evaluate((element) => ({
      width: (element as HTMLImageElement).naturalWidth,
      height: (element as HTMLImageElement).naturalHeight,
    }));

    expect(hostSize.width).toBeGreaterThan(1000);
    expect(hostSize.height).toBeGreaterThan(600);
    // Cùng một bố cục nên hai máy phải ra cùng kích thước ảnh.
    expect(guestSize).toEqual(hostSize);

    // Kích thước chỉ là điều kiện cần. Giao diện chỉ báo đồng thuận khi hash
    // nội dung, số người, số ô, bố cục và số khung thiếu đều trùng nhau. Đây là
    // kiểm chứng mạnh hơn banner hash-only đã bị loại bỏ.
    for (const page of [host.page, guest.page]) {
      await expect(
        page.getByText(/Same image, same 2 people, same \d+ slots/),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/Still different:/)).toHaveCount(0);
    }

    // Và ảnh trên hai máy phải là cùng một ảnh, không chỉ cùng kích thước.
    // Hash được tính lại từ điểm ảnh bằng một cách khác với ứng dụng (lấy mẫu
    // thưa trên toàn khung), nên đây là phép đối chiếu độc lập.
    const pixelHash = async (locator: import('@playwright/test').Locator): Promise<string> =>
      locator.evaluate((node) => {
        const image = node as HTMLImageElement;
        const canvas = document.createElement('canvas');
        canvas.width = 120;
        canvas.height = Math.max(1, Math.round((120 * image.naturalHeight) / image.naturalWidth));
        const context = canvas.getContext('2d');
        if (!context) return 'no-context';
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        let hash = 2166136261;
        for (let index = 0; index < data.length; index += 4) {
          hash ^= (data[index] as number) | ((data[index + 1] as number) << 8);
          hash = Math.imul(hash, 16777619) >>> 0;
        }
        return hash.toString(16);
      });

    const [hostHash, guestHash] = await Promise.all([
      pixelHash(hostPhoto),
      pixelHash(guestPhoto),
    ]);
    expect(hostHash).not.toBe('0');
    expect(hostHash).toBe(guestHash);

    // Tải ảnh về máy.
    const download = await Promise.all([
      host.page.waitForEvent('download'),
      host.page.getByRole('button', { name: 'Download' }).click(),
    ]).then(([event]) => event);
    expect(download.suggestedFilename()).toMatch(/^snapora-together-[a-z0-9]+\.jpg$/);

    await host.context.close();
    await guest.context.close();
  });

  test('studio ảo: tách nền, ghép vào bối cảnh chung và hai máy ra cùng ảnh', async ({
    browser,
  }) => {
    test.slow();

    const host = await openRoom(browser, 'An');
    await host.page.getByRole('button', { name: 'Create a room' }).click();
    await expect(host.page).toHaveURL(/\/together\/[A-Z0-9]{8}/, { timeout: 20_000 });
    const code = host.page.url().split('/').pop() ?? '';

    const guest = await openRoom(browser, 'Binh', code);
    await guest.page.getByRole('button', { name: /Enter the room/ }).click();
    await expect(host.page.getByText('Binh').first()).toBeVisible({ timeout: 20_000 });

    // Chuyển sang studio ảo — mô hình tách nền bắt đầu tải.
    await host.page.getByRole('button', { name: 'Virtual studio' }).click();

    // Trạng thái mô hình phải nói rõ kết quả. Nếu WebAssembly bị CSP chặn,
    // dòng này sẽ là "cannot run" và bài kiểm thử phải hỏng — thay vì lặng lẽ
    // rơi về ghép khung mà vẫn xanh.
    await expect(host.page.getByText(/Model ready|Loading the cutout model/)).toBeVisible({
      timeout: 60_000,
    });
    await expect(host.page.getByText('Model ready', { exact: false })).toBeVisible({
      timeout: 60_000,
    });
    await expect(host.page.getByText(/cannot run the studio mode/)).toHaveCount(0);

    /**
     * Băm điểm ảnh của khung ngắm.
     *
     * Lúc này chưa ai bật camera, nên khung ngắm chỉ có phông nền và bóng chỗ
     * đứng — nội dung tĩnh, băm hai lần cho ra cùng kết quả. Nhờ vậy phép so
     * sánh dưới đây nói về **bố cục**, không phải về video đang chạy.
     */
    const stageSignature = async (
      page: Page,
    ): Promise<{ hash: string; distinct: number }> =>
      page.getByRole('img', { name: /Studio group photo view/ }).evaluate((node) => {
        const canvas = node as HTMLCanvasElement;
        const context = canvas.getContext('2d');
        if (!context) return { hash: 'no-context', distinct: 0 };
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        let hash = 2166136261;
        const seen = new Set<number>();
        for (let index = 0; index < data.length; index += 4 * 11) {
          const value = data[index] as number;
          seen.add(value);
          hash ^= value;
          hash = Math.imul(hash, 16777619) >>> 0;
        }
        return { hash: hash.toString(16), distinct: seen.size };
      });

    // Khung ngắm phải thật sự được vẽ: nền phông và bóng người cho ra nhiều
    // mức sáng khác nhau. Một canvas trắng trơn sẽ chỉ có một giá trị.
    await expect
      .poll(async () => (await stageSignature(host.page)).distinct, { timeout: 15_000 })
      .toBeGreaterThan(3);
    const before = await stageSignature(host.page);

    // Người vào sau phải thấy cùng khung ngắm — đó là bằng chứng thiết lập của
    // phòng đã được truyền đi, không chỉ nằm ở máy chủ phòng.
    await expect
      .poll(async () => {
        const [hostHash, guestHash] = await Promise.all([
          stageSignature(host.page).then((value) => value.hash),
          stageSignature(guest.page).then((value) => value.hash),
        ]);
        return hostHash === guestHash ? 'same' : `${hostHash}|${guestHash}`;
      }, { timeout: 20_000 })
      .toBe('same');

    // Sắp lại chỗ đứng: khung ngắm phải đổi theo, ngay trên máy này...
    await host.page.getByRole('slider', { name: 'Position' }).fill('20');
    await expect
      .poll(async () => (await stageSignature(host.page)).hash, { timeout: 10_000 })
      .not.toBe(before.hash);

    // ...và trên máy kia, để ảnh cuối không thể lệch bố cục.
    await expect
      .poll(async () => {
        const [hostHash, guestHash] = await Promise.all([
          stageSignature(host.page).then((value) => value.hash),
          stageSignature(guest.page).then((value) => value.hash),
        ]);
        return hostHash === guestHash ? 'same' : `${hostHash}|${guestHash}`;
      }, { timeout: 20_000 })
      .toBe('same');

    await expect(host.page.getByRole('button', { name: 'Default' })).toBeEnabled();

    await enableCameraAndReady(host.page);
    await enableCameraAndReady(guest.page);
    await expect
      .poll(async () => host.page.getByText(/2\/2 ready/).count(), { timeout: 25_000 })
      .toBeGreaterThan(0);
    await host.page.waitForTimeout(1200);

    await host.page.getByRole('button', { name: 'Take the group photo' }).click();

    const hostPhoto = host.page.getByAltText('Your group photo');
    const guestPhoto = guest.page.getByAltText('Your group photo');
    await expect(hostPhoto).toBeVisible({ timeout: 90_000 });
    await expect(guestPhoto).toBeVisible({ timeout: 90_000 });

    // Studio luôn ra đúng khung của bố cục `studio`.
    const size = await hostPhoto.evaluate((element) => ({
      width: (element as HTMLImageElement).naturalWidth,
      height: (element as HTMLImageElement).naturalHeight,
    }));
    expect(size).toEqual({ width: 2400, height: 1500 });

    await expect(
      host.page.getByText(/Same image, same 2 people, same \d+ slots/),
    ).toBeVisible({ timeout: 30_000 });
    await expect(host.page.getByText(/Still different:/)).toHaveCount(0);

    await host.context.close();
    await guest.context.close();
  });

  test('mức phối sáng: chỉ chủ phòng đổi được, cả hai máy thấy cùng giá trị', async ({
    browser,
  }) => {
    test.slow();

    const host = await openRoom(browser, 'An');
    await host.page.getByRole('button', { name: 'Create a room' }).click();
    await expect(host.page).toHaveURL(/\/together\/[A-Z0-9]{8}/, { timeout: 20_000 });
    const code = host.page.url().split('/').pop() ?? '';

    const guest = await openRoom(browser, 'Binh', code);
    await guest.page.getByRole('button', { name: /Enter the room/ }).click();
    await expect(host.page.getByText('Binh').first()).toBeVisible({ timeout: 20_000 });

    await host.page.getByRole('button', { name: 'Virtual studio' }).click();

    // Người không phải chủ phòng không có quyền đổi thiết lập của phòng, nhưng
    // vẫn phải đọc được mức phối sáng đang dùng.
    await expect(guest.page.getByText('Light matching 70%')).toBeVisible({ timeout: 20_000 });
    await expect(guest.page.getByRole('slider', { name: 'Light matching' })).toHaveCount(0);

    const slider = host.page.getByRole('slider', { name: 'Light matching' });
    await expect(slider).toHaveValue('70');
    // Phím Home đưa thanh trượt về 0 — đúng thao tác bàn phím người dùng làm.
    await slider.focus();
    await slider.press('Home');

    await expect(slider).toHaveValue('0');
    await expect(host.page.getByText('Off — everyone keeps their own camera colour.')).toBeVisible();
    // Giá trị phải tới được máy kia, nếu không hai máy sẽ ghép ra hai tấm ảnh
    // khác nhau từ cùng khung hình gốc.
    await expect(guest.page.getByText('Light matching 0%')).toBeVisible({ timeout: 20_000 });

    await host.context.close();
    await guest.context.close();
  });

  test('mã phòng sai hiển thị lỗi rõ ràng', async ({ page }) => {
    await page.goto('/together');
    await page.getByPlaceholder('The name others will see').fill('An');
    await page.getByPlaceholder('For example: 7KQ4-M2XB').fill('ZZZZZZZZ');
    await page.getByRole('button', { name: /Enter the room/ }).click();
    await expect(page.getByRole('alert')).toContainText('does not exist', { timeout: 15_000 });
  });

  test('thiếu tên thì không tạo được phòng', async ({ page }) => {
    await page.goto('/together');
    await page.getByRole('button', { name: 'Create a room' }).click();
    await expect(page.getByRole('alert')).toContainText('enter your name');
  });

  test('trang vào phòng không có vi phạm accessibility nghiêm trọng', async ({ page }) => {
    await page.goto('/together');
    await page.waitForTimeout(600);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blocking = results.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(blocking.map((violation) => violation.id)).toEqual([]);
  });
});
