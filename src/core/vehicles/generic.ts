/**
 * Vehicle profile: everything that is true for one car model rather than for any OBD-II car.
 *
 * The core reads the profile and never hard-codes vehicle facts. {@link GENERIC} is the behaviour with no profile:
 * auto-detect the protocol, use whichever ECUs answer, standard PIDs only.
 */

import type { Localized } from '../i18n/language';

/** An ECU the profile expects, in order of preference for physical addressing. */
export interface EcuProfile {
  /** Source address as the parser reports it, e.g. `'0E'`. */
  address: string;
  role: Localized;
  /** ELM command that addresses only this ECU, e.g. `'ATSHDA0EF1'`. */
  header: string;
}

/** One gear's measured engine speed per road speed (final drive and tyre included). */
export interface GearProfile {
  gear: number;
  rpmPerKmh: number;
}

/** One whole-byte value inside a Mode 22 reply: `value = byte + add`. */
export interface Mode22Field {
  name: string;
  unit: string;
  /** Byte index counted after `62 <DID hi> <DID lo>`. */
  offset: number;
  add: number;
}

/** One manufacturer Mode 22 read and the values decoded from its reply. */
export interface Mode22Read {
  ecu: string;
  /** ELM header command sent before the read. */
  header: string;
  /** The request, e.g. `'222012'`. */
  command: string;
  fields: readonly Mode22Field[];
}

/** A range observed on the car, with where it was observed. */
export interface ValueRange {
  min: number;
  max: number;
  source: string;
}

/** One plain-words fact about a value on this car, for the sensor glossary. */
export interface ValueNote {
  text: Localized;
  /** `measured` = seen on this car; `hypothesis` = a likely explanation nobody has confirmed yet. */
  basis: 'measured' | 'hypothesis';
  source: string;
}

/** A baseline value measured on this car and where it was measured. */
export interface Baseline {
  value: number;
  source: string;
}

/** Values measured on this car that the health checks compare a trip against; `null` = no baseline. */
export interface HealthBaselines {
  /** Engine-running seconds from a cold start at `startC` to `targetC` (a `WARMUP_TARGETS_C` value). */
  warmup: { targetC: number; engineS: number; startC: number; source: string } | null;
  /** The 12V reading holds at or above this while the converter charges in READY, V. */
  chargingV: Baseline | null;
  /** Highest Mode 06 last-cycle misfire count seen on any cylinder. */
  misfireLastCycleMax: Baseline | null;
  /** Distance since codes cleared per ECU address when it was recorded, km. */
  distanceSinceClear: { km: Readonly<Record<string, number>>; source: string } | null;
}

/** What the core needs to know about one car model. */
export interface VehicleProfile {
  id: string;
  name: string;
  /** ELM `ATSP` protocol digit; `'0'` = auto-detect. */
  protocol: string;
  /** ELM command for the functional (broadcast) header, or `null` to keep the dongle's default after `ATZ`. */
  broadcastHeader: string | null;
  /** Expected ECUs in order of preference; empty = whichever ECUs answer. */
  ecus: readonly EcuProfile[];
  /** Measured gear table, lowest gear first; empty = no gear inference. */
  gears: readonly GearProfile[];
  mode22: readonly Mode22Read[];
  /** Ranges seen on this car, keyed by PID name (`PIDS` names). */
  ranges: Readonly<Record<string, ValueRange>>;
  /** Highest physically plausible value, keyed by PID name; values above it are dropped from summaries and display. */
  plausibleMax: Readonly<Record<string, number>>;
  /** Glossary facts about this car, keyed by value name (`GLOSSARY_EN` keys). */
  notes: Readonly<Record<string, readonly ValueNote[]>>;
  /** Baselines for the health checks. */
  health: HealthBaselines;
}

/** Any OBD-II car: protocol auto-detect, whichever ECUs answer, standard PIDs and faults only. */
export const GENERIC: VehicleProfile = {
  id: 'generic',
  name: 'Generic OBD-II',
  protocol: '0',
  broadcastHeader: null,
  ecus: [],
  gears: [],
  mode22: [],
  ranges: {},
  plausibleMax: {},
  notes: {},
  health: { warmup: null, chargingV: null, misfireLastCycleMax: null, distanceSinceClear: null },
};
