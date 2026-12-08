import { useT } from '../../i18n';

/** Dải chữ chạy — một dải giấy hồng phấn giữa hai phần nội dung. */
export function Marquee() {
  const t = useT();
  const phrase = t('marquee.phrase');
  const items = Array.from({ length: 4 }, (_, index) => index);

  return (
    <section aria-hidden="true" className="relative overflow-hidden border-y border-line bg-rose">
      <div className="grain-overlay" aria-hidden="true" />
      <div className="relative flex w-max animate-marquee items-center gap-10 py-5 md:py-6">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex items-center gap-10">
            {items.map((item) => (
              <div key={`${copy}-${item}`} className="flex items-center gap-10">
                <span className="whitespace-nowrap font-display text-[clamp(1.35rem,2.6vw,2.1rem)] tracking-[-0.01em] text-ink">
                  {phrase}
                </span>
                <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
