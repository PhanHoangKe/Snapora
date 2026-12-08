import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getTemplate } from '../../core/templates';
import { countSlots } from '../../core/templates/types';
import { FILM_PRESETS } from '../../core/color/presets';
import { TEMPLATES } from '../../core/templates';
import { buildDemoDocument, useDemoPhotos } from '../../demo/demoContent';
import { useI18n, usePageMeta, templateName } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { CanvasStage } from '../../ui/CanvasStage';
import { FitStage } from '../../ui/FitStage';
import { Icon } from '../../ui/icons';

export function Hero() {
  const { t, tp, locale } = useI18n();
  usePageMeta('hero.eyebrow', 'hero.body');

  const { photos } = useDemoPhotos();
  const strip = useMemo(() => getTemplate('korean-four-cut'), []);
  const print = useMemo(() => getTemplate('polaroid'), []);
  const stripDoc = useMemo(
    () => buildDemoDocument('korean-four-cut', 'portra', t('layers.captionPlaceholder')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale],
  );
  const printDoc = useMemo(
    () => buildDemoDocument('polaroid', 'warm-vintage', t('layers.captionPlaceholder')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale],
  );

  const facts = [
    tp('hero.factFrames', TEMPLATES.length),
    tp('hero.factPresets', FILM_PRESETS.length),
    t('hero.factWatermark'),
    t('hero.factLocal'),
  ];

  return (
    <section className="relative overflow-hidden pb-10 pt-[calc(var(--header-h)+2.5rem)] md:pb-16 md:pt-[calc(var(--header-h)+4rem)]">
      {/* Ba mảng giấy màu, đặt lệch như một tấm collage — không dùng gradient. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-36 h-[26rem] w-[26rem] rounded-full bg-peach/70 md:-right-16 md:h-[34rem] md:w-[34rem]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-32 bottom-0 h-[18rem] w-[18rem] rounded-full bg-sage-soft/60 md:h-[24rem] md:w-[24rem]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[42%] top-24 hidden h-24 w-24 rotate-12 rounded-[2rem] bg-butter/80 lg:block"
      />
      <div className="grain-overlay" aria-hidden="true" />

      <div className="relative mx-auto max-w-[1560px] px-5 md:px-10">
        <div className="grid items-center gap-14 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7 xl:col-span-6">
            <div className="reveal" style={{ animationDelay: '40ms' }}>
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-label font-semibold uppercase tracking-[0.1em] text-ink-2 shadow-hairline">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t('hero.eyebrow')}
              </span>
            </div>

            <h1
              className="reveal mt-7 font-display text-[clamp(2.4rem,5vw,4.5rem)] leading-[0.98] tracking-[-0.025em]"
              style={{ animationDelay: '90ms' }}
            >
              {t('hero.titleLine1')}
              <br />
              <em className="italic text-accent">{t('hero.titleLine2')}</em>
            </h1>

            <p
              className="reveal mt-7 max-w-[33rem] text-base leading-[1.72] text-ink-2"
              style={{ animationDelay: '160ms' }}
            >
              {t('hero.body')}
            </p>

            <div
              className="reveal mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center"
              style={{ animationDelay: '220ms' }}
            >
              <Link to="/booth" className={buttonStyles('accent', 'lg')}>
                {t('hero.ctaPrimary')}
                <Icon name="arrow-up-right" size={14} />
              </Link>
              <a href="#frames" className={buttonStyles('ghost', 'lg')}>
                {t('hero.ctaSecondary')}
              </a>
            </div>

            <ul
              className="reveal mt-12 flex flex-wrap gap-x-5 gap-y-3"
              style={{ animationDelay: '300ms' }}
              aria-label={t('hero.factsLabel')}
            >
              {facts.map((fact, index) => (
                <li key={fact} className="flex items-center gap-2 text-caption text-ink-2">
                  <span
                    className={[
                      'h-1.5 w-1.5 rounded-full',
                      index === 0
                        ? 'bg-accent'
                        : index === 1
                          ? 'bg-sage'
                          : index === 2
                            ? 'bg-ink-3'
                            : 'bg-butter',
                    ].join(' ')}
                  />
                  {fact}
                </li>
              ))}
            </ul>
          </div>

          {/* Bàn in ảnh: dải 4 khung trên giấy lilac và một bản polaroid chồng lên. */}
          <div className="relative lg:col-span-5 xl:col-span-6">
            <div
              className="reveal relative mx-auto w-full max-w-[520px]"
              style={{ animationDelay: '180ms' }}
            >
              <div
                aria-hidden="true"
                className="absolute -right-5 -top-7 h-[55%] w-[62%] rotate-[3deg] rounded-[2rem] bg-lilac md:-right-8"
              />
              <div
                aria-hidden="true"
                className="absolute -left-6 bottom-10 h-24 w-40 rounded-full bg-butter md:h-28 md:w-48"
              />

              <div className="relative h-[min(54vh,490px)]">
                <div className="absolute inset-y-0 left-1/2 w-[52%] -translate-x-1/2 -rotate-[1.6deg] transition-transform duration-700 ease-[var(--ease-out-soft)] hover:rotate-0">
                  <div className="absolute left-1/2 top-0 z-10 h-7 w-20 -translate-x-1/2 -translate-y-1/2 -rotate-2 rounded-[2px] tape" />
                  <FitStage aspect={strip.width / strip.height}>
                    <div className="h-full w-full overflow-hidden rounded-[6px] shadow-lift">
                      <CanvasStage
                        doc={stripDoc}
                        template={strip}
                        photos={photos}
                        showEmptySlots={false}
                        filterMaxEdge={720}
                      />
                    </div>
                  </FitStage>
                </div>

                <div className="absolute bottom-[-3%] left-0 w-[38%] rotate-[5deg] transition-transform duration-700 ease-[var(--ease-out-soft)] hover:rotate-[1deg] sm:left-1">
                  <div className="absolute left-1/2 top-0 z-10 h-6 w-16 -translate-x-1/2 -translate-y-1/2 rotate-1 rounded-[2px] tape" />
                  <div className="overflow-hidden rounded-[6px] shadow-print">
                    <CanvasStage
                      doc={printDoc}
                      template={print}
                      photos={photos}
                      showEmptySlots={false}
                      filterMaxEdge={480}
                    />
                  </div>
                </div>
              </div>

              <div className="relative mt-8 flex items-center justify-center gap-3">
                <span className="h-px w-8 bg-line-strong" />
                <p className="text-caption text-ink-2">
                  {t('hero.caption', {
                    template: templateName(locale, strip.id, strip.name),
                    shots: tp('unit.shots', countSlots(strip)),
                  })}
                </p>
                <span className="h-px w-8 bg-line-strong" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
