import { FILM_PRESETS } from '../../../core/color/presets';
import { presetDescription, presetFamily, presetName, useI18n } from '../../../i18n';

interface FilmPanelProps {
  filterId: string;
  onSelect: (filterId: string) => void;
}

export function FilmPanel({ filterId, onSelect }: FilmPanelProps) {
  const { t, locale } = useI18n();
  const active = FILM_PRESETS.find((preset) => preset.id === filterId);

  return (
    <div>
      <p className="mb-4 text-caption leading-relaxed text-ink-3">{t('panel.film.intro')}</p>

      <ul className="space-y-1">
        {FILM_PRESETS.map((preset) => {
          const selected = preset.id === filterId;
          return (
            <li key={preset.id}>
              <button
                type="button"
                onClick={() => onSelect(preset.id)}
                aria-pressed={selected}
                className={[
                  'flex w-full items-center gap-3 rounded-sm border px-2 py-2 text-left transition-colors duration-200',
                  selected
                    ? 'border-accent bg-accent-soft/60'
                    : 'border-transparent hover:border-line hover:bg-paper',
                ].join(' ')}
              >
                <span className="flex h-9 w-9 shrink-0 overflow-hidden rounded-[3px] border border-line">
                  {preset.swatch.map((color, index) => (
                    <span
                      key={`${color}-${index}`}
                      className="block flex-1"
                      style={{ background: color }}
                    />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-caption font-medium text-ink">
                    {presetName(locale, preset.id, preset.name)}
                  </span>
                  <span className="label-sm block truncate text-ink-3">
                    {presetFamily(locale, preset.family)}
                  </span>
                </span>
                {selected ? (
                  <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-accent" />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {active ? (
        <p className="mt-4 border-t border-line pt-3 text-caption leading-relaxed text-ink-3">
          {presetDescription(locale, active.id, active.description)}
        </p>
      ) : null}
    </div>
  );
}
