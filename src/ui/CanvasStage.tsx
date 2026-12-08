import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FilterCache } from '../core/render/filterCache';
import { templateName, useI18n } from '../i18n';
import { paintDocument } from '../core/render/renderer';
import type { Template } from '../core/templates/types';
import type { PhotoId, SnaporaDocument } from '../core/types';

interface CanvasStageProps {
  doc: SnaporaDocument;
  template: Template;
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  className?: string;
  showEmptySlots?: boolean;
  /** Lớp phủ tương tác (handle, hướng dẫn) nằm trên canvas. */
  children?: ReactNode;
  /** Giới hạn tỉ lệ điểm ảnh để không tốn bộ nhớ trên màn hình mật độ cao. */
  maxDpr?: number;
  /**
   * Cạnh dài tối đa của bitmap sau khi lọc. Để trống cho màn hình chỉnh sửa để
   * preview dùng đúng bitmap sẽ dùng khi export.
   */
  filterMaxEdge?: number;
  /** Chia sẻ cache giữa nhiều stage (dùng cho lưới thumbnail). */
  filterCache?: FilterCache;
}

/**
 * Render document lên canvas, tự co giãn theo khung chứa.
 *
 * Đây là con đường preview duy nhất — cùng hàm `paintDocument` với export,
 * nên bố cục hiển thị và tệp xuất không thể khác nhau.
 */
export function CanvasStage({
  doc,
  template,
  photos,
  className = '',
  showEmptySlots = true,
  children,
  maxDpr = 2,
  filterMaxEdge,
  filterCache,
}: CanvasStageProps) {
  const { locale } = useI18n();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const localCacheRef = useRef<FilterCache | null>(null);
  const [width, setWidth] = useState(0);

  if (localCacheRef.current === null) localCacheRef.current = new FilterCache(16);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return;

    const update = () => setWidth(node.clientWidth);
    update();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }

    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const targetWidth = Math.max(1, Math.round(width * dpr));
    const targetHeight = Math.max(1, Math.round((targetWidth * template.height) / template.width));

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    const cache = filterCache ?? localCacheRef.current;
    if (!cache) return;

    paintDocument(canvas, doc, template, {
      photos,
      filterCache: cache,
      showEmptySlots,
      filterMaxEdge,
      locale,
    });
  }, [doc, template, photos, width, showEmptySlots, maxDpr, filterMaxEdge, filterCache, locale]);

  return (
    <div
      ref={wrapperRef}
      className={`relative w-full ${className}`}
      style={{ aspectRatio: `${template.width} / ${template.height}` }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={templateName(locale, template.id, template.name)}
      />
      {children}
    </div>
  );
}
