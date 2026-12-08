import { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { Icon } from './icons';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: 'light' | 'dark';
  width?: 'sm' | 'md' | 'lg';
}

const WIDTHS = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' };

/** Hộp thoại có quản lý focus và đóng bằng Escape. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  tone = 'light',
  width = 'md',
}: DialogProps) {
  const t = useT();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>(
        'input, button, [href], select, textarea',
      );
      (target ?? panelRef.current)?.focus();
    }, 30);

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreRef.current?.focus?.();
    };
  }, [open, handleKeyDown]);

  if (!open || typeof document === 'undefined') return null;

  const surface =
    tone === 'dark'
      ? 'bg-night-2 text-night-ink border-line-night'
      : 'bg-card text-ink border-line';
  const muted = tone === 'dark' ? 'text-night-ink-2' : 'text-ink-2';

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/35 backdrop-blur-[3px]"
        style={{ animation: 'fade-in 200ms var(--ease-out-soft) both' }}
        tabIndex={-1}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`relative m-0 w-full ${WIDTHS[width]} rounded-t-lg border ${surface} p-6 shadow-lift sm:m-6 sm:rounded-lg sm:p-8`}
        style={{ animation: 'rise-in 320ms var(--ease-out-soft) both' }}
      >
        <div className="mb-5 flex items-start justify-between gap-6">
          <div>
            <h2 id={titleId} className="font-display text-[1.65rem] leading-tight">
              {title}
            </h2>
            {description ? (
              <p id={descId} className={`mt-2 max-w-md text-sm leading-relaxed ${muted}`}>
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="-mr-1 -mt-1 shrink-0 rounded-full p-2 opacity-50 transition-[opacity,background-color] hover:bg-sand hover:opacity-100"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        {children}
        {footer ? <div className="mt-7 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
