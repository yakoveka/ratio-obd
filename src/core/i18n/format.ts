/** Numbers and plural forms per language. For shown text only: exports, `raw.log` and SVG paths keep plain numbers. */

import type { Language } from './language';

/** How one language writes numbers. */
export interface NumberFormat {
  /** Exactly `digits` decimals, no thousands separator. */
  fixed: (value: number, digits: number) => string;
  /** At most two decimals, with a thousands separator. */
  grouped: (value: number) => string;
}

/** The Russian group separator is a no-break space, so a number never wraps. */
const SEPARATORS: Readonly<Record<Language, { decimal: string; group: string }>> = {
  en: { decimal: '.', group: ',' },
  ru: { decimal: ',', group: '\u00a0' },
};

/** The number format of `language`. */
export const numberFormat = (language: Language): NumberFormat => {
  const { decimal, group } = SEPARATORS[language];
  const localize = (english: string): string => english.replace(/[.,]/g, (c: string): string => (c === '.' ? decimal : group));
  return {
    fixed: (value: number, digits: number): string => localize(value.toFixed(digits)),
    grouped: (value: number): string => localize(value.toLocaleString('en-US', { maximumFractionDigits: 2 })),
  };
};

/** The Russian form that goes with a whole `count`: 1 запуск, 2 запуска, 5 запусков. */
export const pluralRu = (count: number, one: string, few: string, many: string): string => {
  const tens = count % 100;
  const units = count % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  return units >= 2 && units <= 4 ? few : many;
};
