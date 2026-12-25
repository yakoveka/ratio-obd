/**
 * Golden health: the four fixture drives must land on the verdicts the recorded data gives, with the stored
 * diagnostics of the sample drive.
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { loadReadingsGz } from '../../../test/fixtures';
import { EN } from '../i18n/en';
import type { Diagnostics } from '../obd/diagnostics';
import { GP5 } from '../vehicles/gp5';
import { healthChecks, type HealthBasis, type HealthCheck, type HealthCheckId, type HealthStatus } from './health';
import type { SummaryRow } from './summary';

/** One drive with the verdicts expected from it; `basis` is checked only where a case sets it. */
interface GoldenCase {
  run: string;
  diagnostics: Diagnostics | null;
  expected: Record<HealthCheckId, HealthStatus>;
  basis?: Partial<Record<HealthCheckId, HealthBasis>>;
}

/** The diagnostics stored with the sample drive. */
const diagnosticsOf = (run: string): Diagnostics =>
  JSON.parse(readFileSync(join(__dirname, '../../../test/fixtures', run, 'diagnostics.json'), 'utf8')) as Diagnostics;

/** The eight checks of one drive's readings. */
const checksOfRun = (run: string, diagnostics: Diagnostics | null): HealthCheck[] => {
  const rows: SummaryRow[] = loadReadingsGz(`drives/${run}.readings.csv.gz`).map(
    (r): SummaryRow => ({ t: r.t, ecu: r.ecu, name: r.name, value: r.value }),
  );
  return healthChecks({ rows, diagnostics }, GP5, EN);
};

/** The eight checks of one golden case. */
const checksOf = (golden: GoldenCase): HealthCheck[] => checksOfRun(golden.run, golden.diagnostics);

const CASES: readonly GoldenCase[] = [
  {
    run: 'drive-warm-city',
    diagnostics: null,
    expected: {
      faults: 'unknown',
      readiness: 'unknown',
      ltft: 'green',
      warmup: 'unknown',
      coolant: 'green',
      voltage: 'green',
      misfire: 'unknown',
      distance: 'unknown',
    },
  },
  {
    run: 'drive-cold-start',
    diagnostics: null,
    expected: {
      faults: 'unknown',
      readiness: 'unknown',
      ltft: 'green',
      warmup: 'green',
      coolant: 'green',
      voltage: 'green',
      misfire: 'unknown',
      distance: 'unknown',
    },
  },
  {
    run: 'drive-warm-highway',
    diagnostics: null,
    expected: {
      faults: 'unknown',
      readiness: 'unknown',
      ltft: 'green',
      warmup: 'unknown',
      coolant: 'green',
      voltage: 'green',
      misfire: 'unknown',
      distance: 'unknown',
    },
  },
  {
    run: 'drive-voltage-step',
    diagnostics: diagnosticsOf('sample-drive'),
    expected: {
      faults: 'green',
      readiness: 'green',
      ltft: 'green',
      warmup: 'unknown',
      coolant: 'green',
      voltage: 'watch',
      misfire: 'green',
      distance: 'unknown',
    },
    basis: { voltage: 'hypothesis' },
  },
];

describe('health of a whole drive', () => {
  it.each(CASES)('lands on the recorded verdicts for $run', (golden: GoldenCase) => {
    const checks = checksOf(golden);
    expect(checks).toHaveLength(8);
    for (const check of checks) {
      expect({ id: check.id, status: check.status }).toEqual({ id: check.id, status: golden.expected[check.id] });
      if (golden.basis?.[check.id] !== undefined) expect(check.basis).toBe(golden.basis[check.id]);
    }
  });

  it('reports the measured 80 °C warm-up of the cold-start drive', () => {
    const warmup = checksOfRun('drive-cold-start', null).find((check): boolean => check.id === 'warmup');
    expect(warmup?.line.startsWith('80 °C after 6.8 min')).toBe(true);
  });

  it('reports the recorded misfire counts of the scanned drive', () => {
    const misfire = checksOfRun('drive-voltage-step', diagnosticsOf('sample-drive')).find(
      (check): boolean => check.id === 'misfire',
    );
    expect(misfire?.line).toContain('2 / 3 / 4 / 0');
  });
});
