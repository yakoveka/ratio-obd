/**
 * Trip prints: which moments of a drive are kept, on synthetic rows and on a whole recorded drive.
 */

import { loadReadingsGz } from '../../../test/fixtures';
import { GP5 } from '../vehicles/gp5';
import { inferGear } from './gear';
import type { SummaryRow } from './summary';
import { PRINT_MAX_POINTS, tripPrint } from './tripPrint';

const row = (t: number, name: string, value: number): SummaryRow => ({ t, ecu: '0E', name, value });

describe('tripPrint', () => {
  it('pairs each engine-on sample with the speed in force', () => {
    const rows = [
      row(0, 'speed', 40),
      row(0, 'rpm', 1958),
      row(1, 'rpm', 1962),
      row(2, 'speed', 41),
      row(2, 'rpm', 2004),
    ];
    expect(tripPrint(rows, GP5)).toEqual([
      { speed: 40, rpm: 1960 },
      { speed: 40, rpm: 1960 },
      { speed: 41, rpm: 2000 },
    ]);
  });

  it('leaves out electric driving, walking pace and rpm read before any speed', () => {
    const rows = [
      row(0, 'rpm', 1200),
      row(1, 'speed', 30),
      row(1, 'rpm', 0),
      row(2, 'speed', 5),
      row(2, 'rpm', 1200),
    ];
    expect(tripPrint(rows, GP5)).toEqual([]);
  });

  it('looks at fixed moments, so an engine start after electric driving is not picked out', () => {
    // 1,000 s at 10 Hz: every 21.1 s the engine spins up through 100 rpm and runs for 11.1 s, else electric. The cycle
    // is no multiple of the 2 s slices, so the fixed moments fall all over it.
    const rows: SummaryRow[] = [row(0, 'speed', 40)];
    for (let i = 0; i < 10_000; i += 1) {
      const phase = i % 211;
      rows.push(row(i / 10, 'rpm', phase < 100 ? 0 : phase === 100 ? 100 : 1960));
    }
    const print = tripPrint(rows, GP5);
    const starts = print.filter((p): boolean => p.rpm === 100).length;
    expect(print.length).toBeGreaterThan(200);
    // One engine-on sample in 111 is a start.
    expect(starts / print.length).toBeLessThan(0.1);
  });

  it('is empty without rpm', () => {
    expect(tripPrint([row(0, 'speed', 30)], GP5)).toEqual([]);
    expect(tripPrint([], GP5)).toEqual([]);
  });

  it('caps a whole 40-minute drive and still shows 2nd to 7th gear', () => {
    const rows = loadReadingsGz('drives/drive-cold-start.readings.csv.gz').map(
      (r): SummaryRow => ({ t: r.t, ecu: r.ecu, name: r.name, value: r.value }),
    );
    const print = tripPrint(rows, GP5);
    expect(print.length).toBeGreaterThan(100);
    expect(print.length).toBeLessThanOrEqual(PRINT_MAX_POINTS);
    const gears = new Set(print.map((p): unknown => inferGear(p.rpm, p.speed, GP5)));
    for (const gear of [2, 3, 4, 5, 6, 7]) expect(gears).toContain(gear);
  });
});
