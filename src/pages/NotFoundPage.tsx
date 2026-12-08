import { Link } from 'react-router-dom';
import { usePageMeta, useT } from '../i18n';
import { buttonStyles } from '../ui/Button';
import { Icon } from '../ui/icons';
import { Wordmark } from '../ui/Wordmark';

export function NotFoundPage() {
  const t = useT();
  usePageMeta('notFound.titleLine1', 'notFound.body');

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-paper px-6 py-16 text-center">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute -left-24 top-[16%] h-48 w-48 rounded-full bg-rose/60 sm:-left-14 sm:h-56 sm:w-56 sm:bg-rose/70" />
        <span className="absolute -right-12 bottom-[10%] h-40 w-40 rotate-12 rounded-md bg-lilac/70 sm:-right-10 sm:bottom-[12%] sm:h-44 sm:w-44 sm:bg-lilac/80" />
        <span className="absolute right-[18%] top-[16%] hidden h-24 w-20 rotate-6 rounded-xs border border-line bg-card shadow-print sm:block">
          <span className="tape absolute -top-2 left-1/2 h-3.5 w-9 -translate-x-1/2 -rotate-3 rounded-[1px]" />
        </span>
      </div>

      <div className="relative">
        <Wordmark size="lg" />
        <p className="label mt-10 text-ink-3">{t('notFound.code')}</p>
        <h1 className="mt-4 font-display text-[clamp(2.4rem,6vw,4.5rem)] leading-[1]">
          {t('notFound.titleLine1')}
          <br />
          <em className="italic">{t('notFound.titleLine2')}</em>
        </h1>
        <p className="mx-auto mt-5 max-w-sm text-sm leading-relaxed text-ink-2">
          {t('notFound.body')}
        </p>
        <Link to="/" className={`${buttonStyles('primary', 'md')} mt-8`}>
          {t('notFound.cta')}
          <Icon name="arrow-up-right" size={13} />
        </Link>
      </div>
    </div>
  );
}
