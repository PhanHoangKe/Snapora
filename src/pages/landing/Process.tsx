import { useT } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { Reveal } from '../../ui/Reveal';
import { Eyebrow } from '../../ui/Wordmark';

const STEPS: {
  index: string;
  titleKey: MessageKey;
  bodyKey: MessageKey;
  tint: string;
}[] = [
  { index: '01', titleKey: 'process.step1.title', bodyKey: 'process.step1.body', tint: 'bg-rose/75' },
  { index: '02', titleKey: 'process.step2.title', bodyKey: 'process.step2.body', tint: 'bg-lilac/75' },
  {
    index: '03',
    titleKey: 'process.step3.title',
    bodyKey: 'process.step3.body',
    tint: 'bg-sage-soft/80',
  },
  { index: '04', titleKey: 'process.step4.title', bodyKey: 'process.step4.body', tint: 'bg-butter/80' },
];

export function Process() {
  const t = useT();

  return (
    <section className="relative mx-auto max-w-[1560px] px-5 py-20 md:px-10 md:py-28">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <Eyebrow>{t('process.eyebrow')}</Eyebrow>
          <h2 className="mt-5 max-w-[22ch] font-display text-[clamp(1.8rem,3.2vw,2.7rem)] leading-[1.05]">
            {t('process.title')}
          </h2>
        </div>
        <p className="max-w-xs text-sm leading-relaxed text-ink-2">{t('process.lead')}</p>
      </div>

      <ol className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((step, index) => (
          <li key={step.index}>
            <Reveal
              delay={index * 70}
              className={`group flex h-full flex-col rounded-lg border border-line/50 p-6 transition-transform duration-300 ease-[var(--ease-out-soft)] hover:-translate-y-1 md:p-7 ${step.tint}`}
            >
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-card/75 font-mono text-caption text-ink-2">
                  {step.index}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-ink/20 transition-colors group-hover:bg-accent" />
              </div>
              <h3 className="mt-8 font-display text-[1.55rem] leading-[1.1]">{t(step.titleKey)}</h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">{t(step.bodyKey)}</p>
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  );
}
