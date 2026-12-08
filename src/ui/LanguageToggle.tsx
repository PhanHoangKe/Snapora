import { LOCALES, useI18n } from '../i18n';
import type { Locale } from '../i18n';

const LABEL: Record<Locale, string> = { vi: 'VI', en: 'EN' };

/**
 * Chuyển đổi ngôn ngữ tại chỗ.
 *
 * Chỉ đổi state của provider nên không component nào bị remount — camera, phiên
 * chụp và lịch sử undo giữ nguyên. Nhãn dùng mã ngôn ngữ hai ký tự để không làm
 * xô lệch bố cục header khi đổi ngôn ngữ.
 */
export function LanguageToggle({
  tone = 'light',
  className = '',
}: {
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const { locale, setLocale, t } = useI18n();

  const frame =
    tone === 'dark' ? 'border-line-night text-night-ink' : 'border-line text-ink';
  const idle =
    tone === 'dark' ? 'text-night-ink/60 hover:text-night-ink' : 'text-ink-3 hover:text-ink';
  const active =
    tone === 'dark' ? 'bg-paper text-ink' : 'bg-ink text-paper';

  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={`inline-flex items-stretch gap-0.5 rounded-full border p-0.5 ${frame} ${className}`}
    >
      {LOCALES.map((item) => {
        const selected = item === locale;
        return (
          <button
            key={item}
            type="button"
            onClick={() => setLocale(item)}
            aria-pressed={selected}
            aria-label={`${LABEL[item]} — ${
              item === 'vi' ? t('common.switchToVietnamese') : t('common.switchToEnglish')
            }`}
            lang={item === 'vi' ? 'vi' : 'en'}
            className={[
              'grid h-7 w-8 place-items-center rounded-full font-sans text-label font-semibold tracking-[0.04em] transition-colors duration-200',
              selected ? active : idle,
            ].join(' ')}
          >
            {LABEL[item]}
          </button>
        );
      })}
    </div>
  );
}
