import { defineConfig } from '@playwright/test';

/**
 * Cấu hình riêng cho các bài kiểm chứng engine: tách nền ảnh/video người thật
 * và giải mã định dạng Motion bằng codec của trình duyệt.
 *
 * Các bài này cần import trực tiếp module TypeScript của engine, nên chạy trên
 * máy dev (Vite) thay vì bản build đã đóng gói. Tách khỏi cấu hình e2e chính để
 * luồng production vẫn kiểm chứng đúng thứ người dùng thực sự tải về.
 */
const PORT = 4174;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e-dev',
  timeout: 240_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'off',
    video: 'off',
  },
  projects: [{ name: 'segmentation-chromium' }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --host 127.0.0.1`,
    url: `${BASE_URL}/healthz`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
