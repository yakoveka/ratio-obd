/**
 * The scan report's sections and the HTML document: order, wording and escaping, on the fixture's diagnostics.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { EN } from '../i18n/en';
import { RU } from '../i18n/ru';
import type { Diagnostics } from '../obd/diagnostics';
import type { Reading } from '../obd/pids';
import type { ScanResult } from '../obd/scan';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { scanHtml, scanSections, type ScanSection } from './scanReport';

const diagnostics = JSON.parse(
  readFileSync(join(__dirname, '../../../test/fixtures/sample-drive/diagnostics.json'), 'utf8'),
) as Diagnostics;

const values: Reading[] = [
  { ecu: '0E', pid: 0x31, name: 'distance_since_clear', value: 1240, unit: 'km' },
  { ecu: '05', pid: 0x31, name: 'distance_since_clear', value: 2580, unit: 'km' },
  { ecu: '0E', pid: 0x05, name: 'coolant_temp', value: 57, unit: '°C' },
  { ecu: '05', pid: 0x05, name: 'coolant_temp', value: 55, unit: '°C' },
  { ecu: '0E', pid: 0x06, name: 'stft_b1', value: 0, unit: '%' },
  { ecu: '0E', pid: 0x42, name: 'module_voltage', value: 14.5, unit: 'V' },
  { ecu: '0E', pid: 0x5b, name: 'hv_battery_charge', value: 48.2, unit: '%' },
];

const result: ScanResult = {
  readAt: '2025-01-15T10:00:00.000Z',
  ecus: ['0E', '05'],
  supportedCount: { '0E': 38, '05': 14 },
  diagnostics,
  info: {
    '0E': { vin: 'GP50000001', calibrationIds: [], ecuName: null },
    '05': { vin: null, calibrationIds: ['K001-5P6-N320'], ecuName: null },
  },
  values,
};

const TITLES = [
  'Scan',
  'Control units that answered',
  'Warning light and fault codes',
  'Readiness monitors',
  'Distance since codes cleared',
  'Values at the time of the scan',
  'Hybrid battery charge',
  'Vehicle information stored in the control units',
];

const section = (sections: ScanSection[], title: string): ScanSection => {
  const found = sections.find((s: ScanSection): boolean => s.title === title);
  if (found === undefined) throw new Error(`no section: ${title}`);
  return found;
};

describe('scanSections on the GP5', () => {
  const sections = scanSections(result, GP5, EN);

  it('titles the sections in reading order, the hybrid battery one included', () => {
    expect(sections.map((s: ScanSection): string => s.title)).toEqual(TITLES);
  });

  it('names the profile and the role of each control unit', () => {
    expect(section(sections, 'Scan').lines[1]).toEqual({ label: 'Vehicle profile', value: 'Honda Fit Hybrid GP5', note: null });
    expect(section(sections, 'Control units that answered').lines[0]?.value).toMatch(/^engine · 38 /);
  });

  it('spells out the warning light and the three fault lists', () => {
    expect(section(sections, 'Warning light and fault codes').lines[0]?.value).toBe(
      'Warning light off · stored: none · pending: none · permanent: none',
    );
  });

  it('shows plain-language DTC descriptions and fallbacks for faults and freeze frames', () => {
    const entry = diagnostics['0E'];
    if (entry === undefined) throw new Error('the fixture has no 0E entry');
    const withFaults: ScanResult = {
      ...result,
      ecus: ['0E'],
      diagnostics: {
        '0E': {
          ...entry,
          mil: true,
          stored: ['P0420'],
          pending: ['P1456'],
          permanent: [],
          freeze_frame: { dtc: 'P0420', values: {} },
        },
      },
    };
    const faultLine = section(scanSections(withFaults, GP5, EN), 'Warning light and fault codes').lines[0];
    expect(faultLine?.value).toBe(
      'Warning light on · stored: P0420 — Catalyst System Efficiency Below Threshold Bank 1 · pending: P1456 — Manufacturer-specific powertrain code · permanent: none',
    );
    expect(faultLine?.note).toBe('Freeze frame for P0420 — Catalyst System Efficiency Below Threshold Bank 1');

    const ruFaultLine = section(scanSections(withFaults, GP5, RU), 'Лампа Check Engine и коды ошибок').lines[0];
    expect(ruFaultLine?.value).toContain('P0420 — Catalyst System Efficiency Below Threshold Bank 1');
    expect(ruFaultLine?.value).toContain('P1456 — Заводской код силовой установки');
  });

  it('says when the unit reports more stored codes than the code list returned', () => {
    const entry = diagnostics['0E'];
    if (entry === undefined) throw new Error('the fixture has no 0E entry');
    const short: ScanResult = { ...result, ecus: ['0E'], diagnostics: { '0E': { ...entry, dtc_count: 2 } } };
    expect(section(scanSections(short, GP5, EN), 'Warning light and fault codes').lines[0]?.value).toBe(
      'Warning light off · stored: none (the unit reports 2; the list came back incomplete) · pending: none · permanent: none',
    );
  });

  it('counts the available readiness monitors', () => {
    const lines = section(sections, 'Readiness monitors').lines;
    expect(lines[0]?.value).toBe('7 of 7 available monitors complete');
    expect(lines[1]?.value).toBe('1 of 1 available monitors complete');
  });

  it('keeps the distance of each control unit, rounded to whole kilometres', () => {
    const lines = section(sections, 'Distance since codes cleared').lines;
    expect(lines.map((l) => l.value)).toEqual(['1240 km', '2580 km']);
  });

  it('stores the chassis number as what one ECU holds', () => {
    const lines = section(sections, 'Vehicle information stored in the control units').lines;
    expect(lines[0]?.label).toBe('Chassis number stored in ECU 0E');
    expect(lines[0]?.value).toBe('GP50000001');
    expect(lines[1]).toEqual({ label: 'Calibration IDs, ECU 05', value: 'K001-5P6-N320', note: null });
  });

  it('carries the GP5 note next to the PID 5B value', () => {
    const line = section(sections, 'Values at the time of the scan').lines.find((l): boolean =>
      l.label.startsWith('Hybrid battery charge (standard reading)'),
    );
    expect(line?.note).toBe(GP5.notes['hv_battery_charge']?.[0]?.text.en);
  });

  it('gives a value read from two ECUs its note once, on the first', () => {
    const lines = section(sections, 'Values at the time of the scan').lines.filter((l): boolean =>
      l.label.startsWith('Coolant temperature'),
    );
    expect(lines.map((l): string => l.label)).toEqual(['Coolant temperature (ECU 0E)', 'Coolant temperature (ECU 05)']);
    expect(lines[0]?.note).not.toBeNull();
    expect(lines[1]?.note).toBeNull();
  });

  it('points the reader of the shared file at nothing inside the app', () => {
    const notes = section(sections, 'Values at the time of the scan').lines.map((l): string => l.note ?? '');
    for (const note of notes) expect(note).not.toMatch(/dashboard|tab\b/i);
  });

  it('leaves hypotheses out of the value notes', () => {
    const ltft: Reading = { ecu: '0E', pid: 0x07, name: 'ltft_b1', value: 1.6, unit: '%' };
    expect(GP5.notes['ltft_b1']?.every((n): boolean => n.basis === 'hypothesis')).toBe(true);
    const line = section(scanSections({ ...result, values: [ltft] }, GP5, EN), 'Values at the time of the scan').lines[0];
    expect(line?.note).toBeNull();
  });
});

describe('scanSections on a generic car', () => {
  const sections = scanSections(result, GENERIC, EN);

  it('has no hybrid battery section', () => {
    expect(sections.map((s: ScanSection): string => s.title)).not.toContain('Hybrid battery charge');
  });

  it('gives the supported count without a role', () => {
    expect(section(sections, 'Control units that answered').lines[0]).toEqual({
      label: 'ECU 0E',
      value: '38 supported values',
      note: null,
    });
  });

  it('adds no notes to the values', () => {
    expect(section(sections, 'Values at the time of the scan').lines.every((l): boolean => l.note === null)).toBe(true);
  });
});

describe('scanSections without vehicle information', () => {
  it('says no control unit answered the Mode 09 request', () => {
    const sections = scanSections({ ...result, info: {} }, GP5, EN);
    expect(section(sections, 'Vehicle information stored in the control units').lines).toEqual([
      {
        label: 'Not reported',
        value: 'No control unit answered the vehicle information request (Mode 09).',
        note: null,
      },
    ]);
  });
});

describe('scanSections with an incomplete monitor', () => {
  it('names the available monitor that has not finished', () => {
    const entry = diagnostics['0E'];
    if (entry === undefined) throw new Error('the fixture has no 0E entry');
    const partial: ScanResult = {
      ...result,
      ecus: ['0E'],
      diagnostics: {
        '0E': {
          ...entry,
          readiness: {
            misfire: { available: true, complete: true },
            catalyst: { available: true, complete: false },
          },
        },
      },
    };
    expect(section(scanSections(partial, GP5, EN), 'Readiness monitors').lines[0]?.value).toBe(
      '1 of 2 available monitors complete; incomplete: catalyst',
    );
  });
});

describe('the report in Russian', () => {
  const sections = scanSections(result, GP5, RU);

  it('has the same sections and lines as in English', () => {
    const shape = (list: ScanSection[]): number[] => list.map((s: ScanSection): number => s.lines.length);
    expect(shape(sections)).toEqual(shape(scanSections(result, GP5, EN)));
    for (const s of sections) expect(s.title).toMatch(/[а-яё]/);
  });

  it('words the control units, faults and values', () => {
    expect(section(sections, 'Ответившие блоки управления').lines[0]).toEqual({
      label: 'ЭБУ 0E',
      value: 'двигатель · 38 поддерживаемых значений',
      note: null,
    });
    expect(section(sections, 'Лампа Check Engine и коды ошибок').lines[0]?.value).toBe(
      'Лампа Check Engine: не горит · сохранённые: нет · ожидающие: нет · постоянные: нет',
    );
    const values = section(sections, 'Значения в момент скана').lines;
    expect(values.map((l): string => l.value)).toContain('14,5 В');
    expect(values.find((l): boolean => l.label.startsWith('Заряд гибридной батареи'))?.note).toBe(
      GP5.notes['hv_battery_charge']?.[0]?.text.ru,
    );
  });

  it('points the reader of the shared file at nothing inside the app', () => {
    for (const s of sections) {
      for (const text of [s.note, ...s.lines.map((l): string | null => l.note)]) {
        expect(text ?? '').not.toMatch(/вкладк|панел/i);
      }
    }
  });

  it('marks the file as Russian and as no assessment of the car', () => {
    const html = scanHtml(result, GP5, RU);
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('Это не оценка состояния машины');
  });
});

describe('scanHtml', () => {
  const html = scanHtml(result, GP5, EN);

  it('is a complete document with no script', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toContain('<script');
  });

  it('says what the report is and is not', () => {
    expect(html).toContain('It is not an assessment of the car&#39;s condition');
  });

  it('keeps the words the report must not use out of it', () => {
    expect(html).not.toContain('verdict');
    expect(html).not.toContain('healthy');
  });

  it('escapes text a control unit stored, including fault codes', () => {
    const entry = diagnostics['0E'];
    if (entry === undefined) throw new Error('the fixture has no 0E entry');
    const planted: ScanResult = {
      ...result,
      diagnostics: {
        ...diagnostics,
        '0E': { ...entry, stored: ['<img src=x>', 'P0420'] },
      },
      info: { '05': { vin: null, calibrationIds: ['<b>'], ecuName: null } },
    };
    const plantedHtml = scanHtml(planted, GP5, EN);
    expect(plantedHtml).not.toContain('<b>');
    expect(plantedHtml).toContain('&#60;b&#62;');
    expect(plantedHtml).not.toContain('<img src=x>');
    expect(plantedHtml).toContain('&#60;IMG SRC=X&#62;');
    expect(plantedHtml).toContain('P0420 — Catalyst System Efficiency Below Threshold Bank 1');
  });

  it('converts distances and temperatures when rendered in imperial units', () => {
    const sections = scanSections(result, GP5, EN, 'imperial');
    expect(section(sections, 'Distance since codes cleared').lines.map((l) => l.value)).toEqual([
      '771 mi',
      '1603 mi',
    ]);
    const coolant = section(sections, 'Values at the time of the scan').lines.find((l) =>
      l.label.startsWith('Coolant temperature'),
    );
    expect(coolant?.value).toBe('134.6 °F');
  });
});
