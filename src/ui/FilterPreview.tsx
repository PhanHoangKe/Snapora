import { useEffect, useRef } from 'react';
import { compileFilter } from '../core/color/pipeline';
import { getPreset } from '../core/color/presets';
import { renderFiltered } from '../core/color/apply';
import type { PhotoAdjustment } from '../core/types';

interface FilterPreviewProps {
  src: string;
  filterId: string;
  className?: string;
  /** Cạnh dài tối đa của canvas — đủ nét cho kích thước hiển thị. */
  maxEdge?: number;
  adjustment?: PhotoAdjustment | null;
  alt?: string;
}

/**
 * Hiển thị một ảnh đã áp bộ lọc.
 *
 * Dùng đúng pipeline màu của sản phẩm (không dùng CSS filter), nên màu trong
 * phần giới thiệu, trong editor và trong tệp xuất là một.
 */
export function FilterPreview({
  src,
  filterId,
  className = '',
  maxEdge = 900,
  adjustment,
  alt = '',
}: FilterPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';

    const paint = () => {
      if (cancelled) return;
      const natural = image.naturalWidth || 4;
      const naturalHeight = image.naturalHeight || 3;
      const ratio = Math.min(1, maxEdge / Math.max(natural, naturalHeight));
      const width = Math.max(1, Math.round(natural * ratio));
      const height = Math.max(1, Math.round(naturalHeight * ratio));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const filter = compileFilter(getPreset(filterId), adjustment);
      if (filter.neutral) {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);
        return;
      }
      renderFiltered(image, canvas, filter);
    };

    image.onload = paint;
    image.src = src;

    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [src, filterId, maxEdge, adjustment]);

  return (
    <canvas
      ref={canvasRef}
      className={`h-full w-full object-cover ${className}`}
      role="img"
      aria-label={alt}
    />
  );
}
