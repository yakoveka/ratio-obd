/**
 * Synthetic, anonymized sample trips and scan report for Demo mode (APP-35).
 *
 * Pure TypeScript: adapts to the active {@link VehicleProfile} without hardcoding car-model facts or touching BLE.
 * Every identifier (trip IDs, VIN, calibration IDs) is clearly synthetic.
 */

import type { Diagnostics, EcuDiagnostics, Monitor } from '../obd/diagnostics';
import type { Reading } from '../obd/pids';
import type { ScanResult } from '../obd/scan';
import type { Row } from '../obd/scheduler';
import type { VehicleInfo } from '../obd/vehicleInfo';
import type { GearProfile, VehicleProfile } from '../vehicles/generic';

/** Deterministic ID prefix for all bundled demo trips. */
export const DEMO_TRIP_ID_PREFIX = 'demo-trip-';

/** One synthetic trip ready to insert into SQLite. */
export interface DemoTripData {
  id: string;
  startedAt: string;
  endedAt: string;
  supported: ReadonlyMap<string, ReadonlySet<number>>;
  diagnostics: Diagnostics;
  rows: Row[];
  rawLines: string[];
}

/** Fallback 6-speed gear ratios when the active profile has no measured gear table (e.g. GENERIC). */
const DEFAULT_GEARS: readonly GearProfile[] = [
  { gear: 1, rpmPerKmh: 115 },
  { gear: 2, rpmPerKmh: 78 },
  { gear: 3, rpmPerKmh: 56 },
  { gear: 4, rpmPerKmh: 42 },
  { gear: 5, rpmPerKmh: 32 },
  { gear: 6, rpmPerKmh: 24 },
];

const SUPPORTED_PIDS: readonly number[] = [0x01, 0x05, 0x06, 0x07, 0x0c, 0x0d, 0x1f, 0x31, 0x42, 0x5b];

const READINESS_COMPLETE: Record<string, Monitor> = {
  misfire: { available: true, complete: true },
  fuel_system: { available: true, complete: true },
  components: { available: true, complete: true },
  catalyst: { available: true, complete: true },
  o2_sensor: { available: true, complete: true },
  o2_heater: { available: true, complete: true },
  egr: { available: true, complete: true },
};

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

const hex4 = (n: number): string => n.toString(16).toUpperCase().padStart(4, '0');

/** Builds raw Mode 06 MIDs A2–A5 (cylinders 1–4) matching {@link misfireCounts}. */
const buildMode06Misfires = (lastCycle: readonly [number, number, number, number]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (let cyl = 1; cyl <= 4; cyl += 1) {
    const mid = 0xa1 + cyl;
    const count = lastCycle[cyl - 1] ?? 0;
    const midHex = hex2(mid);
    // Response SID 46 + two 9-byte records: TID 0B (10-cycle average) and TID 0C (last cycle).
    const avgRec = `${midHex}0B00${hex4(0)}0000FFFF`;
    const lastRec = `${midHex}0C00${hex4(count)}0000FFFF`;
    out[midHex] = `46${avgRec}${lastRec}`;
  }
  return out;
};

const primaryEcu = (profile: VehicleProfile): string => profile.ecus[0]?.address ?? '7E8';

const secondaryEcu = (profile: VehicleProfile): string | null => profile.ecus[1]?.address ?? null;

const activeGears = (profile: VehicleProfile): readonly GearProfile[] =>
  profile.gears.length > 0 ? profile.gears : DEFAULT_GEARS;

const buildSupported = (ecu: string, extraEcu: string | null): Map<string, Set<number>> => {
  const map = new Map<string, Set<number>>();
  map.set(ecu, new Set<number>(SUPPORTED_PIDS));
  if (extraEcu !== null) map.set(extraEcu, new Set<number>([0x01, 0x05, 0x0d, 0x31, 0x42, 0x5b]));
  return map;
};

const buildDiagnostics = (
  ecu: string,
  extraEcu: string | null,
  misfires: readonly [number, number, number, number],
): Diagnostics => {
  const primary: EcuDiagnostics = {
    mil: false,
    dtc_count: 0,
    ignition: 'spark',
    readiness: { ...READINESS_COMPLETE },
    stored: [],
    pending: [],
    permanent: [],
    freeze_frame: { dtc: null, values: {} },
    mode06: buildMode06Misfires(misfires),
  };
  const diag: Diagnostics = { [ecu]: primary };
  if (extraEcu !== null) {
    diag[extraEcu] = {
      mil: false,
      dtc_count: 0,
      ignition: 'spark',
      readiness: {
        misfire: { available: false, complete: true },
        fuel_system: { available: false, complete: true },
        components: { available: true, complete: true },
      },
      stored: [],
      pending: [],
      permanent: [],
      freeze_frame: { dtc: null, values: {} },
    };
  }
  return diag;
};

/** One phase of a synthetic drive. */
interface DrivePhase {
  /** Duration of this phase, s. */
  seconds: number;
  /** Target road speed range, km/h. */
  speedFrom: number;
  speedTo: number;
  /** `'ev'` = engine off while moving, `'idle'` = stopped with engine on, `'stopped'` = 0/0, or 0-based gear index. */
  mode: 'ev' | 'idle' | 'stopped' | number;
}

interface TripSpec {
  id: string;
  /** Offset before `now()`, hours. */
  hoursAgo: number;
  coolantStart: number;
  coolantTarget: number;
  /** Engine-running seconds to warm from `coolantStart` to `coolantTarget`. */
  warmupEngineS: number;
  ltftBase: number;
  ltftSpan: number;
  voltageBase: number;
  distanceSinceClearKm: number;
  initialRunTimeS: number;
  misfires: readonly [number, number, number, number];
  phases: readonly DrivePhase[];
}

const TRIP_SPECS: readonly TripSpec[] = [
  {
    id: `${DEMO_TRIP_ID_PREFIX}1`,
    hoursAgo: 120,
    coolantStart: 76,
    coolantTarget: 82,
    warmupEngineS: 120,
    ltftBase: -0.8,
    ltftSpan: 0.8,
    voltageBase: 14.3,
    distanceSinceClearKm: 12180,
    initialRunTimeS: 180,
    misfires: [0, 0, 0, 0],
    phases: [
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'idle' },
      { seconds: 45, speedFrom: 14, speedTo: 32, mode: 1 },
      { seconds: 50, speedFrom: 34, speedTo: 48, mode: 2 },
      { seconds: 45, speedFrom: 42, speedTo: 26, mode: 'ev' },
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'stopped' },
      { seconds: 55, speedFrom: 28, speedTo: 54, mode: 3 },
      { seconds: 65, speedFrom: 54, speedTo: 66, mode: 4 },
      { seconds: 40, speedFrom: 46, speedTo: 18, mode: 'ev' },
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'stopped' },
    ],
  },
  {
    id: `${DEMO_TRIP_ID_PREFIX}2`,
    hoursAgo: 48,
    coolantStart: 16,
    coolantTarget: 84,
    warmupEngineS: 380,
    ltftBase: -1.6,
    ltftSpan: 0.8,
    voltageBase: 14.32,
    distanceSinceClearKm: 12265,
    initialRunTimeS: 0,
    misfires: [0, 1, 0, 0],
    phases: [
      { seconds: 30, speedFrom: 0, speedTo: 0, mode: 'idle' },
      { seconds: 60, speedFrom: 16, speedTo: 34, mode: 1 },
      { seconds: 70, speedFrom: 34, speedTo: 50, mode: 2 },
      { seconds: 45, speedFrom: 44, speedTo: 28, mode: 'ev' },
      { seconds: 25, speedFrom: 0, speedTo: 0, mode: 'stopped' },
      { seconds: 80, speedFrom: 32, speedTo: 58, mode: 3 },
      { seconds: 90, speedFrom: 56, speedTo: 72, mode: 4 },
      { seconds: 70, speedFrom: 68, speedTo: 82, mode: 5 },
      { seconds: 50, speedFrom: 52, speedTo: 20, mode: 'ev' },
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'stopped' },
    ],
  },
  {
    id: `${DEMO_TRIP_ID_PREFIX}3`,
    hoursAgo: 3,
    coolantStart: 18,
    coolantTarget: 84,
    warmupEngineS: 395,
    ltftBase: -0.4,
    ltftSpan: 1.2,
    voltageBase: 14.35,
    distanceSinceClearKm: 12340,
    initialRunTimeS: 0,
    misfires: [0, 0, 0, 0],
    phases: [
      { seconds: 25, speedFrom: 0, speedTo: 0, mode: 'idle' },
      { seconds: 55, speedFrom: 15, speedTo: 30, mode: 1 },
      { seconds: 70, speedFrom: 30, speedTo: 48, mode: 2 },
      { seconds: 45, speedFrom: 42, speedTo: 24, mode: 'ev' },
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'stopped' },
      { seconds: 75, speedFrom: 32, speedTo: 56, mode: 3 },
      { seconds: 85, speedFrom: 56, speedTo: 74, mode: 4 },
      { seconds: 80, speedFrom: 72, speedTo: 86, mode: 5 },
      { seconds: 85, speedFrom: 82, speedTo: 94, mode: 6 },
      { seconds: 60, speedFrom: 62, speedTo: 30, mode: 'ev' },
      { seconds: 40, speedFrom: 28, speedTo: 42, mode: 2 },
      { seconds: 20, speedFrom: 0, speedTo: 0, mode: 'stopped' },
    ],
  },
];

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

const synthesizeTrip = (spec: TripSpec, profile: VehicleProfile, nowMs: number): DemoTripData => {
  const ecu = primaryEcu(profile);
  const extraEcu = secondaryEcu(profile);
  const gears = activeGears(profile);
  const durationS = spec.phases.reduce((sum, p): number => sum + p.seconds, 0);
  const startMs = nowMs - spec.hoursAgo * 3600_000;
  const baseT = Math.floor(startMs / 1000);
  const rows: Row[] = [];

  rows.push({
    t: baseT,
    ecu,
    pid: 0x31,
    name: 'distance_since_clear',
    value: spec.distanceSinceClearKm,
    unit: 'km',
  });

  let elapsedS = 0;
  let engineS = 0;

  for (const phase of spec.phases) {
    for (let s = 0; s < phase.seconds; s += 1) {
      const t = baseT + elapsedS;
      const frac = phase.seconds <= 1 ? 1 : s / (phase.seconds - 1);
      const speed = Math.max(0, Math.round(phase.speedFrom + (phase.speedTo - phase.speedFrom) * frac));

      let rpm = 0;
      if (phase.mode === 'idle') {
        rpm = 1150 + (elapsedS % 3) * 15;
      } else if (typeof phase.mode === 'number') {
        const gear = gears[Math.min(phase.mode, gears.length - 1)]!;
        const jitter = ((elapsedS % 5) - 2) * 8;
        rpm = Math.max(950, Math.round(speed * gear.rpmPerKmh + jitter));
      }

      if (rpm > 0) engineS += 1;

      rows.push({ t, ecu, pid: 0x0c, name: 'rpm', value: rpm, unit: 'rpm' });
      rows.push({ t, ecu, pid: 0x0d, name: 'speed', value: speed, unit: 'km/h' });

      if (elapsedS % 5 === 0) {
        const warmFrac = Math.min(1, engineS / Math.max(1, spec.warmupEngineS));
        const coolant = Math.round(spec.coolantStart + (spec.coolantTarget - spec.coolantStart) * warmFrac);
        rows.push({ t, ecu, pid: 0x05, name: 'coolant_temp', value: coolant, unit: '°C' });

        const ripple = Math.sin(elapsedS / 35) * 0.06;
        rows.push({
          t,
          ecu,
          pid: 0x42,
          name: 'module_voltage',
          value: round2(spec.voltageBase + ripple),
          unit: 'V',
        });
      }

      if (elapsedS % 10 === 0) {
        const wave = Math.sin(elapsedS / 45);
        const ltft = round2(spec.ltftBase + wave * spec.ltftSpan);
        const stft = rpm > 0 ? round2(Math.cos(elapsedS / 20) * 2.3) : 0;
        rows.push({ t, ecu, pid: 0x07, name: 'ltft_b1', value: ltft, unit: '%' });
        rows.push({ t, ecu, pid: 0x06, name: 'stft_b1', value: stft, unit: '%' });
        rows.push({
          t,
          ecu,
          pid: 0x1f,
          name: 'run_time',
          value: spec.initialRunTimeS + elapsedS,
          unit: 's',
        });
        const hv = round1(54 + Math.sin(elapsedS / 60) * 8);
        rows.push({ t, ecu, pid: 0x5b, name: 'hv_battery_charge', value: hv, unit: '%' });
      }

      elapsedS += 1;
    }
  }

  return {
    id: spec.id,
    startedAt: new Date(startMs).toISOString(),
    endedAt: new Date(startMs + durationS * 1000).toISOString(),
    supported: buildSupported(ecu, extraEcu),
    diagnostics: buildDiagnostics(ecu, extraEcu, spec.misfires),
    rows,
    rawLines: [`${baseT}.000 # Synthetic demo trip generated by Ratio OBD (no vehicle connected)`],
  };
};

/**
 * Generates three synthetic trips (oldest to newest) covering warm city, cold-start commute, and mixed driving
 * so Trips replay, Gear Fan, Health checks, and Trends all have realistic data without BLE.
 */
export const buildDemoTrips = (
  profile: VehicleProfile,
  now: () => Date = (): Date => new Date(),
): DemoTripData[] => {
  const nowMs = now().getTime();
  return TRIP_SPECS.map((spec): DemoTripData => synthesizeTrip(spec, profile, nowMs));
};

/**
 * Generates a synthetic read-only {@link ScanResult} without touching BLE, clearly marked with synthetic Mode 09 IDs.
 */
export const buildDemoScan = (
  profile: VehicleProfile,
  now: () => Date = (): Date => new Date(),
): ScanResult => {
  const ecu = primaryEcu(profile);
  const extraEcu = secondaryEcu(profile);
  const ecus = extraEcu === null ? [ecu] : [ecu, extraEcu];
  const supportedCount: Record<string, number> = { [ecu]: SUPPORTED_PIDS.length };
  if (extraEcu !== null) supportedCount[extraEcu] = 6;

  const info: VehicleInfo = {
    [ecu]: {
      vin: 'DEMO-SAMPLE-0001',
      calibrationIds: ['DEMO-CAL-0001'],
      ecuName: 'ECM-SampleControl',
    },
  };

  const values: Reading[] = [
    { ecu, pid: 0x31, name: 'distance_since_clear', value: 12340, unit: 'km' },
    { ecu, pid: 0x05, name: 'coolant_temp', value: 82, unit: '°C' },
    { ecu, pid: 0x06, name: 'stft_b1', value: 0.78, unit: '%' },
    { ecu, pid: 0x07, name: 'ltft_b1', value: -0.78, unit: '%' },
    { ecu, pid: 0x42, name: 'module_voltage', value: 14.32, unit: 'V' },
    { ecu, pid: 0x5b, name: 'hv_battery_charge', value: 58.4, unit: '%' },
  ];

  return {
    readAt: now().toISOString(),
    ecus,
    supportedCount,
    diagnostics: buildDiagnostics(ecu, extraEcu, [0, 0, 0, 0]),
    info,
    values,
  };
};
