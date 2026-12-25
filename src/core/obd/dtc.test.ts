import { EN } from '../i18n/en';
import { RU } from '../i18n/ru';
import { formatDtc, lookupDtc } from './dtc';

describe('lookupDtc', () => {
  it('resolves standard SAE J2012 generic codes across P0, P2, B0, C0 and U0', () => {
    expect(lookupDtc('P0420')).toEqual({
      code: 'P0420',
      system: 'powertrain',
      scope: 'generic',
      description: 'Catalyst System Efficiency Below Threshold Bank 1',
    });
    expect(lookupDtc('P0301')).toMatchObject({
      code: 'P0301',
      system: 'powertrain',
      scope: 'generic',
      description: 'Cylinder 1 Misfire Detected',
    });
    expect(lookupDtc('P2096')).toMatchObject({
      code: 'P2096',
      system: 'powertrain',
      scope: 'generic',
      description: expect.stringContaining('Fuel Trim'),
    });
    expect(lookupDtc('B0001')).toMatchObject({
      code: 'B0001',
      system: 'body',
      scope: 'generic',
      description: expect.stringContaining('Driver Frontal'),
    });
    expect(lookupDtc('C0035')).toMatchObject({
      code: 'C0035',
      system: 'chassis',
      scope: 'generic',
      description: expect.stringContaining('Wheel Speed'),
    });
    expect(lookupDtc('U0100')).toMatchObject({
      code: 'U0100',
      system: 'network',
      scope: 'generic',
      description: expect.stringContaining('ECM/PCM'),
    });
  });

  it('normalizes lowercase and surrounding whitespace', () => {
    expect(lookupDtc('  p0301 ')).toMatchObject({
      code: 'P0301',
      description: 'Cylinder 1 Misfire Detected',
    });
  });

  it('classifies manufacturer-specific ranges with null description', () => {
    expect(lookupDtc('P1456')).toEqual({
      code: 'P1456',
      system: 'powertrain',
      scope: 'manufacturer',
      description: null,
    });
    expect(lookupDtc('P3100')).toEqual({
      code: 'P3100',
      system: 'powertrain',
      scope: 'manufacturer',
      description: null,
    });
    expect(lookupDtc('U1100')).toEqual({
      code: 'U1100',
      system: 'network',
      scope: 'manufacturer',
      description: null,
    });
    expect(lookupDtc('B1234')).toEqual({
      code: 'B1234',
      system: 'body',
      scope: 'manufacturer',
      description: null,
    });
    expect(lookupDtc('C2001')).toEqual({
      code: 'C2001',
      system: 'chassis',
      scope: 'manufacturer',
      description: null,
    });
  });

  it('classifies P34xx–P39xx as generic SAE J2012', () => {
    expect(lookupDtc('P3400')).toMatchObject({
      code: 'P3400',
      system: 'powertrain',
      scope: 'generic',
    });
  });

  it('handles unlisted generic codes and malformed inputs safely', () => {
    expect(lookupDtc('P0FFF')).toEqual({
      code: 'P0FFF',
      system: 'powertrain',
      scope: 'generic',
      description: null,
    });
    expect(lookupDtc('INVALID')).toEqual({
      code: 'INVALID',
      system: null,
      scope: null,
      description: null,
    });
  });
});

describe('formatDtc', () => {
  it('formats known generic codes with English SAE J2012 descriptions in both EN and RU', () => {
    expect(formatDtc('P0301', EN)).toBe('P0301 — Cylinder 1 Misfire Detected');
    expect(formatDtc('P0301', RU)).toBe('P0301 — Cylinder 1 Misfire Detected');
  });

  it('uses localized fallbacks for manufacturer-specific and unknown codes', () => {
    expect(formatDtc('P1456', EN)).toBe('P1456 — Manufacturer-specific powertrain code');
    expect(formatDtc('P1456', RU)).toBe('P1456 — Заводской код силовой установки');
    expect(formatDtc('U1000', RU)).toBe('U1000 — Заводской код сети');
    expect(formatDtc('P0FFF', EN)).toBe('P0FFF — Unknown generic powertrain code');
    expect(formatDtc('P0FFF', RU)).toBe('P0FFF — Неизвестный общий код силовой установки');
    expect(formatDtc('???', EN)).toBe('??? — Unknown fault code');
    expect(formatDtc('???', RU)).toBe('??? — Неизвестный код ошибки');
  });
});
