import { useEffect, useRef, useState } from 'react';
import type { ElementType, ReactNode } from 'react';
import { usePrefersReducedMotion } from '../state/StudioContext';

interface RevealProps {
  children: ReactNode;
  as?: ElementType;
  delay?: number;
  className?: string;
}

/** Hiện dần khi cuộn tới. Tôn trọng prefers-reduced-motion. */
export function Reveal({ children, as: Tag = 'div', delay = 0, className = '' }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    // Lưới an toàn: dù người dùng cuộn quá nhanh hoặc trình duyệt trì hoãn
    // callback, nội dung không bao giờ được phép nằm lại ở opacity 0.
    const fallback = window.setTimeout(() => setVisible(true), 1600);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            window.clearTimeout(fallback);
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { rootMargin: '0px 0px 12% 0px', threshold: 0.05 },
    );
    observer.observe(node);
    return () => {
      window.clearTimeout(fallback);
      observer.disconnect();
    };
  }, [reduced]);

  return (
    <Tag
      ref={ref}
      data-reveal=""
      data-visible={visible ? 'true' : 'false'}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={className}
    >
      {children}
    </Tag>
  );
}
