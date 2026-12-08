import { applyFilterToImageData, createCanvas, get2d } from '../color/apply';
import type { CompiledFilter } from '../color/pipeline';
import { sourceSize } from './geometry';

export interface ResolvedPhoto {
  image: CanvasImageSource;
  width: number;
  height: number;
}

const DEFAULT_MAX_EDGE = 2600;

/**
 * Cache ảnh đã áp bộ lọc.
 *
 * Bộ lọc được áp một lần trên ảnh gốc, sau đó dùng lại cho cả preview và export.
 * Với màn hình chỉnh sửa, `maxEdge` để mặc định nên ảnh xem trước và ảnh xuất dùng
 * **cùng một bitmap** — không thể lệch màu hay lệch hạt.
 * Ảnh thumbnail trong thư viện truyền `maxEdge` nhỏ hơn để tiết kiệm bộ nhớ; phép
 * toán màu vẫn là cùng một LUT, chỉ mật độ hạt là khác theo độ phân giải.
 */
export class FilterCache {
  private readonly map = new Map<string, HTMLCanvasElement>();

  constructor(private readonly limit = 12) {}

  resolve(
    photoId: string,
    source: CanvasImageSource,
    filter: CompiledFilter,
    maxEdge = DEFAULT_MAX_EDGE,
  ): ResolvedPhoto {
    const size = sourceSize(source);

    if (filter.neutral) {
      return { image: source, width: size.width, height: size.height };
    }

    const bucket = Math.round(maxEdge);
    const key = `${photoId}|${filter.key}|${bucket}`;
    const cached = this.map.get(key);
    if (cached) {
      // Làm mới vị trí trong LRU.
      this.map.delete(key);
      this.map.set(key, cached);
      return { image: cached, width: cached.width, height: cached.height };
    }

    const longest = Math.max(size.width, size.height) || 1;
    const ratio = Math.min(1, maxEdge / longest);
    const width = Math.max(1, Math.round(size.width * ratio));
    const height = Math.max(1, Math.round(size.height * ratio));

    const canvas = createCanvas(width, height);
    const ctx = get2d(canvas);
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    applyFilterToImageData(imageData, filter);
    ctx.putImageData(imageData, 0, 0);

    this.map.set(key, canvas);
    while (this.map.size > this.limit) {
      const oldestKey = this.map.keys().next();
      if (oldestKey.done) break;
      const evicted = this.map.get(oldestKey.value);
      this.map.delete(oldestKey.value);
      if (evicted) {
        // Giải phóng bộ nhớ GPU/CPU của canvas bị loại.
        evicted.width = 0;
        evicted.height = 0;
      }
    }

    return { image: canvas, width, height };
  }

  clear(): void {
    for (const canvas of this.map.values()) {
      canvas.width = 0;
      canvas.height = 0;
    }
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}
