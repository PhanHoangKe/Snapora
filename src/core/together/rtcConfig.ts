/**
 * Cấu hình ICE lấy từ máy chủ.
 *
 * STUN công khai đủ cho phần lớn mạng nhà, nhưng hai máy sau NAT đối xứng (4G
 * doanh nghiệp, một số mạng công ty) chỉ nối được qua TURN. Thông tin TURN phụ
 * thuộc hạ tầng triển khai nên không thể nhúng vào bản build — vì vậy nó được
 * hỏi máy chủ một lần, rồi dùng cho mọi kết nối trong phiên.
 *
 * Nếu máy chủ không trả lời (hosting tĩnh, mạng chặn), rơi về STUN công khai để
 * tính năng vẫn chạy được ở mức cơ bản.
 */

const FALLBACK: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

let cached: Promise<RTCIceServer[]> | null = null;

async function fetchIceServers(): Promise<RTCIceServer[]> {
  try {
    const response = await fetch('/rtc-config', { cache: 'no-store' });
    if (!response.ok) return FALLBACK;
    const body = (await response.json()) as { iceServers?: unknown };
    if (!Array.isArray(body.iceServers)) return FALLBACK;

    const servers = body.iceServers.filter((entry): entry is RTCIceServer => {
      if (typeof entry !== 'object' || entry === null) return false;
      const urls = (entry as { urls?: unknown }).urls;
      return typeof urls === 'string' || Array.isArray(urls);
    });
    return servers.length > 0 ? servers : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

/** Danh sách ICE server, chỉ tải một lần cho mỗi lần tải trang. */
export function loadIceServers(): Promise<RTCIceServer[]> {
  if (!cached) cached = fetchIceServers();
  return cached;
}

/** Chỉ dùng cho kiểm thử: xoá bộ nhớ đệm. */
export function resetIceServers(): void {
  cached = null;
}
