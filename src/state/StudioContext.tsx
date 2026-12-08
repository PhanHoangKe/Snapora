import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { SnaporaDocument } from '../core/types';
import { StudioStore } from './studioStore';

const StudioContext = createContext<StudioStore | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<StudioStore | null>(null);
  if (storeRef.current === null) storeRef.current = new StudioStore();
  const store = storeRef.current;

  useEffect(() => {
    return () => {
      store.flushSave();
    };
  }, [store]);

  return <StudioContext.Provider value={store}>{children}</StudioContext.Provider>;
}

export function useStudioStore(): StudioStore {
  const store = useContext(StudioContext);
  if (!store) throw new Error('useStudioStore must be used inside <StudioProvider>.');
  return store;
}

export interface StudioSnapshot {
  doc: SnaporaDocument;
  canUndo: boolean;
  canRedo: boolean;
  version: number;
}

/** Đăng ký document với React. Mọi component đọc cùng một nguồn dữ liệu. */
export function useStudioDocument(): StudioSnapshot {
  const store = useStudioStore();
  const version = useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);

  return useMemo(
    () => ({
      doc: store.document,
      canUndo: store.canUndo,
      canRedo: store.canRedo,
      version,
    }),
    // version thay đổi mỗi lần document cập nhật.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, store],
  );
}

/** Theo dõi một giá trị media query. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const media = window.matchMedia(query);
    const handler = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(media.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, [query]);

  return matches;
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}
