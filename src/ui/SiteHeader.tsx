import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import type { MessageKey } from '../i18n';
import { Wordmark } from './Wordmark';
import { buttonStyles } from './Button';
import { Icon } from './icons';
import { LanguageToggle } from './LanguageToggle';

const NAV: { labelKey: MessageKey; href: string; tint: string }[] = [
  { labelKey: 'nav.frames', href: '/#frames', tint: 'bg-rose' },
  { labelKey: 'nav.film', href: '/#film', tint: 'bg-lilac' },
  { labelKey: 'nav.together', href: '/together', tint: 'bg-sage-soft' },
  { labelKey: 'nav.privacy', href: '/#privacy', tint: 'bg-butter' },
];

export function SiteHeader() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  return (
    <>
      <header
        className={[
          'fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,box-shadow] duration-300',
          scrolled
            ? 'border-b border-line bg-paper/90 shadow-header backdrop-blur-md'
            : 'border-b border-transparent bg-transparent',
        ].join(' ')}
      >
        <div className="mx-auto flex h-[var(--header-h)] max-w-[1560px] items-center justify-between gap-8 px-5 md:px-10">
          <Wordmark />

          <nav aria-label={t('nav.primary')} className="hidden items-center gap-7 md:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                className="text-[0.8125rem] font-medium tracking-[0.01em] text-ink-2 transition-colors duration-200 hover:text-ink"
              >
                {t(item.labelKey)}
              </Link>
            ))}
            <Link
              to="/memories"
              className="text-[0.8125rem] font-medium tracking-[0.01em] text-ink-2 transition-colors duration-200 hover:text-ink"
            >
              {t('nav.memories')}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex">
              <LanguageToggle />
            </span>
            <div className="hidden sm:block">
              <Link to="/booth" className={buttonStyles('accent', 'sm')}>
                {t('nav.enterBooth')}
                <Icon name="arrow-up-right" size={13} />
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t('nav.openMenu')}
              aria-expanded={menuOpen}
              className="rounded-full p-2 transition-colors hover:bg-sand md:hidden"
            >
              <Icon name="menu" size={22} />
            </button>
          </div>
        </div>
      </header>

      {menuOpen ? (
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-paper text-ink md:hidden">
          <div className="grain-overlay" aria-hidden="true" />
          <div className="relative flex h-[var(--header-h)] items-center justify-between px-5">
            <Wordmark />
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label={t('nav.closeMenu')}
              className="rounded-full p-2 transition-colors hover:bg-sand"
            >
              <Icon name="close" size={22} />
            </button>
          </div>
          <nav aria-label={t('nav.mobile')} className="relative mt-4 flex flex-col px-5">
            {NAV.map((item, index) => (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between gap-4 border-t border-line py-4"
              >
                <span className="font-display text-[1.9rem] leading-tight">{t(item.labelKey)}</span>
                <span
                  className={`grid h-9 w-9 place-items-center rounded-full ${item.tint} font-mono text-micro text-ink-2`}
                >
                  0{index + 1}
                </span>
              </Link>
            ))}
            <Link
              to="/memories"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-between gap-4 border-t border-line py-4"
            >
              <span className="font-display text-[1.9rem] leading-tight">{t('nav.memories')}</span>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-peach font-mono text-micro text-ink-2">
                05
              </span>
            </Link>
            <Link
              to="/booth"
              className={`${buttonStyles('accent', 'lg')} mt-7 w-full`}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.enterBooth')}
              <Icon name="arrow-up-right" size={14} />
            </Link>
            <div className="mt-5 flex items-center justify-between border-t border-line pt-5">
              <span className="label-sm text-ink-3">{t('common.language')}</span>
              <LanguageToggle />
            </div>
          </nav>
        </div>
      ) : null}
    </>
  );
}
