export {
  DEFAULT_LOCALE,
  DICTIONARIES,
  LOCALE_TAG,
  LOCALES,
  createPluralTranslator,
  createTranslator,
  formatDate,
  formatDateTime,
  formatNumber,
  shotsLabel,
  translate,
  translatePlural,
} from './core';
export type {
  Locale,
  MessageKey,
  Messages,
  PluralBase,
  Translate,
  TranslatePlural,
  TranslationParams,
} from './core';
export {
  categoryLabel,
  presetDescription,
  presetFamily,
  presetName,
  templateDescription,
  templateName,
} from './display';
export { I18nProvider, useI18n, usePageMeta, useT } from './I18nProvider';
export type { I18nValue } from './I18nProvider';
