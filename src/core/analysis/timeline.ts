/**
 * One trip laid out over time: what moved the car, the 12V line, and the values in force at any moment of the replay.
 * All times are seconds since the trip's first rpm reading.
 */

import type { VehicleProfile } from '../vehicles/generic';
import { series, type SummaryRow } from './summary';

/** `engine` = running, even at a standstill; `electric` = moving with it off; `gap` = nothing was read. */
export type DriveState = 'engine' | 'electric' | 'stopped' | 'gap';

/** A stretch of one state. Segments touch each other and cover the whole trip. */
export interface Segment {
  fromS: number;
  toS: number;
  state: DriveState;
}

/** One 12V reading. */
export interface VoltagePoint {
  atS: number;
  volts: number;
}

/** The values in force at one moment; `null` when not read recently enough. */
export interface Moment {
  speed: number | null;
  rpm: number | null;
  coolant: number | null;
  voltage: number | null;
}

export interface TripTimeline {
  durationS: number;
  segments: Segment[];
  /** Unbroken runs of readings; the line stops between them. */
  voltage: VoltagePoint[][];
  /** One moment per {@link MOMENT_S}, for {@link momentAt}. */
  moments: Moment[];
}

/** The value names {@link tripTimeline} reads. */
export const TIMELINE_NAMES: readonly string[] = ['rpm', 'speed', 'coolant_temp', 'module_voltage'];

/** Spacing of the stored moments. */
const MOMENT_S = 0.5;

/** rpm and speed come several times a second: this long without one means the link was down. */
const FAST_GAP_S = 5;

/** Coolant and 12V come every 0.5 to 6 s, depending on how the ECU answers. */
const SLOW_GAP_S = 10;

/** Tick steps for the time axis, minutes. */
const TICK_STEPS_MIN: readonly number[] = [1, 2, 5, 10, 15, 20, 30, 60, 120, 240];

const MAX_TICKS = 5;

type Pair = readonly [number, number];

/** Reads a series at rising times: the last value at or before `t`, or `null` when it is older than `maxAgeS`. */
const reader = (pairs: readonly Pair[], maxAgeS: number): ((t: number) => number | null) => {
  let at = -1;
  return (t: number): number | null => {
    while ((pairs[at + 1]?.[0] ?? Infinity) <= t) at += 1;
    const last = pairs[at];
    return last === undefined || t - last[0] > maxAgeS ? null : last[1];
  };
};

const segmentsOf = (rpm: readonly Pair[], speed: readonly Pair[], start: number): Segment[] => {
  const segments: Segment[] = [];
  const speedAt = reader(speed, FAST_GAP_S);
  const add = (from: number, to: number, state: DriveState): void => {
    const last = segments[segments.length - 1];
    if (last !== undefined && last.state === state) last.toS = to - start;
    else segments.push({ fromS: from - start, toS: to - start, state });
  };
  rpm.forEach(([t, revs], i): void => {
    const next = rpm[i + 1];
    if (next === undefined) return;
    if (next[0] - t > FAST_GAP_S) add(t, next[0], 'gap');
    else add(t, next[0], revs > 0 ? 'engine' : (speedAt(t) ?? 0) > 0 ? 'electric' : 'stopped');
  });
  return segments;
};

const voltageRuns = (pairs: readonly Pair[], start: number): VoltagePoint[][] => {
  const runs: VoltagePoint[][] = [];
  let previous = -Infinity;
  for (const [t, volts] of pairs) {
    const point: VoltagePoint = { atS: t - start, volts };
    if (t - previous > SLOW_GAP_S) runs.push([point]);
    else runs[runs.length - 1]?.push(point);
    previous = t;
  }
  return runs;
};

/** The timeline of one trip, or `null` when it has no stretch of rpm readings. */
export const tripTimeline = (rows: readonly SummaryRow[], profile: VehicleProfile): TripTimeline | null => {
  const rpm = series(rows, 'rpm', profile);
  const start = rpm[0]?.[0];
  const end = rpm[rpm.length - 1]?.[0];
  if (start === undefined || end === undefined || end <= start) return null;
  const speed = series(rows, 'speed', profile);
  const voltage = series(rows, 'module_voltage', profile);

  const rpmAt = reader(rpm, FAST_GAP_S);
  const speedAt = reader(speed, FAST_GAP_S);
  const coolantAt = reader(series(rows, 'coolant_temp', profile), SLOW_GAP_S);
  const voltageAt = reader(voltage, SLOW_GAP_S);
  const moments: Moment[] = [];
  const last = Math.ceil((end - start) / MOMENT_S);
  for (let i = 0; i <= last; i += 1) {
    const t = Math.min(start + i * MOMENT_S, end);
    moments.push({ speed: speedAt(t), rpm: rpmAt(t), coolant: coolantAt(t), voltage: voltageAt(t) });
  }
  return { durationS: end - start, segments: segmentsOf(rpm, speed, start), voltage: voltageRuns(voltage, start), moments };
};

const NOTHING: Moment = { speed: null, rpm: null, coolant: null, voltage: null };

/** The moment at or just before `atS`, held at both ends of the trip. */
export const momentAt = (timeline: TripTimeline, atS: number): Moment => {
  const index = Math.floor(atS / MOMENT_S);
  return timeline.moments[Math.min(Math.max(index, 0), timeline.moments.length - 1)] ?? NOTHING;
};

/** How long the trip spent in each state. */
export const secondsByState = (timeline: TripTimeline): Record<DriveState, number> => {
  const seconds: Record<DriveState, number> = { engine: 0, electric: 0, stopped: 0, gap: 0 };
  for (const { fromS, toS, state } of timeline.segments) seconds[state] += toS - fromS;
  return seconds;
};

/** The most wall time one replay step counts: frames stop while the app is in the background. */
const MAX_STEP_MS = 100;

/** Where a replay at `rate`× stands `wallMs` later: gaps are jumped, and it stops at the end. */
export const advance = (timeline: TripTimeline, atS: number, wallMs: number, rate: number): number => {
  const next = atS + (Math.min(wallMs, MAX_STEP_MS) / 1000) * rate;
  const gap = timeline.segments.find((s): boolean => s.state === 'gap' && next > s.fromS && next < s.toS);
  return Math.min(gap?.toS ?? next, timeline.durationS);
};

/** Round minutes for the time axis, from 0, at most {@link MAX_TICKS} of them. */
export const minuteTicks = (durationS: number): number[] => {
  const minutes = durationS / 60;
  const step =
    TICK_STEPS_MIN.find((s): boolean => Math.floor(minutes / s) < MAX_TICKS) ?? Math.ceil(minutes / (MAX_TICKS - 1));
  return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i): number => i * step);
};
