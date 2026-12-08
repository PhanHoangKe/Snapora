/**
 * Lớp truy cập IndexedDB.
 *
 * Toàn bộ dữ liệu người dùng nằm trên thiết bị. Không có đồng bộ máy chủ.
 * Nếu trình duyệt chặn IndexedDB (chế độ riêng tư, chính sách doanh nghiệp),
 * ứng dụng tự chuyển sang backend bộ nhớ để vẫn dùng được trong phiên hiện tại.
 */

export const DB_NAME = 'snapora-studio';
export const DB_VERSION = 1;

export type StoreName = 'sessions' | 'photos';

export interface KvBackend {
  readonly kind: 'indexeddb' | 'memory';
  put<T extends { id: string }>(store: StoreName, value: T): Promise<void>;
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  getAllByIndex<T>(store: StoreName, index: string, value: string): Promise<T[]>;
  remove(store: StoreName, key: string): Promise<void>;
  clear(): Promise<void>;
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('sessions')) {
        const sessions = db.createObjectStore('sessions', { keyPath: 'id' });
        sessions.createIndex('updatedAt', 'meta.updatedAt');
      }
      if (!db.objectStoreNames.contains('photos')) {
        const photos = db.createObjectStore('photos', { keyPath: 'id' });
        photos.createIndex('sessionId', 'sessionId');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB.'));
    request.onblocked = () => reject(new Error('IndexedDB is being held by another tab.'));
  });
}

class IdbBackend implements KvBackend {
  readonly kind = 'indexeddb' as const;

  constructor(private readonly db: IDBDatabase) {}

  private async store(name: StoreName, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const transaction = this.db.transaction(name, mode);
    return transaction.objectStore(name);
  }

  async put<T extends { id: string }>(store: StoreName, value: T): Promise<void> {
    const objectStore = await this.store(store, 'readwrite');
    await promisify(objectStore.put(value));
  }

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    const objectStore = await this.store(store, 'readonly');
    const result = await promisify(objectStore.get(key));
    return result as T | undefined;
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    const objectStore = await this.store(store, 'readonly');
    const result = await promisify(objectStore.getAll());
    return result as T[];
  }

  async getAllByIndex<T>(store: StoreName, index: string, value: string): Promise<T[]> {
    const objectStore = await this.store(store, 'readonly');
    const result = await promisify(objectStore.index(index).getAll(value));
    return result as T[];
  }

  async remove(store: StoreName, key: string): Promise<void> {
    const objectStore = await this.store(store, 'readwrite');
    await promisify(objectStore.delete(key));
  }

  async clear(): Promise<void> {
    for (const name of ['sessions', 'photos'] as StoreName[]) {
      const objectStore = await this.store(name, 'readwrite');
      await promisify(objectStore.clear());
    }
  }
}

class MemoryBackend implements KvBackend {
  readonly kind = 'memory' as const;
  private readonly data = new Map<StoreName, Map<string, { id: string }>>([
    ['sessions', new Map()],
    ['photos', new Map()],
  ]);

  private bucket(store: StoreName): Map<string, { id: string }> {
    const existing = this.data.get(store);
    if (existing) return existing;
    const created = new Map<string, { id: string }>();
    this.data.set(store, created);
    return created;
  }

  async put<T extends { id: string }>(store: StoreName, value: T): Promise<void> {
    this.bucket(store).set(value.id, value);
  }

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.bucket(store).get(key) as T | undefined;
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    return Array.from(this.bucket(store).values()) as T[];
  }

  async getAllByIndex<T>(store: StoreName, index: string, value: string): Promise<T[]> {
    const items = Array.from(this.bucket(store).values()) as Record<string, unknown>[];
    return items.filter((item) => item[index] === value) as T[];
  }

  async remove(store: StoreName, key: string): Promise<void> {
    this.bucket(store).delete(key);
  }

  async clear(): Promise<void> {
    this.bucket('sessions').clear();
    this.bucket('photos').clear();
  }
}

let backendPromise: Promise<KvBackend> | null = null;

export function getBackend(): Promise<KvBackend> {
  if (!backendPromise) {
    backendPromise = openDatabase()
      .then((db) => new IdbBackend(db) as KvBackend)
      .catch(() => new MemoryBackend() as KvBackend);
  }
  return backendPromise;
}

/** Chỉ dùng trong test: đặt lại backend. */
export function resetBackendForTests(): void {
  backendPromise = null;
}

/** Nhận diện lỗi hết dung lượng để báo đúng thay vì nói chung chung. */
export function isStorageQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: unknown }).name;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    (error as { code?: unknown }).code === 22
  );
}

/** Xin quyền lưu trữ bền vững — chỉ gọi khi người dùng chủ động bật tính năng lưu. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
