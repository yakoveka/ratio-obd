/** Trends across trips: what one stored trip contributes, and what it must leave out. */

import type { Diagnostics } from '../obd/diagnostics';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import type { TripSummary } from './summary';
import { axisTicks, nearestByTime, tripTrends, type TrendPoint, type TrendTrip } from './trends';

const SUMMARY: TripSummary = {
  durationS: 1500,
  speedHz: 9,
  distanceKm: 10,
  evWhileMoving: 0.4,
  engineOnFraction: 0.5,
  engineTransitions: 60,
  coolantStart: 8,
  coolantEnd: 74,
  warmup: [
    { targetC: 60, atS: 450, engineS: 340 },
    { targetC: 80, atS: 600, engineS: 444 },
  ],
  hvStart: null,
  hvMin: null,
  hvMax: null,
  hvEnd: null,
  ltftMin: -7.8125,
  ltftMax: -5.46875,
  stftMin: null,
  stftMax: null,
  voltageMin: null,
  voltageMax: null,
  absoluteLoadMax: null,
  absoluteLoadOutliers: 0,
  rpmHz: 9,
  rpmMaxGapS: 0.2,
  distancePid31Km: 10,
  gearPeaks: [],
};

/** Mode 06 as ECU 0E sent it on 2026-12-01: last-cycle counts 31 / 37 / 40 / 20. */
const DIAGNOSTICS: Diagnostics = {
  '05': { stored: [], pending: [], permanent: [] },
  '0E': {
    stored: [],
    pending: [],
    permanent: [],
    mode06: {
      A2: '46A20B2400030000FFFFA20C24001F0000FFFF',
      A3: '46A30B2400060000FFFFA30C2400250000FFFF',
      A4: '46A40B2400050000FFFFA40C2400280000FFFF',
      A5: '46A50B2400020000FFFFA50C2400140000FFFF',
    },
  },
};

const trip = (summary: Partial<TripSummary> | null, diagnostics: Diagnostics | null = DIAGNOSTICS): TrendTrip => ({
  id: 'a',
  startedAt: '2026-12-14T10:04:16.410Z',
  summary: summary === null ? null : { ...SUMMARY, ...summary },
  diagnostics,
});

const only = (t: TrendTrip, profile = GP5): TrendPoint | undefined => tripTrends([t], profile)[0];

describe('tripTrends', () => {
  it('reads fuel trim, misfires and cold-start warm-up from the stored trip', () => {
    expect(only(trip({}))).toEqual({
      tripId: 'a',
      startedAt: '2026-12-14T10:04:16.410Z',
      ltft: { min: -7.8125, max: -5.46875 },
      misfires: [31, 37, 40, 20],
      warmup: { startC: 8, engineS: 444 },
    });
  });

  it('drops the placeholder engine values when the engine never ran, but keeps the misfire counts', () => {
    const point = only(trip({ engineOnFraction: 0, ltftMin: 0, ltftMax: 0 }));
    expect(point?.ltft).toBeNull();
    expect(point?.warmup).toBeNull();
    expect(point?.misfires).toEqual([31, 37, 40, 20]);
  });

  it('has no engine values without a summary', () => {
    expect(only(trip(null))).toMatchObject({ ltft: null, warmup: null });
  });

  it('has no misfires without diagnostics or without Mode 06', () => {
    expect(only(trip({}, null))?.misfires).toBeNull();
    expect(only(trip({}, { '0E': { stored: [], pending: [], permanent: [] } }))?.misfires).toBeNull();
  });

  it('has no warm-up for a start above 25 °C', () => {
    expect(only(trip({ coolantStart: 25 }))?.warmup).not.toBeNull();
    expect(only(trip({ coolantStart: 26 }))?.warmup).toBeNull();
    expect(only(trip({ coolantStart: null }))?.warmup).toBeNull();
  });

  it('keeps a cold start that never reached the target', () => {
    expect(only(trip({ warmup: [{ targetC: 60, atS: 450, engineS: 340 }] }))?.warmup).toEqual({
      startC: 8,
      engineS: null,
    });
  });

  it('has no warm-up on a car with no baseline', () => {
    expect(only(trip({}), GENERIC)?.warmup).toBeNull();
  });

  it('orders the trips oldest first', () => {
    const newer = { ...trip({}), id: 'b', startedAt: '2026-12-18T11:31:53.276Z' };
    expect(tripTrends([newer, trip({})], GP5).map((p): string => p.tripId)).toEqual(['a', 'b']);
  });
});

describe('nearestByTime', () => {
  it('picks the closest item, or null from none', () => {
    const items = [{ atMs: 0 }, { atMs: 100 }, { atMs: 110 }];
    expect(nearestByTime(items, 60)).toBe(items[1]);
    expect(nearestByTime(items, 500)).toBe(items[2]);
    expect(nearestByTime([], 60)).toBeNull();
  });
});

describe('axisTicks', () => {
  it('covers the largest value in round steps', () => {
    expect(axisTicks(40)).toEqual([0, 10, 20, 30, 40]);
    expect(axisTicks(20.9)).toEqual([0, 5, 10, 15, 20, 25]);
    expect(axisTicks(6.8)).toEqual([0, 2, 4, 6, 8]);
    expect(axisTicks(0)).toEqual([0, 1]);
  });
});
