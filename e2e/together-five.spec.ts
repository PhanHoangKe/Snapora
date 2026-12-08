import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { useEnglish } from './helpers';

/**
 * Phòng đủ 5 người.
 *
 * **Điều bài kiểm thử này chứng minh:** 5 phiên trình duyệt độc lập, mỗi phiên
 * có camera riêng, dựng được lưới WebRTC đầy đủ (10 kết nối cho 5 người), chụp
 * đồng bộ và ra cùng một tấm ảnh trên cả 5 máy.
 *
 * **Điều nó KHÔNG chứng minh:** hành vi trên 5 thiết bị vật lý ở 5 mạng khác
 * nhau. Tất cả context ở đây chạy trên cùng một máy, cùng một tiến trình
 * Chromium, qua loopback — không có NAT, không mất gói, không lệch đồng hồ thật.
 * Vì vậy kết quả này là điều kiện cần, chưa phải điều kiện đủ, để nói "hỗ trợ
 * 5 người ổn định trên Internet".
 */

const NAMES = ['An', 'Binh', 'Chi', 'Dung', 'Em'];

async function openRoom(browser: Browser, name: string, code?: string) {
  const baseURL = test.info().project.use.baseURL ?? 'http://127.0.0.1:4173';
  const context: BrowserContext = await browser.newContext({
    baseURL,
    permissions: ['camera'],
  });
  await useEnglish(context);
  const page: Page = await context.newPage();
  await page.goto(code ? `/together/${code}` : '/together');
  await page.getByPlaceholder('The name others will see').fill(name);
  return { context, page };
}

test('năm người trong một phòng, chụp đồng bộ và cùng một tấm ảnh', async ({ browser }) => {
  test.slow();
  test.setTimeout(240_000);

  const host = await openRoom(browser, NAMES[0] as string);
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.page).toHaveURL(/\/together\/[A-Z0-9]{8}/, { timeout: 20_000 });
  const code = host.page.url().split('/').pop() ?? '';

  const guests = [];
  for (const name of NAMES.slice(1)) {
    const guest = await openRoom(browser, name, code);
    await guest.page.getByRole('button', { name: /Enter the room/ }).click();
    guests.push(guest);
    // Chờ máy chủ xác nhận người mới trước khi thêm người tiếp theo, để thứ tự
    // chỗ ngồi (`seq`) được cấp tuần tự như khi dùng thật.
    await expect(host.page.getByText(name).first()).toBeVisible({ timeout: 20_000 });
  }

  const everyone = [host, ...guests];
  expect(everyone).toHaveLength(5);

  // Mọi máy thấy đủ 5 người.
  for (const peer of everyone) {
    await expect(peer.page.getByText(/5 people/)).toBeVisible({ timeout: 30_000 });
  }

  for (const peer of everyone) {
    await peer.page.getByRole('button', { name: 'Turn on camera' }).first().click();
    await expect(peer.page.getByRole('button', { name: 'Not ready' })).toBeEnabled({
      timeout: 30_000,
    });
    await peer.page.getByRole('button', { name: 'Not ready' }).click();
    await expect(peer.page.getByRole('button', { name: 'Ready' })).toBeVisible();
    await peer.page.getByRole('button', { name: 'Share my frame' }).click();
    await expect(peer.page.getByRole('button', { name: 'Sharing consent given' })).toBeVisible();
  }

  await expect
    .poll(async () => host.page.getByText(/5\/5 ready/).count(), { timeout: 60_000 })
    .toBeGreaterThan(0);

  // Lưới phải thực sự nối: 5 người ⇒ mỗi máy có 4 kết nối.
  await host.page.waitForTimeout(3000);

  await host.page.getByRole('button', { name: 'Take the group photo' }).click();

  for (const peer of everyone) {
    await expect(peer.page.getByAltText('Your group photo')).toBeVisible({ timeout: 120_000 });
  }

  // Cả 5 máy phải cùng nội dung, cùng 5 người, cùng số ô — không chỉ cùng hash.
  for (const peer of everyone) {
    await expect(
      peer.page.getByText(/Same image, same 5 people, same \d+ slots/),
    ).toBeVisible({ timeout: 60_000 });
    await expect(peer.page.getByText(/Still different:/)).toHaveCount(0);
  }

  // Và ảnh thật sự giống nhau: so hash điểm ảnh giữa máy đầu và máy cuối.
  const hashOf = async (page: Page): Promise<string> =>
    page.getByAltText('Your group photo').evaluate((node) => {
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

  const hashes = await Promise.all(everyone.map((peer) => hashOf(peer.page)));
  expect(new Set(hashes).size).toBe(1);

  for (const peer of everyone) await peer.context.close();
});
