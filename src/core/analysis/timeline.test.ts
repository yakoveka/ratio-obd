/**
 * Trip timelines: the engine/electric strip, the 12V line and the replay's moments, on synthetic rows and on whole
 * recorded drives.
 */

import { loadReadingsGz } from '../../../test/fixtures';
import { GP5 } from '../vehicles/gp5';
import { summarize, type SummaryRow } from './summary';
import {
  advance,
  minuteTicks,
  momentAt,
  secondsByState,
  tripTimeline,
  type Segment,
  type TripTimeline,
} from './timeline';

const row = (t: number, name: string, value: number): SummaryRow => ({ t, ecu: '0E', name, value });

/** One rpm and speed sample a second from `from` on, as `[rpm, speed]`. */
const drive = (from: number, samples: readonly (readonly [number, number])[]): SummaryRow[] =>
  samples.flatMap(([rpm, speed], i): SummaryRow[] => [row(from + i, 'rpm', rpm), row(from + i, 'speed', speed)]);

const timelineOf = (rows: readonly SummaryRow[]): TripTimeline => {
  const timeline = tripTimeline(rows, GP5);
  if (timeline === null) throw new Error('no timeline');
  return timeline;
};

describe('tripTimeline', () => {
  it('cuts the drive into stopped, electric and engine stretches', () => {
    const timeline = timelineOf(drive(100, [[0, 0], [0, 0], [0, 20], [1500, 30], [1500, 0], [0, 10], [0, 10]]));
    expect(timeline.durationS).toBe(6);
    // An engine idling at a standstill is still the engine running.
    expect(timeline.segments).toEqual<Segment[]>([
      { fromS: 0, toS: 2, state: 'stopped' },
      { fromS: 2, toS: 3, state: 'electric' },
      { fromS: 3, toS: 5, state: 'engine' },
      { fromS: 5, toS: 6, state: 'electric' },
    ]);
  });

  it('leaves a hole where nothing was read, instead of stretching the last state over it', () => {
    const timeline = timelineOf([...drive(0, [[1500, 30], [1500, 30]]), ...drive(61, [[0, 30], [0, 30]])]);
    expect(timeline.segments).toEqual<Segment[]>([
      { fromS: 0, toS: 1, state: 'engine' },
      { fromS: 1, toS: 61, state: 'gap' },
      { fromS: 61, toS: 62, state: 'electric' },
    ]);
    expect(momentAt(timeline, 30)).toEqual({ speed: null, rpm: null, coolant: null, voltage: null });
  });

  it('breaks the 12V line at the hole', () => {
    const timeline = timelineOf([
      ...drive(0, [[0, 0], [0, 0], [0, 0]]),
      row(0.5, 'module_voltage', 14.4),
      row(2, 'module_voltage', 14.5),
      ...drive(60, [[0, 0], [0, 0]]),
      row(60.5, 'module_voltage', 12.1),
    ]);
    expect(timeline.voltage).toEqual([
      [
        { atS: 0.5, volts: 14.4 },
        { atS: 2, volts: 14.5 },
      ],
      [{ atS: 60.5, volts: 12.1 }],
    ]);
  });

  it('gives the values in force at a moment', () => {
    const timeline = timelineOf([
      ...drive(0, [[0, 10], [1500, 30], [1600, 32]]),
      row(0.2, 'coolant_temp', 71),
      row(1.2, 'module_voltage', 14.4),
    ]);
    expect(momentAt(timeline, 0)).toEqual({ speed: 10, rpm: 0, coolant: null, voltage: null });
    expect(momentAt(timeline, 1.7)).toEqual({ speed: 30, rpm: 1500, coolant: 71, voltage: 14.4 });
    expect(momentAt(timeline, 999)).toEqual({ speed: 32, rpm: 1600, coolant: 71, voltage: 14.4 });
  });

  it('is null without a stretch of rpm', () => {
    expect(tripTimeline([], GP5)).toBeNull();
    expect(tripTimeline([row(0, 'rpm', 0)], GP5)).toBeNull();
  });
});

describe('advance', () => {
  const timeline = timelineOf([...drive(0, [[1500, 30], [1500, 30]]), ...drive(61, [[0, 30], [0, 30], [0, 30]])]);

  it('moves by wall time times the rate and stops at the end', () => {
    expect(advance(timeline, 0, 50, 10)).toBe(0.5);
    expect(advance(timeline, 62.9, 1000, 10)).toBe(63);
  });

  it('takes one short step after the app was away, not the whole absence', () => {
    expect(advance(timeline, 0, 30_000, 10)).toBe(1);
  });

  it('jumps over a hole', () => {
    expect(advance(timeline, 0.9, 50, 10)).toBe(61);
  });
});

describe('minuteTicks', () => {
  it('keeps to a few round minutes', () => {
    expect(minuteTicks(40 * 60)).toEqual([0, 10, 20, 30, 40]);
    expect(minuteTicks(18.4 * 60)).toEqual([0, 5, 10, 15]);
    expect(minuteTicks(50)).toEqual([0]);
    expect(minuteTicks(200 * 60).length).toBeLessThanOrEqual(5);
  });
});

describe('a whole recorded drive', () => {
  it.each(['drive-warm-city', 'drive-cold-start', 'drive-warm-highway', 'drive-voltage-step'])(
    '%s agrees with its summary',
    (run: string) => {
      const rows: SummaryRow[] = loadReadingsGz(`drives/${run}.readings.csv.gz`);
      const summary = summarize(rows, GP5);
      const timeline = timelineOf(rows);
      const { segments, durationS } = timeline;

      expect(segments[0]?.fromS).toBe(0);
      expect(segments[segments.length - 1]?.toS).toBeCloseTo(durationS, 6);
      segments.slice(1).forEach((s, i): void => expect(s.fromS).toBe(segments[i]?.toS));

      const seconds = secondsByState(timeline);
      const read = seconds.engine + seconds.electric + seconds.stopped;
      expect(seconds.engine / read).toBeCloseTo(summary?.engineOnFraction ?? NaN, 1);

      const volts = timeline.voltage.flat().map((p): number => p.volts);
      expect(Math.min(...volts)).toBe(summary?.voltageMin);
      expect(Math.max(...volts)).toBe(summary?.voltageMax);
    },
  );
});
