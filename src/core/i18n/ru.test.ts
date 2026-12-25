/**
 * The Russian texts next to the English ones: nothing missing, nothing left in English, the same numbers in both.
 */

import { decodeStatus } from '../obd/diagnostics';
import { GP5 } from '../vehicles/gp5';
import type { ValueNote } from '../vehicles/generic';
import { EN } from './en';
import { RU } from './ru';

const CYRILLIC = /[а-яё]/i;

/** Every fixed text under `node`, with its path; texts built by functions are not included. */
const fixedTexts = (node: unknown, path = ''): [string, string][] => {
  if (typeof node === 'string') return [[path, node]];
  if (typeof node !== 'object' || node === null) return [];
  return Object.entries(node).flatMap(([key, value]): [string, string][] => fixedTexts(value, `${path}.${key}`));
};

/** The numbers in a text, whatever the language's separators, in any order. */
const numbers = (text: string): string[] =>
  (text.replace(/(\d)[,\u00a0](?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)*/g) ?? [])
    .map((n: string): string => n.replace(',', '.'))
    .sort();

const notes: [string, ValueNote][] = Object.entries(GP5.notes).flatMap(([name, list]): [string, ValueNote][] =>
  list.map((note: ValueNote): [string, ValueNote] => [name, note]),
);

describe('Russian texts', () => {
  it('has a Russian text wherever English has one', () => {
    const english = fixedTexts(EN).map(([path]): string => path);
    const russian = fixedTexts(RU);
    expect(russian.map(([path]): string => path).sort()).toEqual(english.sort());
    const latin = russian.filter(([path, text]): boolean => path !== '.lang' && !CYRILLIC.test(text));
    expect(latin.map(([path]): string => path)).toEqual([]);
  });

  it('keeps every number of the glossary', () => {
    const english = new Map(fixedTexts(EN.glossary));
    for (const [path, text] of fixedTexts(RU.glossary)) {
      expect([path, numbers(text)]).toEqual([path, numbers(english.get(path) ?? '')]);
    }
  });

  it.each(notes)('keeps every number of the GP5 note on %s', (_name: string, note: ValueNote) => {
    expect(note.text.ru).toMatch(CYRILLIC);
    expect(numbers(note.text.ru)).toEqual(numbers(note.text.en));
  });

  it('names every ECU role and readiness monitor', () => {
    for (const ecu of GP5.ecus) expect(ecu.role.ru).toMatch(CYRILLIC);
    for (const compression of [0x00, 0x08]) {
      const status = decodeStatus(Uint8Array.from([0, 0x07 | compression, 0xff, 0]));
      for (const name of Object.keys(status.readiness)) {
        expect(RU.health.readiness.monitor(name)).toMatch(CYRILLIC);
        expect(RU.report.readiness.monitor(name)).toMatch(CYRILLIC);
      }
    }
  });

  it('spells every unit the app shows', () => {
    expect(['km/h', 'mph', 'rpm', 'km', 'mi', 'V', 'kPa', 'g/s', 's'].map(RU.unit)).toEqual([
      'км/ч',
      'миль/ч',
      'об/мин',
      'км',
      'миль',
      'В',
      'кПа',
      'г/с',
      'с',
    ]);
    expect(RU.unit('°C')).toBe('°C');
    expect(RU.unit('°F')).toBe('°F');
  });

  it('uses the plural form that fits the count', () => {
    expect([1, 3, 11].map(RU.trips.readings)).toEqual(['1 показание', '3 показания', '11 показаний']);
    expect([1, 2, 5].map((n: number): string => RU.trends.chart('X', n))).toEqual([
      'X, 1 поездка',
      'X, 2 поездки',
      'X, 5 поездок',
    ]);
    expect(RU.settings.storage.summary(1, 512)).toBe('1 поездка · < 1 КБ');
    expect(RU.settings.storage.summary(2, 24576)).toBe('2 поездки · 24 КБ');
    expect(RU.settings.storage.summary(5, 1_572_864)).toBe('5 поездок · 1,5 МБ');
  });

  it('separates gear peaks so that decimal commas stay readable', () => {
    expect(RU.trips.gearPeaks(['35,9', '48,9'])).toBe('Пики передач: 35,9; 48,9 об/мин на км/ч');
  });
});
