import { translate } from './core';
import type { Locale, MessageKey } from './core';

/**
 * Tên hiển thị của dữ liệu có cấu trúc (khung ảnh, bộ phim, danh mục).
 *
 * Mọi khoá đều được khai báo tĩnh ở đây — không ghép chuỗi động — nên có thể
 * kiểm tra được khoá mồ côi và không bao giờ rơi vào tình trạng "dịch nửa vời".
 */
const TEMPLATE_NAME = {
  'korean-four-cut': 'tpl.korean-four-cut.name',
  'classic-strip': 'tpl.classic-strip.name',
  'y2k-stack': 'tpl.y2k-stack.name',
  'christmas-grid': 'tpl.christmas-grid.name',
  polaroid: 'tpl.polaroid.name',
  editorial: 'tpl.editorial.name',
  'mono-portrait': 'tpl.mono-portrait.name',
  'vintage-postcard': 'tpl.vintage-postcard.name',
  graduation: 'tpl.graduation.name',
  duo: 'tpl.duo.name',
  grid: 'tpl.grid.name',
  'film-roll': 'tpl.film-roll.name',
  birthday: 'tpl.birthday.name',
} as const satisfies Record<string, MessageKey>;

const TEMPLATE_DESCRIPTION = {
  'korean-four-cut': 'tpl.korean-four-cut.desc',
  'classic-strip': 'tpl.classic-strip.desc',
  'y2k-stack': 'tpl.y2k-stack.desc',
  'christmas-grid': 'tpl.christmas-grid.desc',
  polaroid: 'tpl.polaroid.desc',
  editorial: 'tpl.editorial.desc',
  'mono-portrait': 'tpl.mono-portrait.desc',
  'vintage-postcard': 'tpl.vintage-postcard.desc',
  graduation: 'tpl.graduation.desc',
  duo: 'tpl.duo.desc',
  grid: 'tpl.grid.desc',
  'film-roll': 'tpl.film-roll.desc',
  birthday: 'tpl.birthday.desc',
} as const satisfies Record<string, MessageKey>;

const PRESET_NAME = {
  original: 'film.original.name',
  cinema: 'film.cinema.name',
  portra: 'film.portra.name',
  mono: 'film.mono.name',
  'warm-vintage': 'film.warm-vintage.name',
  'cool-tone': 'film.cool-tone.name',
  pastel: 'film.pastel.name',
  disposable: 'film.disposable.name',
  'retro-400': 'film.retro-400.name',
  'high-contrast': 'film.high-contrast.name',
} as const satisfies Record<string, MessageKey>;

const PRESET_DESCRIPTION = {
  original: 'film.original.desc',
  cinema: 'film.cinema.desc',
  portra: 'film.portra.desc',
  mono: 'film.mono.desc',
  'warm-vintage': 'film.warm-vintage.desc',
  'cool-tone': 'film.cool-tone.desc',
  pastel: 'film.pastel.desc',
  disposable: 'film.disposable.desc',
  'retro-400': 'film.retro-400.desc',
  'high-contrast': 'film.high-contrast.desc',
} as const satisfies Record<string, MessageKey>;

const PRESET_FAMILY = {
  original: 'filmFamily.original',
  cinematic: 'filmFamily.cinematic',
  analog: 'filmFamily.analog',
  mono: 'filmFamily.mono',
  vintage: 'filmFamily.vintage',
  cool: 'filmFamily.cool',
  pastel: 'filmFamily.pastel',
  retro: 'filmFamily.retro',
  contrast: 'filmFamily.contrast',
} as const satisfies Record<string, MessageKey>;

const CATEGORY = {
  korean: 'cat.korean',
  classic: 'cat.classic',
  polaroid: 'cat.polaroid',
  film: 'cat.film',
  editorial: 'cat.editorial',
  minimal: 'cat.minimal',
  vintage: 'cat.vintage',
  y2k: 'cat.y2k',
  mono: 'cat.mono',
  birthday: 'cat.birthday',
  graduation: 'cat.graduation',
  christmas: 'cat.christmas',
} as const satisfies Record<string, MessageKey>;

function pick(locale: Locale, table: Record<string, MessageKey>, id: string, fallback: string): string {
  const key = table[id];
  return key ? translate(locale, key) : fallback;
}

export function templateName(locale: Locale, id: string, fallback = ''): string {
  return pick(locale, TEMPLATE_NAME, id, fallback || id);
}

export function templateDescription(locale: Locale, id: string, fallback = ''): string {
  return pick(locale, TEMPLATE_DESCRIPTION, id, fallback);
}

export function presetName(locale: Locale, id: string, fallback = ''): string {
  return pick(locale, PRESET_NAME, id, fallback || id);
}

export function presetDescription(locale: Locale, id: string, fallback = ''): string {
  return pick(locale, PRESET_DESCRIPTION, id, fallback);
}

export function presetFamily(locale: Locale, family: string): string {
  return pick(locale, PRESET_FAMILY, family, family);
}

export function categoryLabel(locale: Locale, category: string): string {
  return pick(locale, CATEGORY, category, category);
}

/** Danh sách khoá dùng cho kiểm thử tính đầy đủ. */
export const DISPLAY_KEY_TABLES = [
  TEMPLATE_NAME,
  TEMPLATE_DESCRIPTION,
  PRESET_NAME,
  PRESET_DESCRIPTION,
  PRESET_FAMILY,
  CATEGORY,
] as const;
