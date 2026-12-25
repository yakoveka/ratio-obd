/**
 * The eight health checks for one trip: plain-language verdicts for the Health tab.
 *
 * Every check is `green`, `watch` or `unknown` and carries where its rule comes from, so the screen never raises an
 * alarm the data cannot support.
 */

import type { Messages } from '../i18n/en';
import {
  DEFAULT_UNIT_SYSTEM,
  convertDistance,
  convertTemp,
  distanceUnit,
  formatDistance,
  formatTemp,
  tempUnit,
  type UnitSystem,
} from '../i18n/units';
import { misfireCounts, type Diagnostics, type EcuDiagnostics } from '../obd/diagnostics';
import type { VehicleProfile } from '../vehicles/generic';
import { series, summarize, type SummaryRow, type TripSummary } from './summary';

/** A check's verdict. There is deliberately no red: no threshold here is validated enough to raise an alarm. */
export type HealthStatus = 'green' | 'watch' | 'unknown';

/** Where a check's rule comes from: seen on this car, an OBD-II standard / general rule, or an unconfirmed idea. */
export type HealthBasis = 'measured' | 'standard' | 'hypothesis';

/** The id of one check, stable across releases for the screen and the tests. */
export type HealthCheckId =
  | 'faults'
  | 'readiness'
  | 'ltft'
  | 'warmup'
  | 'coolant'
  | 'voltage'
  | 'misfire'
  | 'distance';

/** One row of the Health tab. */
export interface HealthCheck {
  id: HealthCheckId;
  label: string;
  status: HealthStatus;
  basis: HealthBasis;
  line: string;
  source: string;
}

/** What one trip offers the checks: its readings in row order and its stored diagnostics. */
export interface HealthInput {
  rows: readonly SummaryRow[];
  diagnostics: Diagnostics | null;
}

/** Long-term fuel trim this car stays within, %: the general OBD-II rule of thumb. */
export const LTFT_USUAL_PCT = 10;

/** Below this long-term fuel trim an unconfirmed idea links the reading to fuel in the oil, %. */
export const LTFT_OIL_HYPOTHESIS_PCT = -8;

/** A start above this coolant temperature cannot measure warm-up, °C. */
export const COLD_START_MAX_C = 25;

/** Warm-up may take this many times the baseline before it is worth a look. */
const WARMUP_MARGIN = 1.5;

const DTC_KINDS = ['stored', 'pending', 'permanent'] as const;

/** RPM was read and never rose above 0: engine values hold placeholders, not readings. Unknown when RPM wasn't read. */
const engineNeverRan = (rows: readonly SummaryRow[], profile: VehicleProfile): boolean => {
  const rpm = series(rows, 'rpm', profile);
  return rpm.length > 0 && rpm.every(([, value]): boolean => value === 0);
};

/** MIL and codes from every ECU that answered. */
const faultsCheck = (diagnostics: Diagnostics | null, m: Messages): HealthCheck => {
  const t = m.health.faults;
  const { label, source } = t;
  const ecus: [string, EcuDiagnostics][] = diagnostics === null ? [] : Object.entries(diagnostics);
  if (ecus.length === 0) {
    return { id: 'faults', label, status: 'unknown', basis: 'standard', line: t.notRead, source };
  }
  const codes: string[] = [];
  // A Mode 03 reply lost to a bus error leaves an empty list; PID 01's count still says the codes are there.
  const missing: string[] = [];
  let mil = false;
  for (const [ecu, entry] of ecus) {
    if (entry.mil === true) mil = true;
    for (const kind of DTC_KINDS) {
      for (const code of entry[kind]) codes.push(`${ecu} ${code} (${t.kinds[kind]})`);
    }
    if (entry.dtc_count !== undefined && entry.dtc_count > entry.stored.length) {
      missing.push(t.missing(ecu, entry.dtc_count, entry.stored.length));
    }
  }
  if (mil || codes.length > 0 || missing.length > 0) {
    const light = mil ? t.lightOn : '';
    const listed = codes.length > 0 ? t.codes(codes) : t.noCodes;
    const short = missing.length > 0 ? t.scanAgain(missing) : '';
    return { id: 'faults', label, status: 'watch', basis: 'standard', line: `${light}${listed}${short}`, source };
  }
  return {
    id: 'faults',
    label,
    status: 'green',
    basis: 'standard',
    line: t.ok(ecus.map(([ecu]: [string, EcuDiagnostics]): string => ecu)),
    source,
  };
};

/** Monitors the ECUs still have to finish this driving cycle. */
const readinessCheck = (diagnostics: Diagnostics | null, m: Messages): HealthCheck => {
  const t = m.health.readiness;
  const { label, source } = t;
  const ecus: [string, EcuDiagnostics][] =
    diagnostics === null
      ? []
      : Object.entries(diagnostics).filter(
          ([, entry]: [string, EcuDiagnostics]): boolean => entry.readiness !== undefined,
        );
  if (ecus.length === 0) {
    return {
      id: 'readiness',
      label,
      status: 'unknown',
      basis: 'standard',
      line: t.notRead,
      source,
    };
  }
  const available: string[] = [];
  const incomplete: string[] = [];
  for (const [ecu, entry] of ecus) {
    let count = 0;
    for (const [monitor, state] of Object.entries(entry.readiness ?? {})) {
      if (state.available) count += 1;
      if (state.available && !state.complete) incomplete.push(`${ecu} ${t.monitor(monitor)}`);
    }
    available.push(`${ecu} ${String(count)}`);
  }
  if (incomplete.length === 0) {
    return {
      id: 'readiness',
      label,
      status: 'green',
      basis: 'standard',
      line: t.complete(available),
      source,
    };
  }
  return {
    id: 'readiness',
    label,
    status: 'watch',
    basis: 'standard',
    line: t.incomplete(incomplete),
    source,
  };
};

/** Long-term fuel trim over the trip against the usual ±10 %. */
const ltftCheck = (summary: TripSummary | null, engineOff: boolean, m: Messages): HealthCheck => {
  const t = m.health.ltft;
  const { label, source } = t;
  if (engineOff) {
    return { id: 'ltft', label, status: 'unknown', basis: 'standard', line: m.health.engineNeverRan, source };
  }
  if (summary === null || summary.ltftMin === null || summary.ltftMax === null) {
    return {
      id: 'ltft',
      label,
      status: 'unknown',
      basis: 'standard',
      line: t.notRead,
      source,
    };
  }
  const min = summary.ltftMin;
  const max = summary.ltftMax;
  const status: HealthStatus = min < -LTFT_USUAL_PCT || max > LTFT_USUAL_PCT ? 'watch' : 'green';
  let line = t.range(m.num.fixed(min, 1), m.num.fixed(max, 1));
  if (min < LTFT_OIL_HYPOTHESIS_PCT) line += t.oil;
  return { id: 'ltft', label, status, basis: 'standard', line, source };
};

/** Engine-running minutes from a cold start to the baseline's coolant target. */
const warmupCheck = (
  summary: TripSummary | null,
  profile: VehicleProfile,
  engineOff: boolean,
  m: Messages,
  units: UnitSystem,
): HealthCheck => {
  const t = m.health.warmup;
  const { label } = t;
  const baseline = profile.health.warmup;
  if (baseline === null) {
    return { id: 'warmup', label, status: 'unknown', basis: 'measured', line: t.noBaseline, source: '' };
  }
  if (engineOff) {
    return {
      id: 'warmup',
      label,
      status: 'unknown',
      basis: 'measured',
      line: m.health.engineNeverRan,
      source: baseline.source,
    };
  }
  if (summary === null || summary.coolantStart === null) {
    return { id: 'warmup', label, status: 'unknown', basis: 'measured', line: t.notRead, source: baseline.source };
  }
  if (summary.coolantStart > COLD_START_MAX_C) {
    return {
      id: 'warmup',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.startedWarm(formatTemp(summary.coolantStart, units, m), formatTemp(COLD_START_MAX_C, units, m)),
      source: baseline.source,
    };
  }
  const target = formatTemp(baseline.targetC, units, m);
  const limit = baseline.engineS * WARMUP_MARGIN;
  const point = summary.warmup.find((p): boolean => p.targetC === baseline.targetC);
  if (point !== undefined) {
    const status: HealthStatus = point.engineS <= limit ? 'green' : 'watch';
    return {
      id: 'warmup',
      label,
      status,
      basis: 'measured',
      line: t.reached(
        target,
        m.num.fixed(point.engineS / 60, 1),
        m.num.fixed(baseline.engineS / 60, 1),
        formatTemp(baseline.startC, units, m),
      ),
      source: baseline.source,
    };
  }
  const engine = (summary.engineOnFraction ?? 0) * summary.durationS;
  if (engine >= limit) {
    return {
      id: 'warmup',
      label,
      status: 'watch',
      basis: 'measured',
      line: t.never(target, m.num.fixed(engine / 60, 1)),
      source: baseline.source,
    };
  }
  return {
    id: 'warmup',
    label,
    status: 'unknown',
    basis: 'measured',
    line: t.tooShort(target),
    source: baseline.source,
  };
};

/** Peak coolant temperature against the range this car has shown. */
const coolantCheck = (
  rows: readonly SummaryRow[],
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem,
): HealthCheck => {
  const t = m.health.coolant;
  const { label } = t;
  const range = profile.ranges['coolant_temp'];
  if (range === undefined) {
    return {
      id: 'coolant',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.noRange,
      source: '',
    };
  }
  let peak: number | null = null;
  for (const [, value] of series(rows, 'coolant_temp', profile)) peak = peak === null || value > peak ? value : peak;
  if (peak === null) {
    return { id: 'coolant', label, status: 'unknown', basis: 'measured', line: t.notRead, source: range.source };
  }
  const peakText = formatTemp(peak, units, m);
  if (peak < range.min) {
    return {
      id: 'coolant',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.neverWarm(peakText),
      source: range.source,
    };
  }
  if (peak > range.max) {
    return {
      id: 'coolant',
      label,
      status: 'watch',
      basis: 'measured',
      line: t.above(peakText, formatTemp(range.max, units, m)),
      source: range.source,
    };
  }
  return {
    id: 'coolant',
    label,
    status: 'green',
    basis: 'measured',
    line: t.ok(
      peakText,
      m.num.fixed(Math.round(convertTemp(range.min, units)), 0),
      m.num.fixed(Math.round(convertTemp(range.max, units)), 0),
      m.unit(tempUnit(units)),
    ),
    source: range.source,
  };
};

/** The 12V reading once the converter charges in READY. */
const voltageCheck = (rows: readonly SummaryRow[], profile: VehicleProfile, m: Messages): HealthCheck => {
  const t = m.health.voltage;
  const { label } = t;
  const baseline = profile.health.chargingV;
  if (baseline === null) {
    return { id: 'voltage', label, status: 'unknown', basis: 'measured', line: t.noBaseline, source: '' };
  }
  const values = series(rows, 'module_voltage', profile).map((pair): number => pair[1]);
  if (values.length === 0) {
    return { id: 'voltage', label, status: 'unknown', basis: 'measured', line: t.notRead, source: baseline.source };
  }
  // Everything before the first charging value is ignition-on, not READY, and says nothing about the converter.
  const start = values.findIndex((value: number): boolean => value >= baseline.value);
  // Run time counts from READY, so a run time that never left 0 means the car was only switched on.
  const runTime = series(rows, 'run_time', profile);
  if (start < 0 && runTime.length > 0 && runTime.every(([, s]): boolean => s === 0)) {
    return {
      id: 'voltage',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.neverReady,
      source: baseline.source,
    };
  }
  if (start < 0) {
    return {
      id: 'voltage',
      label,
      status: 'watch',
      basis: 'measured',
      line: t.neverCharged(m.num.grouped(baseline.value)),
      source: baseline.source,
    };
  }
  let low = Infinity;
  let high = -Infinity;
  for (let i = start; i < values.length; i += 1) {
    const value = values[i];
    if (value === undefined) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (low >= baseline.value) {
    return {
      id: 'voltage',
      label,
      status: 'green',
      basis: 'measured',
      line: t.ok(m.num.fixed(low, 1), m.num.fixed(high, 1)),
      source: baseline.source,
    };
  }
  const floor = profile.ranges['module_voltage']?.min ?? null;
  if (floor !== null && low < floor) {
    return {
      id: 'voltage',
      label,
      status: 'watch',
      basis: 'measured',
      line: t.belowSeen(m.num.fixed(low, 1), m.num.grouped(floor)),
      source: baseline.source,
    };
  }
  return {
    id: 'voltage',
    label,
    status: 'watch',
    basis: 'hypothesis',
    line: t.steppedDown(m.num.fixed(low, 1)),
    source: baseline.source,
  };
};

/** Mode 06 last-cycle misfire counts, cylinder by cylinder, of the first ECU that reports them; `null` when none does. */
export const lastCycleMisfires = (diagnostics: Diagnostics | null): number[] | null => {
  for (const entry of Object.values(diagnostics ?? {})) {
    if (entry.mode06 === undefined) continue;
    const read = misfireCounts(entry.mode06)
      .map((count): number | null => count.lastCycle)
      .filter((value): value is number => value !== null);
    if (read.length > 0) return read;
  }
  return null;
};

/** The misfire counts against the highest seen on this car. */
const misfireCheck = (diagnostics: Diagnostics | null, profile: VehicleProfile, m: Messages): HealthCheck => {
  const t = m.health.misfire;
  const { label } = t;
  const baseline = profile.health.misfireLastCycleMax;
  if (baseline === null) {
    return {
      id: 'misfire',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.noBaseline,
      source: '',
    };
  }
  const counts = lastCycleMisfires(diagnostics);
  if (counts === null) {
    return {
      id: 'misfire',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.notRead,
      source: baseline.source,
    };
  }
  let worst = 0;
  for (const count of counts) worst = Math.max(worst, count);
  const status: HealthStatus = worst > baseline.value ? 'watch' : 'green';
  const listed = counts.join(' / ');
  const line = worst > baseline.value ? t.above(listed, baseline.value) : t.ok(listed, baseline.value);
  return { id: 'misfire', label, status, basis: 'measured', line, source: baseline.source };
};

/** Distance since codes cleared per ECU against the counts recorded on this car. */
const distanceCheck = (
  rows: readonly SummaryRow[],
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem,
): HealthCheck => {
  const t = m.health.distance;
  const { label } = t;
  const baseline = profile.health.distanceSinceClear;
  const perEcu = new Map<string, number>();
  for (const row of rows) {
    if (row.name !== 'distance_since_clear') continue;
    const ecu = row.ecu ?? '?';
    const seen = perEcu.get(ecu);
    if (seen === undefined || row.value > seen) perEcu.set(ecu, row.value);
  }
  const values = [...perEcu]
    .map(([ecu, km]: [string, number]): string => t.value(ecu, formatDistance(km, units, m, 0)))
    .join(', ');
  if (perEcu.size === 0) {
    return {
      id: 'distance',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.notRead,
      source: baseline === null ? '' : baseline.source,
    };
  }
  if (baseline === null) {
    return {
      id: 'distance',
      label,
      status: 'unknown',
      basis: 'measured',
      line: t.noBaseline(values),
      source: '',
    };
  }
  const unitLabel = m.unit(distanceUnit(units));
  const below: string[] = [];
  for (const [ecu, km] of perEcu) {
    const recorded = baseline.km[ecu];
    if (recorded !== undefined && km < recorded) {
      below.push(`${ecu} ${m.num.fixed(Math.round(convertDistance(recorded, units)), 0)}`);
    }
  }
  if (below.length > 0) {
    return {
      id: 'distance',
      label,
      status: 'watch',
      basis: 'measured',
      line: t.lower(values, below.join(', '), unitLabel),
      source: baseline.source,
    };
  }
  const recorded = Object.entries(baseline.km)
    .map(([ecu, km]): string => `${ecu} ${m.num.fixed(Math.round(convertDistance(km, units)), 0)}`)
    .join(', ');
  // Polling reads each PID from one ECU, so an ECU whose PIDs another one also has never shows here.
  const unpolled = Object.keys(baseline.km).filter((ecu: string): boolean => !perEcu.has(ecu));
  const absent = unpolled.length === 0 ? '' : t.notPolled(unpolled);
  return {
    id: 'distance',
    label,
    status: 'green',
    basis: 'measured',
    line: `${t.ok(values, recorded, unitLabel)}${absent}`,
    source: baseline.source,
  };
};

/** The eight checks for one trip, always in this order: faults, readiness, ltft, warmup, coolant, voltage, misfire, distance. */
export const healthChecks = (
  input: HealthInput,
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem = DEFAULT_UNIT_SYSTEM,
): HealthCheck[] => {
  const summary = summarize(input.rows, profile);
  const engineOff = engineNeverRan(input.rows, profile);
  return [
    faultsCheck(input.diagnostics, m),
    readinessCheck(input.diagnostics, m),
    ltftCheck(summary, engineOff, m),
    warmupCheck(summary, profile, engineOff, m, units),
    coolantCheck(input.rows, profile, m, units),
    voltageCheck(input.rows, profile, m),
    misfireCheck(input.diagnostics, profile, m),
    distanceCheck(input.rows, profile, m, units),
  ];
};
