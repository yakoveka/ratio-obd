/**
 * One logged drive summarised into the numbers the report prints.
 *
 * Port of `summarize`, `_series`, `_engine_seconds_until` and `_gear_peaks` from
 * `tools/obd-logger/src/obd_logger/analysis.py`: the same filters, the same order of the floating-point sums and the
 * same edge rules, so the app agrees with `obd-logger report` on the same readings.
 */

import type { VehicleProfile } from '../vehicles/generic';

/** One row as summarize needs it (readings.csv / readings table columns). */
export interface SummaryRow {
  t: number;
  ecu: string | null;
  name: string;
  value: number;
}

/** When one coolant target °C was reached: seconds since the first row, and engine-running seconds up to it. */
export interface WarmupPoint {
  targetC: number;
  atS: number;
  engineS: number;
}

/** One gear peak: RPM per km/h center and spread, over `n` steady samples (Python's `center, pstdev, n`). */
export interface GearPeak {
  rpmPerKmh: number;
  spread: number;
  n: number;
}

/** One trip as `analysis.py` reports it; every number is `null` when the trip has no series for it. */
export interface TripSummary {
  durationS: number;
  speedHz: number | null;
  distanceKm: number | null;
  evWhileMoving: number | null;
  engineOnFraction: number | null;
  engineTransitions: number;
  coolantStart: number | null;
  coolantEnd: number | null;
  warmup: WarmupPoint[];
  hvStart: number | null;
  hvMin: number | null;
  hvMax: number | null;
  hvEnd: number | null;
  ltftMin: number | null;
  ltftMax: number | null;
  stftMin: number | null;
  stftMax: number | null;
  voltageMin: number | null;
  voltageMax: number | null;
  absoluteLoadMax: number | null;
  absoluteLoadOutliers: number;
  rpmHz: number | null;
  rpmMaxGapS: number | null;
  distancePid31Km: number | null;
  gearPeaks: GearPeak[];
}

/** Coolant targets the summary reports on, in report order: 60, 70, 80 °C. */
export const WARMUP_TARGETS_C: readonly number[] = [60, 70, 80];

/** Steady samples must be at least this fast for a gear peak, km/h. */
const GEAR_MIN_SPEED_KMH = 15;

/** …and the speed must not have changed by more than this since the previous sample, km/h. */
const GEAR_MAX_SPEED_STEP_KMH = 1;

/** A peak's window: ±7 % around the bucket's center. */
const GEAR_WINDOW = 0.07;

/** A bucket is a peak when it holds at least this many samples… */
const GEAR_MIN_COUNT = 3;

/** …or this share of the steady samples, whichever is larger. */
const GEAR_MIN_SHARE = 0.005;

/** Histogram buckets are this share wide (log-spaced): a gear's spread grows with its RPM per km/h. */
const GEAR_BUCKET_WIDTH = 0.02;

/** A candidate whose samples spread wider than this share of their mean is background, not a gear (flat over ±7 %: ~4 %). */
const GEAR_MAX_SPREAD = 0.03;

/** A `(t, value)` pair, in row order. */
type Pair = readonly [number, number];

/**
 * `(t, value)` pairs for `name`, from the profile's first ECU (the engine) when it answered, else from the ECU of the
 * first row that did. `_series` with the engine address taken from the profile instead of `"0E"`.
 */
export const series = (rows: readonly SummaryRow[], name: string, profile: VehicleProfile): Pair[] => {
  const named = rows.filter((r: SummaryRow): boolean => r.name === name);
  const engineEcu = profile.ecus[0]?.address ?? null;
  const ecu = named.some((r: SummaryRow): boolean => r.ecu === engineEcu) ? engineEcu : (named[0]?.ecu ?? null);
  return named.filter((r: SummaryRow): boolean => r.ecu === ecu).map((r: SummaryRow): Pair => [r.t, r.value]);
};

/** Index of the last time at or before `t`, or −1 when there is none: `bisect.bisect_right(times, t) - 1`. */
const lastIndexAtOrBefore = (times: readonly number[], t: number): number => {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const at = times[mid];
    if (at !== undefined && at <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
};

/**
 * Cumulative seconds the engine ran (RPM > 0) from the series start up to `t`: each sample holds its value until the
 * next one, and the last one covers nothing. `_engine_seconds_until`.
 */
const engineSecondsUntil = (rpm: readonly Pair[], t: number): number => {
  let seconds = 0;
  for (let i = 0; i < rpm.length - 1; i += 1) {
    const start = rpm[i];
    const next = rpm[i + 1];
    if (start === undefined || next === undefined) continue;
    if (start[0] < t && start[1] > 0) seconds += Math.min(next[0], t) - start[0];
  }
  return seconds;
};

/** Sum left to right, as Python's `sum` does; the order decides the last bits. */
const total = (values: readonly number[]): number => {
  let sum = 0;
  for (const value of values) sum += value;
  return sum;
};

/** `statistics.mean`. */
const mean = (values: readonly number[]): number => total(values) / values.length;

/** Population standard deviation, `statistics.pstdev`. */
const pstdev = (values: readonly number[]): number => {
  const center = mean(values);
  const squares = values.map((value: number): number => (value - center) ** 2);
  return Math.sqrt(total(squares) / values.length);
};

/** Smallest value in row order, or `null` for an empty series. */
const minValue = (values: readonly number[]): number | null => {
  let out: number | null = null;
  for (const value of values) out = out === null || value < out ? value : out;
  return out;
};

/** Largest value in row order, or `null` for an empty series. */
const maxValue = (values: readonly number[]): number | null => {
  let out: number | null = null;
  for (const value of values) out = out === null || value > out ? value : out;
  return out;
};

/**
 * Peaks of RPM per km/h on steady engine-on samples, sorted by center: `_gear_peaks`. Samples go into buckets 2 % wide;
 * a bucket is a peak when it is at least the threshold, above the bucket below and not below the bucket above; its
 * center and spread come from the samples within ±7 % of the bucket's middle, and a candidate whose samples are not
 * concentrated (spread over 3 % of their mean) is background, not a gear.
 */
const gearPeaks = (rpm: readonly Pair[], speed: readonly Pair[]): GearPeak[] => {
  if (rpm.length === 0 || speed.length === 0) return [];
  const speedT = speed.map((pair: Pair): number => pair[0]);
  const steady: number[] = [];
  for (const [t, revs] of rpm) {
    const i = lastIndexAtOrBefore(speedT, t);
    if (revs <= 0 || i < 1) continue;
    const kmh = speed[i]?.[1];
    const previous = speed[i - 1]?.[1];
    if (kmh === undefined || previous === undefined) continue;
    if (kmh >= GEAR_MIN_SPEED_KMH && Math.abs(kmh - previous) <= GEAR_MAX_SPEED_STEP_KMH) steady.push(revs / kmh);
  }
  if (steady.length === 0) return [];

  const step = Math.log1p(GEAR_BUCKET_WIDTH);
  const counts = new Map<number, number>();
  for (const value of steady) {
    const bucket = Math.floor(Math.log(value) / step);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  const threshold = Math.max(GEAR_MIN_COUNT, GEAR_MIN_SHARE * steady.length);
  const peaks: GearPeak[] = [];
  for (const bucket of [...counts.keys()].sort((a: number, b: number): number => a - b)) {
    const count = counts.get(bucket) ?? 0;
    if (count < threshold || count <= (counts.get(bucket - 1) ?? 0) || count < (counts.get(bucket + 1) ?? 0)) {
      continue;
    }
    const center = Math.exp((bucket + 0.5) * step);
    const near = steady.filter((value: number): boolean => Math.abs(value - center) <= GEAR_WINDOW * center);
    if (pstdev(near) / mean(near) > GEAR_MAX_SPREAD) continue;
    peaks.push({ rpmPerKmh: mean(near), spread: pstdev(near), n: near.length });
  }
  return peaks.sort(
    (a: GearPeak, b: GearPeak): number => a.rpmPerKmh - b.rpmPerKmh || a.spread - b.spread || a.n - b.n,
  );
};

/**
 * Summarises one drive the way `analysis.py` does.
 *
 * @param rows - The trip's readings, in row order.
 * @param profile - The car: its first ECU is the engine, its `absolute_load` ceiling drops outlier samples.
 * @returns The summary, or `null` when there are no rows (Python raises there).
 */
export const summarize = (rows: readonly SummaryRow[], profile: VehicleProfile): TripSummary | null => {
  if (rows.length === 0) return null;
  let t0 = Infinity;
  let tEnd = -Infinity;
  for (const row of rows) {
    t0 = Math.min(t0, row.t);
    tEnd = Math.max(tEnd, row.t);
  }

  const speed = series(rows, 'speed', profile);
  const rpm = series(rows, 'rpm', profile);
  const speedFirst = speed[0];
  const speedLast = speed[speed.length - 1];
  const rpmFirst = rpm[0];
  const rpmLast = rpm[rpm.length - 1];
  const speedHz = speed.length > 1 && speedFirst && speedLast ? (speed.length - 1) / (speedLast[0] - speedFirst[0]) : null;
  const rpmHz = rpm.length > 1 && rpmFirst && rpmLast ? (rpm.length - 1) / (rpmLast[0] - rpmFirst[0]) : null;
  let rpmMaxGapS: number | null = null;
  for (let i = 1; i < rpm.length; i += 1) {
    const before = rpm[i - 1];
    const after = rpm[i];
    if (before === undefined || after === undefined) continue;
    const gap = after[0] - before[0];
    rpmMaxGapS = rpmMaxGapS === null ? gap : Math.max(rpmMaxGapS, gap);
  }

  let evWhileMoving: number | null = null;
  let engineOnFraction: number | null = null;
  let engineTransitions = 0;
  if (rpm.length > 0 && speed.length > 0) {
    const speedT = speed.map((pair: Pair): number => pair[0]);
    let moving = 0;
    let ev = 0;
    for (const [t, revs] of rpm) {
      // The speed in force at this moment; before the first speed row, its first value.
      const kmh = speed[Math.max(lastIndexAtOrBefore(speedT, t), 0)]?.[1] ?? 0;
      if (kmh > 0) {
        moving += 1;
        if (revs === 0) ev += 1;
      }
    }
    evWhileMoving = moving > 0 ? ev / moving : null;
    let on = 0;
    for (const [, revs] of rpm) if (revs > 0) on += 1;
    engineOnFraction = on / rpm.length;
    for (let i = 1; i < rpm.length; i += 1) {
      const before = rpm[i - 1];
      const after = rpm[i];
      if (before === undefined || after === undefined) continue;
      if ((before[1] > 0) !== (after[1] > 0)) engineTransitions += 1;
    }
  }

  let distanceKm: number | null = null;
  if (speed.length > 1) {
    let kmhSeconds = 0;
    for (let i = 1; i < speed.length; i += 1) {
      const before = speed[i - 1];
      const after = speed[i];
      if (before === undefined || after === undefined) continue;
      kmhSeconds += ((before[1] + after[1]) / 2) * (after[0] - before[0]);
    }
    distanceKm = kmhSeconds / 3600;
  }

  const distance = series(rows, 'distance_since_clear', profile);
  const coolant = series(rows, 'coolant_temp', profile);
  const hv = series(rows, 'hv_battery_charge', profile).map((pair: Pair): number => pair[1]);
  const ltft = series(rows, 'ltft_b1', profile).map((pair: Pair): number => pair[1]);
  const stft = series(rows, 'stft_b1', profile).map((pair: Pair): number => pair[1]);
  const volts = series(rows, 'module_voltage', profile).map((pair: Pair): number => pair[1]);
  const load = series(rows, 'absolute_load', profile).map((pair: Pair): number => pair[1]);
  const loadCeiling = profile.plausibleMax['absolute_load'];
  const plausibleLoad = load.filter((value: number): boolean => loadCeiling === undefined || value <= loadCeiling);

  const warmup: WarmupPoint[] = [];
  for (const target of WARMUP_TARGETS_C) {
    const reached = coolant.find(([, value]: Pair): boolean => value >= target);
    if (reached === undefined) continue;
    warmup.push({ targetC: target, atS: reached[0] - t0, engineS: engineSecondsUntil(rpm, reached[0]) });
  }

  const distanceFirst = distance[0];
  const distanceLast = distance[distance.length - 1];
  return {
    durationS: tEnd - t0,
    speedHz,
    distanceKm,
    evWhileMoving,
    engineOnFraction,
    engineTransitions,
    coolantStart: coolant[0]?.[1] ?? null,
    coolantEnd: coolant[coolant.length - 1]?.[1] ?? null,
    warmup,
    hvStart: hv[0] ?? null,
    hvMin: minValue(hv),
    hvMax: maxValue(hv),
    hvEnd: hv[hv.length - 1] ?? null,
    ltftMin: minValue(ltft),
    ltftMax: maxValue(ltft),
    stftMin: minValue(stft),
    stftMax: maxValue(stft),
    voltageMin: minValue(volts),
    voltageMax: maxValue(volts),
    absoluteLoadMax: maxValue(plausibleLoad),
    absoluteLoadOutliers: load.length - plausibleLoad.length,
    rpmHz,
    rpmMaxGapS,
    distancePid31Km:
      distanceFirst !== undefined && distanceLast !== undefined ? distanceLast[1] - distanceFirst[1] : null,
    gearPeaks: gearPeaks(rpm, speed),
  };
};
