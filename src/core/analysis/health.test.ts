/**
 * The eight health checks on synthetic rows and small inline diagnostics: every rule, its line and its basis.
 */

import { EN } from '../i18n/en';
import { RU } from '../i18n/ru';
import type { Diagnostics, EcuDiagnostics } from '../obd/diagnostics';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { healthChecks, type HealthCheck, type HealthCheckId, type HealthInput } from './health';
import type { SummaryRow } from './summary';

/** Rows for one PID: `values` from `tStart`, one second apart. */
const series = (name: string, values: readonly number[], ecu = '0E', tStart = 0): SummaryRow[] =>
  values.map((value: number, i: number): SummaryRow => ({ t: tStart + i, ecu, name, value }));

/** One ECU's fault data, with the three code lists empty unless a case sets them. */
const ecu = (overrides: Partial<EcuDiagnostics> = {}): EcuDiagnostics => ({
  stored: [],
  pending: [],
  permanent: [],
  ...overrides,
});

/** Mode 06 A2–A5 payloads with the given last-cycle counts (cylinders 1–4, TID 0C). */
const mode06 = (lastCycle: readonly number[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [i, count] of lastCycle.entries()) {
    const mid = (0xa2 + i).toString(16).toUpperCase();
    const hex = count.toString(16).toUpperCase().padStart(4, '0');
    out[mid] = `46${mid}0B2400000000FFFF${mid}0C24${hex}0000FFFF`;
  }
  return out;
};

/** One check out of the eight for an input. */
const of = (id: HealthCheckId, input: HealthInput, profile = GP5): HealthCheck => {
  const found = healthChecks(input, profile, EN).find((check: HealthCheck): boolean => check.id === id);
  if (found === undefined) throw new Error(`missing check ${id}`);
  return found;
};

/** A cold start: the engine runs the whole time and coolant first reaches 80 °C after `engineS` seconds. */
const coldStart = (engineS: number): SummaryRow[] => {
  const rpm = Array.from({ length: engineS + 1 }, (): number => 1000);
  const coolant = Array.from({ length: engineS + 1 }, (_: unknown, i: number): number => (i === engineS ? 80 : 12));
  return [...series('rpm', rpm), ...series('coolant_temp', coolant)];
};

const NO_ROWS: HealthInput = { rows: [], diagnostics: null };

describe('healthChecks', () => {
  it('returns the eight checks in the documented order', () => {
    const ids = healthChecks(NO_ROWS, GP5, EN).map((check: HealthCheck): HealthCheckId => check.id);
    expect(ids).toEqual(['faults', 'readiness', 'ltft', 'warmup', 'coolant', 'voltage', 'misfire', 'distance']);
  });

  it('leaves the measured checks unknown on a profile without baselines', () => {
    const input: HealthInput = {
      rows: [
        ...series('coolant_temp', [58, 60]),
        ...series('module_voltage', [14.3]),
        ...series('distance_since_clear', [100]),
      ],
      diagnostics: null,
    };
    const ids: readonly HealthCheckId[] = ['warmup', 'misfire', 'distance', 'coolant', 'voltage'];
    for (const id of ids) expect(of(id, input, GENERIC).status).toBe('unknown');
  });

  it('never returns a status outside green, watch and unknown', () => {
    const inputs: HealthInput[] = [
      NO_ROWS,
      { rows: coldStart(400), diagnostics: { '0E': ecu({ mil: true, stored: ['P0301'] }) } },
      { rows: series('ltft_b1', [-9, 12]), diagnostics: { '0E': ecu({ mode06: mode06([2, 3, 9, 0]) }) } },
    ];
    for (const input of inputs) {
      for (const check of healthChecks(input, GP5, EN)) expect(['green', 'watch', 'unknown']).toContain(check.status);
    }
  });
});

describe('healthChecks in Russian', () => {
  const input: HealthInput = {
    rows: [
      ...coldStart(400),
      ...series('ltft_b1', [-0.78, 1.56]),
      ...series('module_voltage', [14.4, 13.1]),
      ...series('distance_since_clear', [9130]),
    ],
    diagnostics: {
      '0E': ecu({
        stored: ['P0301'],
        readiness: { catalyst: { available: true, complete: false } },
        mode06: mode06([2, 3, 4, 0]),
      }),
    },
  };
  const checks = healthChecks(input, GP5, RU);
  const line = (id: HealthCheckId): string | undefined => checks.find((c: HealthCheck): boolean => c.id === id)?.line;

  it('gives the same verdicts as English', () => {
    const verdict = ({ id, status, basis }: HealthCheck): Partial<HealthCheck> => ({ id, status, basis });
    expect(checks.map(verdict)).toEqual(healthChecks(input, GP5, EN).map(verdict));
  });

  it('writes the lines in Russian with decimal commas', () => {
    for (const check of checks) expect(`${check.label} ${check.line}`).toMatch(/[а-яё]/);
    expect(line('faults')).toContain('0E P0301 — Cylinder 1 Misfire Detected (сохранённый)');
    expect(line('readiness')).toContain('Не завершены: 0E катализатор');
    expect(line('ltft')).toMatch(/\d,\d.*%/);
    expect(line('voltage')).toContain('13,1 В');
  });

  it('keeps the step-down unconfirmed and a fault possible', () => {
    expect(line('voltage')).toContain('не подтверждено, неисправность не исключена');
  });
});

describe('faults', () => {
  it('is green when every ECU answered with the light off and no codes', () => {
    const check = of('faults', { rows: [], diagnostics: { '0E': ecu() } });
    expect(check).toMatchObject({ status: 'green', basis: 'standard', line: 'Warning light off, no codes on 0E' });
  });

  it('watches a warning light even without codes', () => {
    const check = of('faults', { rows: [], diagnostics: { '0E': ecu({ mil: true }) } });
    expect(check.status).toBe('watch');
    expect(check.line).toContain('Warning light on');
  });

  it('names the ECU, code, description and kind of every stored fault', () => {
    const check = of('faults', { rows: [], diagnostics: { '0E': ecu({ stored: ['P0301'], pending: ['P1456'] }) } });
    expect(check.status).toBe('watch');
    expect(check.line).toContain('0E P0301 — Cylinder 1 Misfire Detected (stored)');
    expect(check.line).toContain('0E P1456 — Manufacturer-specific powertrain code (pending)');
  });

  it('is unknown when no diagnostics were read', () => {
    expect(of('faults', NO_ROWS).status).toBe('unknown');
  });

  it('watches an ECU that reports more stored codes than the code list returned', () => {
    const check = of('faults', { rows: [], diagnostics: { '0E': ecu({ dtc_count: 2 }) } });
    expect(check.status).toBe('watch');
    expect(check.line).toBe('No codes stored. 0E reports 2 stored codes but the code list returned 0: scan again');
  });
});

describe('readiness', () => {
  it('is green when every available monitor is complete', () => {
    const diagnostics: Diagnostics = {
      '0E': ecu({ readiness: { catalyst: { available: true, complete: true } } }),
    };
    expect(of('readiness', { rows: [], diagnostics })).toMatchObject({
      status: 'green',
      line: 'All available monitors complete: 0E 1',
    });
  });

  it('counts the monitors per ECU, not as one sum', () => {
    const diagnostics: Diagnostics = {
      '0E': ecu({
        readiness: {
          catalyst: { available: true, complete: true },
          misfire: { available: true, complete: true },
        },
      }),
      '05': ecu({ readiness: { components: { available: true, complete: true } } }),
    };
    expect(of('readiness', { rows: [], diagnostics }).line).toBe('All available monitors complete: 0E 2, 05 1');
  });

  it('names the incomplete monitor', () => {
    const diagnostics: Diagnostics = {
      '0E': ecu({ readiness: { catalyst: { available: true, complete: false } } }),
    };
    const check = of('readiness', { rows: [], diagnostics });
    expect(check.status).toBe('watch');
    expect(check.line).toContain('Not complete: 0E catalyst');
  });

  it('ignores monitors the ECU does not support', () => {
    const diagnostics: Diagnostics = {
      '0E': ecu({
        readiness: {
          catalyst: { available: false, complete: false },
          misfire: { available: true, complete: true },
        },
      }),
    };
    expect(of('readiness', { rows: [], diagnostics }).status).toBe('green');
  });
});

describe('ltft', () => {
  it('is green within ±1.5 %', () => {
    expect(of('ltft', { rows: series('ltft_b1', [-1.5, 1.5]), diagnostics: null }).status).toBe('green');
  });

  it('watches +12 %', () => {
    expect(of('ltft', { rows: series('ltft_b1', [1, 12]), diagnostics: null }).status).toBe('watch');
  });

  it('stays green at −9 % but mentions the unconfirmed oil idea', () => {
    const check = of('ltft', { rows: series('ltft_b1', [-9, 0]), diagnostics: null });
    expect(check.status).toBe('green');
    expect(check.line).toContain('−8%');
  });

  it('is unknown when the engine never ran, whatever the trim reads', () => {
    const rows = [...series('rpm', [0, 0]), ...series('ltft_b1', [0, 0])];
    expect(of('ltft', { rows, diagnostics: null })).toMatchObject({
      status: 'unknown',
      line: 'The engine did not run on this trip',
    });
  });
});

describe('warmup', () => {
  it('is green when 80 °C arrives in 400 engine-seconds', () => {
    expect(of('warmup', { rows: coldStart(400), diagnostics: null }).status).toBe('green');
  });

  it('watches when 80 °C takes 700 engine-seconds', () => {
    expect(of('warmup', { rows: coldStart(700), diagnostics: null }).status).toBe('watch');
  });

  it('is unknown when the trip starts warm', () => {
    const rows = [...series('rpm', [1000, 1000]), ...series('coolant_temp', [57, 57])];
    expect(of('warmup', { rows, diagnostics: null }).status).toBe('unknown');
  });

  it('says the engine never ran instead of calling a 28 °C start warm', () => {
    const rows = [...series('rpm', [0, 0]), ...series('coolant_temp', [28, 28])];
    expect(of('warmup', { rows, diagnostics: null })).toMatchObject({
      status: 'unknown',
      line: 'The engine did not run on this trip',
    });
  });
});

describe('coolant', () => {
  it('is green at a peak of 82 °C', () => {
    expect(of('coolant', { rows: series('coolant_temp', [70, 82]), diagnostics: null }).status).toBe('green');
  });

  it('watches a peak of 90 °C', () => {
    expect(of('coolant', { rows: series('coolant_temp', [70, 90]), diagnostics: null }).status).toBe('watch');
  });

  it('is unknown when the peak stays under 73 °C', () => {
    expect(of('coolant', { rows: series('coolant_temp', [70, 72]), diagnostics: null }).status).toBe('unknown');
  });
});

describe('voltage', () => {
  it('is green once the reading holds at 14 V, ignoring the 12.0 V before READY', () => {
    const check = of('voltage', { rows: series('module_voltage', [12.0, 14.3, 14.5]), diagnostics: null });
    expect(check).toMatchObject({ status: 'green', basis: 'measured' });
  });

  it('watches a step down to 13.1 V as an unconfirmed idea', () => {
    const check = of('voltage', { rows: series('module_voltage', [14.4, 13.1]), diagnostics: null });
    expect(check).toMatchObject({ status: 'watch', basis: 'hypothesis' });
  });

  it('watches a reading below anything seen on the car', () => {
    const check = of('voltage', { rows: series('module_voltage', [14.4, 12.6]), diagnostics: null });
    expect(check).toMatchObject({ status: 'watch', basis: 'measured' });
  });

  it('watches a trip that never reaches 14 V', () => {
    expect(of('voltage', { rows: series('module_voltage', [12.0, 12.5]), diagnostics: null }).status).toBe('watch');
  });

  it('is unknown when the car never went READY (run time stayed 0 s)', () => {
    const rows = [...series('run_time', [0, 0]), ...series('module_voltage', [12.1, 12.1])];
    expect(of('voltage', { rows, diagnostics: null })).toMatchObject({
      status: 'unknown',
      line: 'The car was never READY on this trip (run time stayed at 0 s); the 12V converter only charges in READY',
    });
  });
});

describe('misfire', () => {
  it('is green for last cycle 2/3/4/0', () => {
    const diagnostics: Diagnostics = { '0E': ecu({ mode06: mode06([2, 3, 4, 0]) }) };
    const check = of('misfire', { rows: [], diagnostics });
    expect(check.status).toBe('green');
    expect(check.line).toContain('2 / 3 / 4 / 0');
  });

  it('watches last cycle 2/3/9/0', () => {
    const diagnostics: Diagnostics = { '0E': ecu({ mode06: mode06([2, 3, 9, 0]) }) };
    expect(of('misfire', { rows: [], diagnostics }).status).toBe('watch');
  });

  it('is unknown without Mode 06 data', () => {
    expect(of('misfire', { rows: [], diagnostics: { '0E': ecu() } }).status).toBe('unknown');
  });
});

describe('distance', () => {
  it('is unknown when distance since codes cleared was not read', () => {
    const check = of('distance', { rows: [], diagnostics: null, priorDistanceSinceClear: { '0E': 1000 } }, GENERIC);
    expect(check.status).toBe('unknown');
    expect(check.source).toBe('');
  });

  it('is unknown on a first trip with no prior history on both GENERIC and GP5', () => {
    const input: HealthInput = { rows: series('distance_since_clear', [1200]), diagnostics: null };
    for (const profile of [GENERIC, GP5]) {
      const check = of('distance', input, profile);
      expect(check.status).toBe('unknown');
      expect(check.line).toContain('0E 1200 km');
      expect(check.source).toBe('');
    }
  });

  it('is unknown when prior history only covers a different ECU', () => {
    const check = of(
      'distance',
      { rows: series('distance_since_clear', [1200], '0E'), diagnostics: null, priorDistanceSinceClear: { '05': 2500 } },
      GENERIC,
    );
    expect(check.status).toBe('unknown');
    expect(check.source).toBe('');
  });

  it('is green when distance increases or stays equal on both GENERIC and GP5', () => {
    for (const profile of [GENERIC, GP5]) {
      const higher = of(
        'distance',
        {
          rows: series('distance_since_clear', [1180, 1200]),
          diagnostics: null,
          priorDistanceSinceClear: { '0E': 1000 },
        },
        profile,
      );
      expect(higher.status).toBe('green');
      expect(higher.line).toBe('0E 1200 km (previous high: 0E 1000 km)');
      expect(higher.source).toBe('Previous trips on this device');

      const equal = of(
        'distance',
        {
          rows: series('distance_since_clear', [1000]),
          diagnostics: null,
          priorDistanceSinceClear: { '0E': 1000 },
        },
        profile,
      );
      expect(equal.status).toBe('green');
    }
  });

  it('watches when any ECU drops below its prior highest count', () => {
    const dropped = of(
      'distance',
      {
        rows: series('distance_since_clear', [100, 120]),
        diagnostics: null,
        priorDistanceSinceClear: { '0E': 1000 },
      },
      GENERIC,
    );
    expect(dropped.status).toBe('watch');
    expect(dropped.line).toContain('0E 120 km');
    expect(dropped.line).toContain('0E 1000 km');
    expect(dropped.source).toBe('Previous trips on this device');

    const mixed = of(
      'distance',
      {
        rows: [...series('distance_since_clear', [1300], '0E'), ...series('distance_since_clear', [50], '05')],
        diagnostics: null,
        priorDistanceSinceClear: { '0E': 1200, '05': 2500 },
      },
      GP5,
    );
    expect(mixed.status).toBe('watch');
    expect(mixed.line).toContain('05 2500 km');
  });
});

describe('healthChecks in imperial units', () => {
  it('converts coolant, warm-up, and distance lines to °F and miles without changing verdicts', () => {
    const input: HealthInput = {
      rows: [...coldStart(400), ...series('distance_since_clear', [1200])],
      diagnostics: null,
      priorDistanceSinceClear: { '0E': 1000 },
    };
    const checks = healthChecks(input, GP5, EN, 'imperial');
    const byId = (id: HealthCheckId): HealthCheck | undefined => checks.find((c) => c.id === id);
    expect(byId('warmup')?.status).toBe('green');
    expect(byId('warmup')?.line).toContain('176 °F');
    expect(byId('coolant')?.status).toBe('green');
    expect(byId('coolant')?.line).toBe('Peak 176 °F (this car runs 163–185 °F warm)');
    expect(byId('distance')?.status).toBe('green');
    expect(byId('distance')?.line).toBe('0E 746 mi (previous high: 0E 621 mi)');
  });
});
