import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FILM_PRESETS, getPreset } from '../../core/color/presets';
import { presetDescription, presetFamily, presetName, useI18n } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { FilterPreview } from '../../ui/FilterPreview';
import { Icon } from '../../ui/icons';
import { Eyebrow } from '../../ui/Wordmark';

export function FilmSection() {
  const { t, locale } = useI18n();
  const [activeId, setActiveId] = useState('cinema');
  const active = getPreset(activeId);
  const activeName = presetName(locale, active.id, active.name);

  return (
    <section id="film" className="relative scroll-mt-24 px-4 py-8 sm:px-5 md:px-10 md:py-12">
      <div className="relative mx-auto max-w-[1480px] overflow-hidden rounded-xl border border-line bg-lilac/70">
        <div className="grain-overlay" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-rose/70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-butter/60"
        />

        <div className="relative grid gap-12 px-5 py-12 sm:px-8 md:py-16 lg:grid-cols-12 lg:gap-14 lg:px-12">
          <div className="lg:col-span-5">
            <Eyebrow>{t('film.eyebrow')}</Eyebrow>
            <h2 className="mt-5 max-w-[16ch] font-display text-[clamp(1.9rem,3.3vw,2.8rem)] leading-[1.04]">
              {t('film.title')}
            </h2>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-ink-2">{t('film.lead')}</p>

            <div className="mt-9" role="group" aria-label={t('film.choose')}>
              <ul className="grid grid-cols-2 gap-2">
                {FILM_PRESETS.map((preset) => {
                  const selected = preset.id === activeId;
                  return (
                    <li key={preset.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(preset.id)}
                        aria-pressed={selected}
                        className={[
                          'flex w-full items-center gap-2.5 rounded-sm border px-2.5 py-2.5 text-left transition-[background-color,border-color,box-shadow] duration-200',
                          selected
                            ? 'border-accent/60 bg-card shadow-print'
                            : 'border-line/70 hover:border-line-strong hover:bg-card/60',
                        ].join(' ')}
                      >
                        <span className="flex h-7 w-3.5 shrink-0 overflow-hidden rounded-[2px]">
                          {preset.swatch.map((color, index) => (
                            <span
                              key={`${color}-${index}`}
                              className="block flex-1"
                              style={{ background: color }}
                            />
                          ))}
                        </span>
                        <span
                          className={`truncate text-caption ${
                            selected ? 'font-medium text-ink' : 'text-ink-2'
                          }`}
                        >
                          {presetName(locale, preset.id, preset.name)}
                        </span>
                        {selected ? (
                          <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7">
            <figure>
              <div className="rounded-lg border border-line/60 bg-card p-2 shadow-lift sm:p-3">
                <div className="overflow-hidden rounded-sm">
                  <FilterPreview
                    src="/demo/frame-03.jpg"
                    filterId={active.id}
                    maxEdge={1100}
                    alt={t('film.sampleAlt', { name: activeName })}
                  />
                </div>
              </div>
              <figcaption className="mt-5 flex flex-wrap items-baseline justify-between gap-3 border-t border-line pt-4">
                <div>
                  <p className="font-display text-[1.4rem] leading-none">{activeName}</p>
                  <p className="mt-2 max-w-md text-caption leading-relaxed text-ink-2">
                    {presetDescription(locale, active.id, active.description)}
                  </p>
                </div>
                <span className="label-sm text-ink-3">{presetFamily(locale, active.family)}</span>
              </figcaption>
            </figure>

            <div className="mt-8">
              <Link to="/booth" className={buttonStyles('primary', 'md')}>
                {t('film.tryCta')}
                <Icon name="arrow-up-right" size={13} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
