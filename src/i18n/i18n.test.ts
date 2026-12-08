import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DICTIONARIES,
  LOCALES,
  createPluralTranslator,
  createTranslator,
  formatDate,
  formatNumber,
  translate,
} from './core';
import type { Locale, MessageKey } from './core';
import { DISPLAY_KEY_TABLES } from './display';
import { vi } from './locales/vi';

const KEYS = Object.keys(vi) as MessageKey[];
const PLACEHOLDER = /\{(\w+)\}/g;

function placeholders(value: string): string[] {
  return Array.from(value.matchAll(PLACEHOLDER), (match) => match[1] ?? '').sort();
}

/** Gom toàn bộ mã nguồn để dò khoá thực sự được dùng. */
function collectSource(): string {
  const chunks: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const stats = statSync(path);
      if (stats.isDirectory()) {
        if (name === 'i18n' || name === 'node_modules') continue;
        walk(path);
        continue;
      }
      if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts') && !name.endsWith('.test.tsx')) {
        chunks.push(readFileSync(path, 'utf8'));
      }
    }
  };
  walk(join(process.cwd(), 'src'));
  return chunks.join('\n');
}

describe('từ điển i18n', () => {
  it('mọi khoá đều có bản dịch ở mọi ngôn ngữ', () => {
    for (const locale of LOCALES) {
      const dictionary = DICTIONARIES[locale];
      for (const key of KEYS) {
        expect(dictionary[key], `${locale} thiếu khoá ${key}`).toBeTruthy();
      }
    }
  });

  it('không có khoá thừa ở bất kỳ ngôn ngữ nào', () => {
    for (const locale of LOCALES) {
      for (const key of Object.keys(DICTIONARIES[locale])) {
        expect(KEYS, `${locale} có khoá lạ ${key}`).toContain(key);
      }
    }
  });

  it('tham số nội suy khớp nhau giữa hai ngôn ngữ', () => {
    for (const key of KEYS) {
      expect(placeholders(DICTIONARIES.en[key]), `lệch tham số ở ${key}`).toEqual(
        placeholders(DICTIONARIES.vi[key]),
      );
    }
  });

  it('không có khoá nào bị bỏ trống', () => {
    for (const key of KEYS) {
      expect(DICTIONARIES.vi[key].trim().length, `khoá rỗng ${key}`).toBeGreaterThan(0);
      expect(DICTIONARIES.en[key].trim().length, `khoá rỗng ${key}`).toBeGreaterThan(0);
    }
  });

  it('khoá số nhiều luôn có đủ hai biến thể', () => {
    for (const key of KEYS) {
      if (key.endsWith('.one')) {
        expect(KEYS).toContain(key.replace(/\.one$/, '.other') as MessageKey);
      }
      if (key.endsWith('.other')) {
        expect(KEYS).toContain(key.replace(/\.other$/, '.one') as MessageKey);
      }
    }
  });

  it('mọi khoá đều được dùng ở đâu đó trong mã nguồn', () => {
    const source = collectSource();
    const displayKeys = new Set<string>(
      DISPLAY_KEY_TABLES.flatMap((table) => Object.values(table) as string[]),
    );

    const unused = KEYS.filter((key) => {
      if (displayKeys.has(key)) return false;
      // Khoá số nhiều được gọi qua tiền tố, ví dụ `tp('unit.shots', 3)`.
      const base = key.replace(/\.(one|other)$/, '');
      if (source.includes(`'${key}'`)) return false;
      if (source.includes(`'${base}'`)) return false;
      return true;
    });

    expect(unused).toEqual([]);
  });

  it('không lặp khoá trong tệp từ điển', () => {
    for (const file of ['src/i18n/locales/vi.ts', 'src/i18n/locales/en.ts']) {
      const text = readFileSync(join(process.cwd(), file), 'utf8');
      const keys = Array.from(text.matchAll(/^\s{2}'([\w.]+)':/gm), (match) => match[1]);
      expect(new Set(keys).size, `${file} có khoá trùng`).toBe(keys.length);
    }
  });
});

describe('translate', () => {
  it('nội suy tham số và giữ nguyên placeholder thiếu', () => {
    const t = createTranslator('en');
    expect(t('export.done', { width: 1080, height: 1440 })).toBe('Exported at 1080×1440 px');
    expect(t('export.done', { width: 1080 })).toBe('Exported at 1080×{height} px');
  });

  it('rơi về tiếng Việt khi bản dịch thiếu', () => {
    const broken = { ...DICTIONARIES.en, 'common.close': '' };
    const original = DICTIONARIES.en['common.close'];
    DICTIONARIES.en['common.close'] = broken['common.close'] as string;
    expect(translate('en', 'common.close')).toBe(vi['common.close']);
    DICTIONARIES.en['common.close'] = original;
  });

  it('trả về chính khoá khi không tồn tại ở cả hai ngôn ngữ', () => {
    expect(translate('en', 'khong.ton.tai' as MessageKey)).toBe('khong.ton.tai');
  });

  it('chọn đúng biến thể số nhiều', () => {
    const en = createPluralTranslator('en');
    const viPlural = createPluralTranslator('vi');
    expect(en('unit.shots', 1)).toBe('1 shot');
    expect(en('unit.shots', 4)).toBe('4 shots');
    expect(viPlural('unit.shots', 4)).toBe('4 ảnh');
    expect(en('unit.people', 1)).toBe('1 person');
    expect(en('unit.people', 5)).toBe('5 people');
  });
});

describe('định dạng theo ngôn ngữ', () => {
  it('số dùng dấu phân cách của từng ngôn ngữ', () => {
    expect(formatNumber('vi', 1234.5, { maximumFractionDigits: 1 })).toBe('1.234,5');
    expect(formatNumber('en', 1234.5, { maximumFractionDigits: 1 })).toBe('1,234.5');
  });

  it('ngày dùng thứ tự của từng ngôn ngữ', () => {
    const timestamp = Date.UTC(2026, 11, 6);
    const viDate = formatDate('vi' as Locale, timestamp, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const enDate = formatDate('en', timestamp, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    expect(viDate).toBe('06/12/2026');
    expect(enDate).toBe('06/12/2026');
  });
});
