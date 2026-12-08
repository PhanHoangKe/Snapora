import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

interface FitStageProps {
  /** Tỷ lệ rộng/cao của nội dung bên trong. */
  aspect: number;
  children: ReactNode;
  className?: string;
  /** Khoảng đệm tối thiểu quanh nội dung, px. */
  padding?: number;
}

/**
 * Đặt nội dung vào giữa khung chứa với kích thước pixel chính xác.
 *
 * Khung chứa phải có chiều cao xác định. Cách này tránh được lỗi kinh điển của
 * `aspect-ratio` + `w-full`: với template dài, chiều cao suy ra từ chiều rộng sẽ
 * vượt khỏi màn hình.
 */
export function FitStage({ aspect, children, className = '', padding = 0 }: FitStageProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const update = () => {
      const rect = node.getBoundingClientRect();
      const availableWidth = Math.max(0, rect.width - padding * 2);
      const availableHeight = Math.max(0, rect.height - padding * 2);
      if (availableWidth <= 0 || availableHeight <= 0) {
        setSize({ width: 0, height: 0 });
        return;
      }
      const scale = Math.min(availableWidth / aspect, availableHeight);
      setSize({
        width: Math.max(1, Math.round(scale * aspect)),
        height: Math.max(1, Math.round(scale)),
      });
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [aspect, padding]);

  return (
    <div ref={ref} className={`flex h-full w-full items-center justify-center ${className}`}>
      {size.width > 0 ? (
        <div style={{ width: size.width, height: size.height }} className="relative">
          {children}
        </div>
      ) : null}
    </div>
  );
}
