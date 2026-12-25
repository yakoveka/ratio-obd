/**
 * Language choice, number formats and the Russian plural forms.
 */

import { numberFormat, pluralRu } from './format';
import { pickLanguage } from './language';

describe('pickLanguage', () => {
  it.each([
    ['ru', 'ru'],
    ['en', 'en'],
    ['ka', 'en'],
    [null, 'en'],
  ])('%s gives %s', (code: string | null, language: string) => {
    expect(pickLanguage(code)).toBe(language);
  });
});

describe('numberFormat', () => {
  it('writes English numbers with a point and comma groups', () => {
    const n = numberFormat('en');
    expect(n.fixed(12.64, 1)).toBe('12.6');
    expect(n.fixed(-1.56, 1)).toBe('-1.6');
    expect(n.fixed(80, 0)).toBe('80');
    expect(n.fixed(1500, 2)).toBe('1500.00');
    expect(n.grouped(2135)).toBe('2,135');
    expect(n.grouped(12.7)).toBe('12.7');
    expect(n.grouped(14)).toBe('14');
    expect(n.grouped(1234.567)).toBe('1,234.57');
  });

  it('writes Russian numbers with a comma and no-break spaces', () => {
    const n = numberFormat('ru');
    expect(n.fixed(12.64, 1)).toBe('12,6');
    expect(n.fixed(-1.56, 1)).toBe('-1,6');
    expect(n.fixed(80, 0)).toBe('80');
    expect(n.grouped(2135)).toBe('2\u00a0135');
    expect(n.grouped(1234.567)).toBe('1\u00a0234,57');
  });
});

describe('pluralRu', () => {
  it.each([
    [0, 'запусков'],
    [1, 'запуск'],
    [2, 'запуска'],
    [5, 'запусков'],
    [11, 'запусков'],
    [12, 'запусков'],
    [21, 'запуск'],
    [22, 'запуска'],
    [111, 'запусков'],
  ])('%i %s', (count: number, form: string) => {
    expect(pluralRu(count, 'запуск', 'запуска', 'запусков')).toBe(form);
  });
});
