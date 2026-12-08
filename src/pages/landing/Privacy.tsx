import { useT } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import type { IconName } from '../../ui/icons';
import { Reveal } from '../../ui/Reveal';
import { Eyebrow } from '../../ui/Wordmark';

const ITEMS: { icon: IconName; titleKey: MessageKey; bodyKey: MessageKey; tint: string }[] = [
  {
    icon: 'shield',
    titleKey: 'privacy.item1.title',
    bodyKey: 'privacy.item1.body',
    tint: 'bg-sage-soft/80',
  },
  {
    icon: 'clock',
    titleKey: 'privacy.item2.title',
    bodyKey: 'privacy.item2.body',
    tint: 'bg-butter/75',
  },
  {
    icon: 'trash',
    titleKey: 'privacy.item3.title',
    bodyKey: 'privacy.item3.body',
    tint: 'bg-rose/70',
  },
];

export function Privacy() {
  const t = useT();

  return (
    <section id="privacy" className="scroll-mt-24 bg-paper">
      <div className="mx-auto max-w-[1560px] px-5 py-20 md:px-10 md:py-28">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-4">
            <Eyebrow>{t('privacy.eyebrow')}</Eyebrow>
            <h2 className="mt-5 max-w-[15ch] font-display text-[clamp(1.8rem,3.1vw,2.6rem)] leading-[1.05]">
              {t('privacy.titleLine1')}
              <br />
              <em className="italic text-accent">{t('privacy.titleLine2')}</em>
            </h2>
            <span className="mt-7 inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-label text-ink-2">
              <span className="h-1.5 w-1.5 rounded-full bg-sage" />
              {t('footer.principleLocal')}
            </span>
          </div>

          <div className="lg:col-span-8">
            <ul className="grid gap-3 sm:grid-cols-3">
              {ITEMS.map((item, index) => (
                <li key={item.titleKey}>
                  <Reveal
                    delay={index * 80}
                    className={`flex h-full flex-col rounded-lg border border-line/50 p-6 ${item.tint}`}
                  >
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-card/80 text-accent">
                      <Icon name={item.icon} size={19} />
                    </span>
                    <h3 className="mt-6 font-display text-[1.35rem] leading-tight">
                      {t(item.titleKey)}
                    </h3>
                    <p className="mt-2.5 text-caption leading-relaxed text-ink-2">
                      {t(item.bodyKey)}
                    </p>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
