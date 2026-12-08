import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from '@playwright/test';

/**
 * Thử nghiệm riêng: mô hình dò mặt có cho ra hộp mặt **dùng được** không?
 *
 * Kết quả: KHÔNG dùng làm mốc tỉ lệ cho ảnh nhóm. Số đo đầy đủ ở
 * `docs/QUALITY-REPORT.md`; tóm tắt:
 *
 * - Nhận đúng và **lặp lại được** khi nhận: mặt rõ cho 0,94, hộp y hệt nhau
 *   giữa hai lần chạy và co giãn đúng khi thu nhỏ ảnh.
 * - Nhưng bỏ sót 1/4 ảnh mẫu (người đội mũ rộng: không có hộp nào), một ảnh
 *   chỉ đạt 0,448, và **báo nhầm** một hộp 0,408 trên nền ảnh đường phố.
 * - Hộp trả về là **hình vuông** (BlazeFace), tức là cho cỡ *mặt*, không cho
 *   chiều cao đầu — muốn ra chiều cao đầu vẫn phải nhân với một tỉ lệ ước lượng.
 *
 * Vì vậy nó không thể là mốc tỉ lệ duy nhất cho cả nhóm: nếu người này lấy mốc
 * từ hộp mặt còn người kia lấy từ silhouette thì hai người được đo bằng hai
 * thước khác nhau, và tỉ lệ **tương đối** trong cùng một tấm ảnh — thứ mắt
 * đánh giá mạnh nhất — sẽ sai hơn là dùng một thước chung.
 *
 * Mô hình không được đóng gói cùng sản phẩm (không có đường dùng nào trong
 * `src/`). Muốn chạy lại bài này:
 *
 *   curl -sL -o public/mediapipe/models/blaze_face_short_range.tflite \
 *     https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite
 *   npx playwright test --config playwright.dev.config.ts face-probe
 */

const HARNESS = '/e2e-dev/face-probe.ts';

function dataUrlOf(path: string, mime: string): string {
  return `data:${mime};base64,${readFileSync(resolve(path)).toString('base64')}`;
}

const CASES = [
  { label: 'street', file: 'e2e/fixtures/person-street-cc0.jpg' },
  { label: 'coffee', file: 'e2e/fixtures/person-coffee-cc0.jpg' },
  { label: 'seated', file: 'e2e/fixtures/person-seated-cc0.jpg' },
  { label: 'strawhat', file: 'e2e/fixtures/person-straw-hat-cc0.jpg' },
];

test('dò mặt: in số thô, chạy hai lần', async ({ page }) => {
  // Mô hình **không** được đóng gói cùng sản phẩm (không có đường dùng nào trong
  // `src/`). Bài này chỉ chạy khi có tệp — tải bằng lệnh ở đầu tệp này. Không có
  // tệp thì bỏ qua, không đánh hỏng bộ kiểm thử.
  test.skip(
    !existsSync(resolve('public/mediapipe/models/blaze_face_short_range.tflite')),
    'cần tải blaze_face_short_range.tflite — xem lệnh ở đầu tệp',
  );
  test.setTimeout(300_000);
  await page.goto('/');

  for (const item of CASES) {
    const sources = [{ label: item.label, dataUrl: dataUrlOf(item.file, 'image/jpeg') }];
    const result = await page.evaluate(
      async (payload) => {
        const load = new Function('path', 'return import(path)') as (
          path: string,
        ) => Promise<Record<string, unknown>>;
        const harness = await load(payload.harness);
        const probe = harness.probeFace as (
          sources: { label: string; dataUrl: string }[],
        ) => Promise<unknown>;
        return probe(payload.sources);
      },
      { harness: HARNESS, sources },
    );
    console.log(`\n=== ${item.label} ===`);
    console.log(JSON.stringify(result, null, 2));
  }
});
