import { useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FilterCache } from '../../core/render/filterCache';
import { TEMPLATES } from '../../core/templates';
import { countSlots } from '../../core/templates/types';
import type { Template } from '../../core/templates/types';
import { buildDemoDocument, useDemoPhotos } from '../../demo/demoContent';
import { categoryLabel, templateName, useI18n } from '../../i18n';
import { CanvasStage } from '../../ui/CanvasStage';
import { Eyebrow } from '../../ui/Wordmark';

/** Chiều cao "kệ" chung: mọi bản in đứng trên cùng một đường chân. */
const SHELF = 292;
const MAX_W = 168;

function TemplateCard({
  template,
  cache,
  index,
}: {
  template: Template;
  cache: FilterCache;
  index: number;
}) {
  const { t, tp, locale } = useI18n();
  const { photos } = useDemoPhotos();
  const doc = useMemo(
    () => buildDemoDocument(template.id, undefined, t('layers.captionPlaceholder')),
    [template.id, t],
  );

  const scale = Math.min(MAX_W / template.width, SHELF / template.height);
  const width = Math.round(template.width * scale);
  const height = Math.round(template.height * scale);
  // Bề rộng cột co theo tỷ lệ khung: dải dọc mảnh, khung ngang rộng.
  const cardWidth = Math.max(124, width + 20);

  return (
    <li className="snap-item shrink-0">
      <Link
        to={`/booth?template=${template.id}`}
        className="group block focus-visible:outline-offset-4"
        style={{ width: cardWidth }}
      >
        <div className="flex items-end justify-center" style={{ height: SHELF }}>
          <div
            style={{ width, height }}
            className="relative overflow-hidden rounded-[3px] shadow-print transition-transform duration-500 ease-[var(--ease-out-soft)] group-hover:-translate-y-2 group-hover:rotate-[0.6deg]"
          >
            <CanvasStage
              doc={doc}
              template={template}
              photos={photos}
              showEmptySlots={false}
              filterCache={cache}
              filterMaxEdge={520}
              maxDpr={1.5}
            />
          </div>
        </div>
        <div className="mt-4 flex items-start gap-2.5">
          <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-card font-mono text-[0.55rem] text-ink-3">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-medium text-ink">
              {templateName(locale, template.id, template.name)}
            </span>
            <span className="mt-1 block text-caption text-ink-3">
              {categoryLabel(locale, template.category)} · {tp('unit.shots', countSlots(template))}
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}

export function FramesGallery() {
  const { t, tp } = useI18n();
  const cacheRef = useRef<FilterCache | null>(null);
  if (cacheRef.current === null) cacheRef.current = new FilterCache(28);

  return (
    <section id="frames" className="relative scroll-mt-24 border-y border-line bg-sand">
      <div className="grain-overlay" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1560px] px-5 py-20 md:px-10 md:py-28">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <Eyebrow>{t('frames.eyebrow')}</Eyebrow>
            <h2 className="mt-5 max-w-[22ch] font-display text-[clamp(1.8rem,3.2vw,2.7rem)] leading-[1.05]">
              {tp('frames.title', TEMPLATES.length)}
            </h2>
          </div>
          <p className="max-w-xs text-sm leading-relaxed text-ink-2">{t('frames.lead')}</p>
        </div>

        <div className="snap-row no-scrollbar -mx-5 mt-14 overflow-x-auto px-5 pb-2 md:-mx-10 md:px-10">
          <ul className="flex w-max items-end gap-7">
            {TEMPLATES.map((template, index) => (
              <TemplateCard
                key={template.id}
                template={template}
                cache={cacheRef.current as FilterCache}
                index={index}
              />
            ))}
          </ul>
        </div>

        <div className="mt-9 flex items-center gap-3 text-ink-3">
          <span className="label-sm">{t('frames.scrollHint')}</span>
          <span className="h-[3px] w-16 rounded-full bg-accent/50" />
        </div>
      </div>
    </section>
  );
}
