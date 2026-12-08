/**
 * Phục hồi khung bị thiếu trước khi ghép ảnh nhóm.
 *
 * Mạng rớt giữa lúc chụp có thể làm một máy không nhận được khung của người
 * khác. Thay vì để một ô trắng rồi chỉ báo "ảnh không giống nhau", ở đây ta thử
 * ba mức, theo đúng thứ tự ưu tiên:
 *
 * 1. Khung gốc — dùng nếu còn nguyên vẹn.
 * 2. Khung cùng người ở một lần chụp khác (dải ảnh) — được phép, nhưng phải
 *    đếm vào báo cáo để người dùng biết đó là khung phục hồi, không phải khung
 *    đúng thời điểm.
 * 3. Ô có tên — không bịa ra khuôn mặt hay dùng ảnh của người khác. Một ô có
 *    tên thì ảnh vẫn giữ đúng số người và đúng chỗ; một ô trống thì không.
 *
 * Mọi bước là hàm thuần, chạy giống nhau trên mọi máy nên không tạo ra khác biệt
 * giữa các máy — đây là điểm mấu chốt của đối chiếu nội dung ở tầng trên.
 */

import type { GroupFrame, GroupSlot } from './composition';

export interface MissingPerson {
  /** Chỗ trong ảnh, theo thứ tự đã chốt. */
  index: number;
  id: string;
  /** Chuỗi đã dịch, hiện lên ô thay thế. */
  label: string;
}

export interface RecoveryReport {
  missing: MissingPerson[];
  /** Id người được lấy khung từ lần chụp khác. */
  recovered: string[];
  /** Id không có khung nào để lấy — hiện ô có tên. */
  placeholders: string[];
}

/** Khung dùng được phải là ảnh thật, có kích thước và có dung lượng hợp lệ. */
export function isUsableFrame(frame: GroupSlot | undefined): frame is GroupFrame {
  if (!frame || !('blob' in frame)) return false;
  if (frame.width < 16 || frame.height < 16) return false;
  if (frame.blob.size < 2048) return false;
  const mime = frame.blob.type.toLowerCase();
  if (mime && !mime.startsWith('image/')) return false;
  return true;
}

/**
 * Xếp khung vào đúng chỗ và phục hồi những chỗ thiếu.
 *
 * `byShot` là bản đồ `(lần chụp) → (peerId → khung)` y hệt cấu trúc mà
 * `TogetherRoom` đang giữ. Không đọc mạng, không đọc đồng hồ, không dùng
 * `Math.random()` — cùng một đầu vào luôn cho cùng một đầu ra.
 */
export function recoverShots(options: {
  order: readonly string[];
  byShot: ReadonlyMap<number, ReadonlyMap<string, GroupFrame>>;
  shots: number;
  labels: ReadonlyMap<string, string>;
}): { slots: GroupSlot[][]; report: RecoveryReport } {
  const count = Math.max(1, options.shots);
  const slots: GroupSlot[][] = [];
  const missing: MissingPerson[] = [];
  const recovered = new Set<string>();
  const placeholders = new Set<string>();

  for (let shot = 0; shot < count; shot += 1) {
    const bucket = options.byShot.get(shot);
    const row: GroupSlot[] = [];

    for (let index = 0; index < options.order.length; index += 1) {
      const id = options.order[index] as string;
      const own = bucket?.get(id);
      if (isUsableFrame(own)) {
        row.push(own);
        continue;
      }

      // Ưu tiên lần gần nhất. Khoảng cách bằng nhau thì chọn lần nhỏ hơn để
      // mọi máy cùng quyết định, không phụ thuộc thứ tự lặp của Map.
      let donor: GroupFrame | null = null;
      let distance = Number.POSITIVE_INFINITY;
      for (let other = 0; other < count; other += 1) {
        if (other === shot) continue;
        const candidate = options.byShot.get(other)?.get(id);
        if (!isUsableFrame(candidate)) continue;
        const gap = Math.abs(other - shot);
        if (gap < distance) {
          distance = gap;
          donor = candidate;
        }
      }

      if (donor) {
        row.push(donor);
        recovered.add(id);
        continue;
      }

      row.push(null);
      placeholders.add(id);
      if (!missing.some((item) => item.id === id)) {
        missing.push({
          index,
          id,
          label: options.labels.get(id) ?? id,
        });
      }
    }
    slots.push(row);
  }

  return {
    slots,
    report: {
      missing,
      recovered: [...recovered],
      placeholders: [...placeholders],
    },
  };
}
