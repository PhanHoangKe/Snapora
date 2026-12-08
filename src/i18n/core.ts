import { en } from './locales/en';
import { vi } from './locales/vi';
import type { MessageKey, Messages } from './locales/vi';

/**
 * Lõi i18n — không phụ thuộc React để có thể dùng ở cả tầng render ảnh.
 *
 * Tiếng Việt là nguồn chuẩn: `MessageKey` suy ra từ chính từ điển tiếng Việt,
 * còn từ điển tiếng Anh được khai báo kiểu `Messages` nên thiếu khoá là lỗi
 * biên dịch, không phải chuỗi rơi về tiếng Việt trong im lặng.
 */

export type Locale = 'vi' | 'en';

export const LOCALES: readonly Locale[] = ['vi', 'en'];

/** Ngôn ngữ mặc định — không phụ thuộc ngôn ngữ trình duyệt. */
export const DEFAULT_LOCALE: Locale = 'vi';

export const DICTIONARIES: Record<Locale, Messages> = { vi, en };

export const LOCALE_TAG: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB' };

export type TranslationParams = Record<string, string | number>;

/** Các khoá có hai biến thể số nhiều. */
export type PluralBase =
  | 'unit.shots'
  | 'unit.people'
  | 'unit.layouts'
  | 'hero.factFrames'
  | 'hero.factPresets'
  | 'frames.title';

const INTERPOLATION = /\{(\w+)\}/g;

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(INTERPOLATION, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

function lookup(locale: Locale, key: MessageKey): string | undefined {
  const value = DICTIONARIES[locale][key];
  if (typeof value === 'string' && value.length > 0) return value;
  return undefined;
}

/** Dịch một khoá. Rơi về tiếng Việt nếu bản dịch thiếu, rồi mới tới chính khoá. */
export function translate(locale: Locale, key: MessageKey, params?: TranslationParams): string {
  const value = lookup(locale, key) ?? lookup(DEFAULT_LOCALE, key);
  if (value === undefined) return key;
  return interpolate(value, params);
}

/** Chọn biến thể số nhiều theo ngôn ngữ, có cùng cơ chế rơi về. */
export function translatePlural(
  locale: Locale,
  base: PluralBase,
  count: number,
  params?: TranslationParams,
): string {
  const form = new Intl.PluralRules(LOCALE_TAG[locale]).select(count);
  const suffix = form === 'one' ? 'one' : 'other';
  const key = `${base}.${suffix}` as MessageKey;
  return translate(locale, key, { count, ...params });
}

export type Translate = (key: MessageKey, params?: TranslationParams) => string;
export type TranslatePlural = (base: PluralBase, count: number, params?: TranslationParams) => string;

export function createTranslator(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params);
}

export function createPluralTranslator(locale: Locale): TranslatePlural {
  return (base, count, params) => translatePlural(locale, base, count, params);
}

/** Định dạng số theo ngôn ngữ đang chọn. */
export function formatNumber(
  locale: Locale,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(LOCALE_TAG[locale], options).format(value);
}

/** Định dạng ngày theo ngôn ngữ đang chọn. */
export function formatDate(
  locale: Locale,
  timestamp: number,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' },
): string {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], options).format(new Date(timestamp));
}

/** Định dạng ngày giờ đầy đủ, dùng cho nhãn phụ. */
export function formatDateTime(locale: Locale, timestamp: number): string {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

/** Nhãn số lượng ảnh đã chụp, dùng cả trong UI và trong ảnh xuất. */
export function shotsLabel(locale: Locale, count: number): string {
  return translatePlural(locale, 'unit.shots', count);
}

export type { MessageKey, Messages };
