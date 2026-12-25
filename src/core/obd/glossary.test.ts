import { EN } from '../i18n/en';
import { glossaryEntry } from './glossary';
import { PIDS } from './pids';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';

const DASHBOARD = ['speed', 'gear', 'engine_on', 'rpm', 'coolant_temp', 'battery_charge', 'module_voltage'];

describe('glossaryEntry', () => {
  it('explains every value the app can show', () => {
    const names = [
      ...[...PIDS.values()].map((p) => p.name),
      ...GP5.mode22.flatMap((read) => read.fields.map((field) => field.name)),
      ...DASHBOARD,
    ];
    for (const name of names) {
      const entry = glossaryEntry(name, GP5, EN);
      expect(entry).not.toBeNull();
      expect(entry?.label).not.toBe('');
      expect(entry?.what).not.toBe('');
    }
  });

  it('keys every GP5 range and note by a known glossary name', () => {
    for (const name of [...Object.keys(GP5.ranges), ...Object.keys(GP5.notes)]) {
      expect(EN.glossary).toHaveProperty(name);
    }
  });

  it('starts with the measured range on this car', () => {
    expect(glossaryEntry('coolant_temp', GP5, EN)?.lines[0]).toEqual({
      text: 'Seen on this car: 73 to 85 °C',
      basis: 'measured',
      source: GP5.ranges.coolant_temp?.source,
    });
  });

  it('groups thousands in the measured range', () => {
    expect(glossaryEntry('rpm', GP5, EN)?.lines[0]?.text).toBe('Seen on this car: 0 to 4,051 rpm');
  });

  it('ends with the textbook line', () => {
    const lines = glossaryEntry('coolant_temp', GP5, EN)?.lines ?? [];
    expect(lines[lines.length - 1]).toMatchObject({ basis: 'textbook', source: null });
  });

  it('marks an unconfirmed explanation as a hypothesis', () => {
    const lines = glossaryEntry('module_voltage', GP5, EN)?.lines ?? [];
    expect(lines.some((line) => line.basis === 'hypothesis')).toBe(true);
  });

  it('gives a car with no profile only textbook lines', () => {
    for (const name of Object.keys(EN.glossary)) {
      for (const line of glossaryEntry(name, GENERIC, EN)?.lines ?? []) expect(line.basis).toBe('textbook');
    }
  });

  it('explains the known traps', () => {
    const lines = (name: string): string[] => (glossaryEntry(name, GP5, EN)?.lines ?? []).map((line) => line.text);
    expect(lines('hv_battery_charge').some((text) => /NOT the battery charge the car shows/.test(text))).toBe(true);
    expect(lines('run_time').some((text) => /READY/.test(text))).toBe(true);
    expect(lines('o2s1_lambda').some((text) => /2\.0/.test(text))).toBe(true);
    expect(lines('commanded_lambda').some((text) => /2\.0/.test(text))).toBe(true);
  });

  it('returns null for a value it has no text for', () => {
    expect(glossaryEntry('no_such_value', GP5, EN)).toBeNull();
  });

  it('converts measured ranges to imperial units when requested', () => {
    expect(glossaryEntry('coolant_temp', GP5, EN, 'imperial')?.lines[0]?.text).toBe(
      'Seen on this car: 163 to 185 °F',
    );
    expect(glossaryEntry('rpm', GP5, EN, 'imperial')?.lines[0]?.text).toBe(
      'Seen on this car: 0 to 4,051 rpm',
    );
  });
});
