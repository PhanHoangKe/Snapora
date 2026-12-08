/**
 * Trạng thái cài đặt/cập nhật/offline của ứng dụng.
 *
 * Không tự động cài bản mới lên giữa phiên chụp: người dùng bấm "Cập nhật" thì
 * worker mới mới được kích hoạt. Service Worker không can thiệp vào WebSocket
 * hay WebRTC, nhưng vẫn có thể đổi cache của trang đang mở — đó là lý do phải
 * có bước xác nhận này.
 */

import { getBackend, requestPersistentStorage } from '../storage/db';

export interface PwaSnapshot {
  online: boolean;
  supported: boolean;
  controlling: boolean;
  updateAvailable: boolean;
  updateReady: boolean;
  storage: 'indexeddb' | 'memory' | 'unknown';
  persistent: boolean;
}

const INITIAL: PwaSnapshot = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  controlling: false,
  updateAvailable: false,
  updateReady: false,
  storage: 'unknown',
  persistent: false,
};

class PwaController {
  private state: PwaSnapshot = INITIAL;
  private readonly listeners = new Set<() => void>();
  private registration: ServiceWorkerRegistration | null = null;
  private started = false;
  /** Chỉ báo "đã cập nhật" sau khi người dùng thực sự bấm nút cập nhật. */
  private applyingUpdate = false;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PwaSnapshot => this.state;

  private patch(partial: Partial<PwaSnapshot>): void {
    if (Object.entries(partial).every(([key, value]) => this.state[key as keyof PwaSnapshot] === value)) return;
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener();
  }

  /** Gọi một lần lúc khởi động ứng dụng. Không đăng ký worker ở chế độ dev. */
  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    window.addEventListener('online', () => this.patch({ online: true }));
    window.addEventListener('offline', () => this.patch({ online: false }));
    void this.refreshStorage();

    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Lần đầu cài đặt, service worker cũng gọi claim() và phát controllerchange.
      // Không được hiểu nhầm là vừa áp dụng một bản cập nhật.
      const applied = this.applyingUpdate;
      this.applyingUpdate = false;
      this.patch({
        controlling: Boolean(navigator.serviceWorker.controller),
        updateReady: applied,
        ...(applied ? { updateAvailable: false } : {}),
      });
      void this.refreshStorage();
    });
    navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
      if (event.data?.type === 'ACTIVATED') void this.refreshStorage();
    });

    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        this.registration = registration;
        this.patch({ controlling: Boolean(navigator.serviceWorker.controller) });
        if (registration.waiting && navigator.serviceWorker.controller) {
          this.patch({ updateAvailable: true });
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              this.patch({ updateAvailable: true });
            }
          });
        });
      })
      .catch(() => {
        // Không có SW thì các chức năng local vẫn chạy bình thường; giao diện
        // sẽ không hiện nút cập nhật.
      });
  }

  /** Được gọi từ nút bấm của người dùng, không tự gọi lúc tải trang. */
  applyUpdate(): void {
    if (!this.registration?.waiting) return;
    this.applyingUpdate = true;
    this.registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    this.patch({ updateAvailable: false });
  }

  /** Chỉ xin quyền lưu bền vững khi người dùng chủ động bật. */
  async requestPersistence(): Promise<boolean> {
    const granted = await requestPersistentStorage();
    await this.refreshStorage();
    return granted;
  }

  async refreshStorage(): Promise<void> {
    const backend = await getBackend();
    const persisted =
      typeof navigator !== 'undefined' && navigator.storage?.persisted
        ? await navigator.storage.persisted().catch(() => false)
        : false;
    this.patch({ storage: backend.kind, persistent: persisted });
  }
}

export const pwa = new PwaController();
