/**
 * Standard Mode 01 PID table (SAE J1979 formulas), supported-PID bitmasks and row building.
 *
 * Port of `pids.py` and the row-building part of `poll` from `tools/obd-logger/src/obd_logger/session.py`.
 */

import { splitMode01 } from '../elm/parser';
import type { VehicleProfile } from '../vehicles/generic';

/** A standard Mode 01 PID: SAE J1979 formula, SI unit, data length and polling tier. */
export interface Pid {
  code: number;
  name: string;
  unit: string;
  nbytes: number;
  decode: (d: Uint8Array) => number;
  /** Poll every Nth cycle; 1 = every cycle. */
  period: number;
}

const b = (d: Uint8Array, i: number): number => d[i] ?? 0;

const u16 = (d: Uint8Array): number => b(d, 0) * 256 + b(d, 1);

const TABLE: readonly Pid[] = [
  { code: 0x03, name: 'fuel_system1_status', unit: 'bitmask', nbytes: 2, decode: (d: Uint8Array): number => b(d, 0), period: 10 },
  { code: 0x04, name: 'engine_load', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 3 },
  { code: 0x05, name: 'coolant_temp', unit: '°C', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) - 40, period: 3 },
  { code: 0x06, name: 'stft_b1', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 1.28 - 100, period: 10 },
  { code: 0x07, name: 'ltft_b1', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 1.28 - 100, period: 10 },
  { code: 0x0b, name: 'map', unit: 'kPa', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0), period: 10 },
  { code: 0x0c, name: 'rpm', unit: 'rpm', nbytes: 2, decode: (d: Uint8Array): number => u16(d) / 4, period: 1 },
  { code: 0x0d, name: 'speed', unit: 'km/h', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0), period: 1 },
  { code: 0x0e, name: 'timing_advance', unit: '°', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2 - 64, period: 10 },
  { code: 0x0f, name: 'intake_air_temp', unit: '°C', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) - 40, period: 10 },
  { code: 0x10, name: 'maf', unit: 'g/s', nbytes: 2, decode: (d: Uint8Array): number => u16(d) / 100, period: 10 },
  { code: 0x11, name: 'throttle', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 3 },
  { code: 0x1f, name: 'run_time', unit: 's', nbytes: 2, decode: (d: Uint8Array): number => u16(d), period: 10 },
  { code: 0x31, name: 'distance_since_clear', unit: 'km', nbytes: 2, decode: (d: Uint8Array): number => u16(d), period: 10 },
  { code: 0x33, name: 'baro', unit: 'kPa', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0), period: 10 },
  { code: 0x34, name: 'o2s1_lambda', unit: 'λ', nbytes: 4, decode: (d: Uint8Array): number => u16(d) * 2 / 65536, period: 10 },
  { code: 0x3c, name: 'catalyst_temp_b1s1', unit: '°C', nbytes: 2, decode: (d: Uint8Array): number => u16(d) / 10 - 40, period: 10 },
  { code: 0x42, name: 'module_voltage', unit: 'V', nbytes: 2, decode: (d: Uint8Array): number => u16(d) / 1000, period: 10 },
  { code: 0x43, name: 'absolute_load', unit: '%', nbytes: 2, decode: (d: Uint8Array): number => u16(d) * 100 / 255, period: 10 },
  { code: 0x44, name: 'commanded_lambda', unit: 'λ', nbytes: 2, decode: (d: Uint8Array): number => u16(d) * 2 / 65536, period: 10 },
  { code: 0x45, name: 'relative_throttle', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 10 },
  { code: 0x47, name: 'abs_throttle_b', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 10 },
  { code: 0x49, name: 'pedal_d', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 10 },
  { code: 0x4a, name: 'pedal_e', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 10 },
  { code: 0x4c, name: 'commanded_throttle', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) / 2.55, period: 10 },
  { code: 0x5b, name: 'hv_battery_charge', unit: '%', nbytes: 1, decode: (d: Uint8Array): number => b(d, 0) * 100 / 255, period: 3 },
];

/** The standard Mode 01 PIDs the app polls, keyed by PID code. */
export const PIDS: ReadonlyMap<number, Pid> = new Map(TABLE.map((p: Pid): [number, Pid] => [p.code, p]));

/** PID code to data length, for {@link splitMode01}. */
export const PID_SIZES: ReadonlyMap<number, number> = new Map(
  [...PIDS].map(([code, pid]: [number, Pid]): [number, number] => [code, pid.nbytes]),
);

/**
 * Decodes a 4-byte "PIDs supported" bitmask requested at `base` (0x00, 0x20, …); the MSB is `base + 1`.
 *
 * @param base - The PID whose support mask this is.
 * @param data - The 4 mask bytes, MSB first.
 */
export const parseSupported = (base: number, data: Uint8Array): Set<number> => {
  const out = new Set<number>();
  for (let byte = 0; byte < 4; byte += 1) {
    for (let bit = 0; bit < 8; bit += 1) {
      if (((b(data, byte) >> (7 - bit)) & 1) === 1) out.add(base + 1 + byte * 8 + bit);
    }
  }
  return out;
};

/** One decoded value from one ECU; the caller adds the timestamp. */
export interface Reading {
  ecu: string;
  pid: number;
  name: string;
  value: number;
  unit: string;
}

/**
 * Decodes a Mode 01 payload (`41 <pid> <data> …`) into rows, keeping only the requested PIDs that arrived whole.
 *
 * @param ecu - Source address of the ECU that answered.
 * @param payload - The full payload, starting with the response SID `0x41`.
 * @param requested - The PIDs of the request that produced this reply.
 */
export const decodeMode01 = (ecu: string, payload: Uint8Array, requested: readonly number[]): Reading[] => {
  const out: Reading[] = [];
  for (const pair of splitMode01(payload, PID_SIZES)) {
    const pid = PIDS.get(pair.pid);
    if (pid === undefined || !requested.includes(pair.pid) || pair.data.length < pid.nbytes) continue;
    out.push({ ecu, pid: pair.pid, name: pid.name, value: pid.decode(pair.data), unit: pid.unit });
  }
  return out;
};

/**
 * Whether a row is at or under the profile's plausible ceiling for its PID name (no ceiling = plausible).
 *
 * Mirrors the `analysis.py` filter; the GP5 profile carries its absolute-load ceiling.
 */
export const isPlausible = (r: Reading, profile: VehicleProfile): boolean => {
  const max = profile.plausibleMax[r.name];
  return max === undefined || r.value <= max;
};
