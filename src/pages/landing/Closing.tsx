import { Link } from 'react-router-dom';
import { useT } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { Icon } from '../../ui/icons';

export function Closing() {
  const t = useT();

  return (
    <section className="relative overflow-hidden border-t border-line bg-peach">
      <div className="grain-overlay" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-butter/70"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 left-[18%] h-64 w-64 rounded-full bg-rose/60"
      />

      <div className="relative mx-auto max-w-[1560px] px-5 py-24 md:px-10 md:py-32">
        <div className="flex flex-col items-start gap-12 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="label text-ink-3">{t('closing.kicker')}</p>
            <h2 className="mt-6 max-w-3xl font-display text-[clamp(2.4rem,5.6vw,4.6rem)] leading-[0.94] tracking-[-0.025em]">
              {t('closing.titleLine1')}
              <br />
              <em className="italic text-accent">{t('closing.titleLine2')}</em>
            </h2>
            <div className="mt-7 flex gap-1.5" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <span className="h-2 w-2 rounded-full bg-lilac" />
              <span className="h-2 w-2 rounded-full bg-sage" />
              <span className="h-2 w-2 rounded-full bg-card" />
            </div>
          </div>

          <div className="relative w-full max-w-xs rounded-lg border border-line/60 bg-card/80 p-6 shadow-print backdrop-blur-[1px]">
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-0 h-6 w-20 -translate-x-1/2 -translate-y-1/2 -rotate-2 tape"
            />
            <Link to="/booth" className={`${buttonStyles('accent', 'lg')} w-full`}>
              {t('closing.cta')}
              <Icon name="arrow-up-right" size={14} />
            </Link>
            <p className="mt-4 text-caption leading-relaxed text-ink-2">{t('closing.note')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
