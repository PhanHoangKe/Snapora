import { TEMPLATES } from '../../../core/templates';
import { countSlots } from '../../../core/templates/types';
import { categoryLabel, templateName, useI18n } from '../../../i18n';
import { TemplateWireframe } from './TemplateWireframe';

interface FramesPanelProps {
  templateId: string;
  onSelect: (templateId: string) => void;
}

export function FramesPanel({ templateId, onSelect }: FramesPanelProps) {
  const { t, locale } = useI18n();

  return (
    <div>
      <p className="mb-4 text-caption leading-relaxed text-ink-3">{t('panel.frames.intro')}</p>
      <ul className="grid grid-cols-2 gap-2.5">
        {TEMPLATES.map((template) => {
          const active = template.id === templateId;
          return (
            <li key={template.id}>
              <button
                type="button"
                onClick={() => onSelect(template.id)}
                aria-pressed={active}
                className={[
                  'group block w-full rounded-sm border p-2 text-left transition-colors duration-200',
                  active
                    ? 'border-accent bg-accent-soft/50'
                    : 'border-line bg-paper hover:border-line-strong',
                ].join(' ')}
              >
                <div className="flex h-[92px] items-center justify-center">
                  <div className="max-h-full">
                    <div
                      className="mx-auto"
                      style={{
                        width: `${Math.min(78, (92 * template.width) / template.height)}px`,
                      }}
                    >
                      <TemplateWireframe template={template} />
                    </div>
                  </div>
                </div>
                <p className="mt-2 truncate text-caption font-medium text-ink">
                  {templateName(locale, template.id, template.name)}
                </p>
                <p className="label-sm mt-0.5 truncate text-ink-3">
                  {countSlots(template)} · {categoryLabel(locale, template.category)}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
