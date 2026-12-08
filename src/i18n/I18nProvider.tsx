import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  DEFAULT_LOCALE,
  LOCALE_TAG,
  LOCALES,
  createPluralTranslator,
  createTranslator,
  formatDate,
  formatNumber,
} from './core';
import type { Locale, Translate, TranslatePlural } from './core';

const STORAGE_KEY = 'snapora.locale';

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/**
 * Đọc lựa chọn đã lưu. Không bao giờ dựa vào ngôn ngữ trình duyệt: lần truy cập
 * đầu tiên luôn là tiếng Việt, đúng như thiết kế sản phẩm.
 */
function readStoredLocale(): Locale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Chế độ riêng tư có thể chặn localStorage — dùng mặc định.
  }
  return DEFAULT_LOCALE;
}

export interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  tp: TranslatePlural;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (timestamp: number, options?: Intl.DateTimeFormatOptions) => string;
  /** Nhãn BCP-47 dùng cho thuộc tính lang và Intl. */
  tag: string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Không lưu được vẫn đổi ngôn ngữ trong phiên hiện tại.
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    // `lang` là ngôn ngữ của *nội dung*, không phải vùng định dạng số/ngày.
    // Dùng mã hai ký tự để trình đọc màn hình chọn đúng giọng và để thuộc tính
    // này khớp với `index.html` trước khi React kịp gắn.
    root.lang = locale;
    root.setAttribute('data-locale', locale);
  }, [locale]);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale,
      t: createTranslator(locale),
      tp: createPluralTranslator(locale),
      formatNumber: (v, options) => formatNumber(locale, v, options),
      formatDate: (ts, options) => formatDate(locale, ts, options),
      tag: LOCALE_TAG[locale],
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>.');
  return value;
}

/** Chỉ lấy hàm dịch — tiện cho component chỉ cần `t`. */
export function useT(): Translate {
  return useI18n().t;
}

/**
 * Cập nhật tiêu đề trang, mô tả và metadata theo ngôn ngữ đang chọn.
 * Mỗi trang khai báo khoá của mình nên metadata luôn khớp nội dung.
 */
export function usePageMeta(titleKey: Parameters<Translate>[0], descriptionKey: Parameters<Translate>[0]) {
  const { t, locale } = useI18n();

  useEffect(() => {
    const title = `${t(titleKey)} — Snapora`;
    document.title = title;

    const setMeta = (selector: string, attribute: string, value: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement('meta');
        const [name, content] = selector.replace(/[[\]"]/g, '').split('=');
        if (name && content) element.setAttribute(name, content);
        document.head.appendChild(element);
      }
      element.setAttribute(attribute, value);
    };

    setMeta('meta[name="description"]', 'content', t(descriptionKey));
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', t(descriptionKey));
    setMeta('meta[property="og:locale"]', 'content', locale === 'vi' ? 'vi_VN' : 'en_GB');
  }, [descriptionKey, locale, t, titleKey]);
}
