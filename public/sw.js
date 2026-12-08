/*
 * Snapora Service Worker.
 *
 * Nguyên tắc: chỉ cache tài nguyên công khai của ứng dụng. Không cache ảnh cá
 * nhân, token phòng, cấu hình ICE, phản hồi /healthz hay bất cứ thứ gì có
 * `Cache-Control: no-store`. WebSocket/WebRTC không đi qua fetch nên không bị
 * service worker chạm tới — phiên chụp nhóm không thể bị cache làm đứt.
 *
 * Cập nhật an toàn: worker mới chỉ nằm ở trạng thái `installed` cho tới khi
 * người dùng bấm "Cập nhật" trong ứng dụng; lúc đó UI gửi SKIP_WAITING.
 */

const VERSION = 'snapora-shell-v1';
const SHELL_CACHE = VERSION;
const PRECACHE = [
  '/',
  '/index.html',
  '/booth',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

/** Những đường dẫn luôn lấy từ mạng, kể cả khi đang có cache. */
const NETWORK_ONLY = /^\/(rtc|healthz|rtc-config)(?:\/|\?|$)/;

function isCacheable(response) {
  if (!response || !response.ok || response.type === 'opaque') return false;
  const control = response.headers.get('cache-control') || '';
  if (control.includes('no-store') || control.includes('private')) return false;
  if (response.headers.has('set-cookie')) return false;
  return true;
}

async function cacheResponse(request, response, key) {
  if (!isCacheable(response)) return;
  try {
    const cache = await caches.open(SHELL_CACHE);
    await cache.put(key || request, response.clone());
  } catch {
    // Hết hạn lưu trữ: vẫn trả phản hồi mạng cho người dùng.
  }
}

async function networkFirst(request, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    await cacheResponse(request, response, key);
    return response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cached = (await cache.match(key || request)) || (await cache.match('/index.html'));
    if (cached) return cached;
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  } finally {
    clearTimeout(timer);
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => cacheResponse(request, response))
    .catch(() => undefined);
  if (cached) return cached;
  return (await network) || (await cache.match(request)) || Response.error();
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await cacheResponse(request, response);
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      // Không tự skipWaiting: phiên chụp đang mở phải được người dùng xác nhận
      // mới được thay worker. Xem thông điệp SKIP_WAITING ở dưới.
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith('snapora-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) client.postMessage({ type: 'ACTIVATED', version: VERSION });
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NETWORK_ONLY.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    // Mọi route của SPA đều trả cùng một shell; chỉ lưu một bản index.html.
    event.respondWith(networkFirst(request, '/index.html'));
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.woff2')) {
    // Tệp có hash trong tên: không bao giờ đổi nội dung, cache-first là an toàn.
    event.respondWith(cacheFirst(request));
    return;
  }

  if (url.pathname.startsWith('/mediapipe/')) {
    // Mô hình 15 MB chỉ tải khi người dùng chọn studio. Không tự cache để
    // không làm đầy bộ nhớ của người chỉ chụp ảnh thường.
    return;
  }

  if (
    url.pathname.startsWith('/demo/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  event.respondWith(networkFirst(request));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
