/**
 * Unit tests ported from `tools/obd-logger/tests/test_analysis.py`: every `summarize` case, on synthetic rows.
 */

import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { summarize, type SummaryRow, type TripSummary } from './summary';

/** Where a synthetic series starts, which ECU it came from, and how far apart its samples are. */
interface SeriesOptions {
  ecu?: string;
  tStart?: number;
  step?: number;
}

/** Rows for one PID: `values` at `tStart`, `step` seconds apart. */
const series = (
  name: string,
  values: readonly number[],
  { ecu = '0E', tStart = 0, step = 1 }: SeriesOptions = {},
): SummaryRow[] =>
  values.map(
    (value: number, i: number): SummaryRow => ({ t: tStart + i * step, ecu, name, value }),
  );

/** `values` repeated `times` times, as Python's `list * n`. */
const repeat = (values: readonly number[], times: number): number[] =>
  Array.from({ length: times }, (): readonly number[] => values).flat();

/** The layout the Python tests use: speed, RPM (both ECUs), coolant and the single-range PIDs. */
const drive = (): SummaryRow[] => [
  ...series('speed', [0, 0, 10, 10, 10, 10, 10, 10, 10, 10]),
  ...series('rpm', [0, 0, 0, 0, 1000, 1000, 0, 0, 0, 1000]),
  ...series('coolant_temp', [58, 58, 58, 61, 61, 71, 71, 71, 71, 81]),
  ...series('hv_battery_charge', [50, 60, 55]),
  ...series('ltft_b1', [0.78, 1.56]),
  ...series('stft_b1', [-12.5, 6.25]),
  ...series('module_voltage', [14.3, 14.5]),
  ...series('absolute_load', [0, 4000, 50]),
  ...series('distance_since_clear', [100, 105], { step: 9 }),
  // ECU 05 duplicates must not change the result.
  ...series('rpm', [999, 999, 999, 999, 999, 999, 999, 999, 999, 999], { ecu: '05' }),
];

/** The summary, throwing instead of `!` when the drive has no rows. */
const summaryOf = (rows: readonly SummaryRow[], profile = GP5): TripSummary => {
  const summary = summarize(rows, profile);
  if (summary === null) throw new Error('expected a summary');
  return summary;
};

describe('summarize', () => {
  it('summarises a synthetic drive', () => {
    const r = summaryOf(drive());
    expect(r.durationS).toBe(9);
    expect(r.speedHz).toBeCloseTo(1.0);
    expect(r.distanceKm).toBeCloseTo(75 / 3600);
    expect(r.distancePid31Km).toBeCloseTo(5.0);
    expect(r.evWhileMoving).toBeCloseTo(5 / 8);
    expect(r.engineOnFraction).toBeCloseTo(0.3);
    expect(r.engineTransitions).toBe(3);
    expect(r.coolantStart).toBe(58);
    expect(r.coolantEnd).toBe(81);
    expect(r.warmup).toEqual([
      { targetC: 60, atS: 3, engineS: 0 },
      { targetC: 70, atS: 5, engineS: 1 },
      { targetC: 80, atS: 9, engineS: 2 },
    ]);
    expect([r.hvStart, r.hvMin, r.hvMax, r.hvEnd]).toEqual([50, 50, 60, 55]);
    expect([r.ltftMin, r.ltftMax, r.stftMin, r.stftMax]).toEqual([0.78, 1.56, -12.5, 6.25]);
    expect([r.voltageMin, r.voltageMax]).toEqual([14.3, 14.5]);
  });

  it('integrates speed into distance', () => {
    // 101 samples 1 s apart at 36 km/h: 100 s of driving.
    expect(summaryOf(series('speed', Array.from({ length: 101 }, (): number => 36))).distanceKm).toBeCloseTo(1.0);
  });

  it('measures warm-up against engine running time', () => {
    expect(summaryOf(drive()).warmup.map((p): number => p.engineS)).toEqual([0, 1, 2]);
  });

  it('keeps warm-up engine time independent of the clock origin', () => {
    const rows = [
      ...series('speed', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { tStart: 1000 }),
      ...series('rpm', [0, 0, 0, 0, 1000, 1000, 0, 0, 0, 1000], { tStart: 1000 }),
      ...series('coolant_temp', [58, 58, 58, 61, 61, 71, 71, 71, 71, 81], { tStart: 1000 }),
    ];
    const r = summaryOf(rows);
    expect(r.warmup.map((p): number => p.engineS)).toEqual([0, 1, 2]);
    expect(r.warmup.map((p): number => p.atS)).toEqual([3, 5, 9]);
  });

  it('finds gear peaks from two synthetic gears', () => {
    const speed = [...repeat([0], 5), ...repeat([50], 30), ...repeat([60], 30), ...repeat([10], 5)];
    const rpm = [...repeat([0], 5), ...repeat([1400, 1410, 1390], 10), ...repeat([2040, 2046, 2034], 10), ...repeat([800], 5)];
    const peaks = summaryOf([...series('speed', speed), ...series('rpm', rpm)]).gearPeaks;

    expect(peaks).toHaveLength(2);
    const [first, second] = peaks;
    expect(Math.abs((first?.rpmPerKmh ?? 0) - 28.0)).toBeLessThan(0.3);
    expect(Math.abs((second?.rpmPerKmh ?? 0) - 34.0)).toBeLessThan(0.3);
    expect(first?.spread).toBeLessThan(0.5);
    expect(second?.spread).toBeLessThan(0.5);
    expect(first?.n).toBe(29);
    expect(second?.n).toBe(29);
  });

  it('counts absolute-load outliers and excludes them from the maximum', () => {
    const r = summaryOf(drive());
    expect(r.absoluteLoadOutliers).toBe(1);
    expect(r.absoluteLoadMax).toBe(50);
  });

  it('omits coolant targets that are never reached', () => {
    const rows = [...series('coolant_temp', [40, 50]), ...series('rpm', [0, 0]), ...series('speed', [0, 0])];
    expect(summaryOf(rows).warmup).toEqual([]);
  });

  it('reports the RPM rate and the largest gap', () => {
    const rows = [
      ...series('rpm', [1000, 1000, 1000, 1000], { step: 0.5 }),
      ...series('rpm', [1000, 1000, 1000], { tStart: 4.5, step: 0.5 }),
    ];
    const r = summaryOf(rows);
    expect(r.rpmHz).toBeCloseTo(6 / 5.5);
    expect(r.rpmMaxGapS).toBeCloseTo(3.0);
  });

  it('returns null for no rows', () => {
    expect(summarize([], GP5)).toBeNull();
  });

  it('uses the only answering ECU when the profile expects none', () => {
    const rows = [...series('speed', [0, 36], { ecu: '05' }), ...series('rpm', [0, 1000], { ecu: '05' })];
    const r = summaryOf(rows, GENERIC);
    expect(r.speedHz).toBeCloseTo(1.0);
    expect(r.distanceKm).toBeCloseTo(0.005);
    expect(r.engineOnFraction).toBeCloseTo(0.5);
  });

  it('keeps any absolute load when the profile sets no ceiling', () => {
    const r = summaryOf(series('absolute_load', [4000, 100], { ecu: '05' }), GENERIC);
    expect(r.absoluteLoadOutliers).toBe(0);
    expect(r.absoluteLoadMax).toBe(4000);
  });
});
