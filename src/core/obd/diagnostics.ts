/**
 * Read-only fault data: DTC decoding, PID 01 status, freeze frame and raw Mode 06 per ECU.
 *
 * Port of `diag.py` from `tools/obd-logger/src/obd_logger/diag.py`, plus a misfire-counter decoder for the scan report.
 */

import { ElmError, parseReply } from '../elm/parser';
import { PIDS, parseSupported } from './pids';
import type { Link } from './session';

/** One readiness monitor: supported by the ECU and finished for this driving cycle. */
export interface Monitor {
  available: boolean;
  complete: boolean;
}

/** Mode 01 PID 01, decoded. */
export interface Status {
  mil: boolean;
  dtc_count: number;
  ignition: 'spark' | 'compression';
  readiness: Record<string, Monitor>;
}

/** Freeze frame 0 of one ECU: the fault that stored it and the values recorded with it, keyed by PID name. */
export interface FreezeFrame {
  dtc: string | null;
  values: Record<string, number>;
}

/** One ECU's entry in `diagnostics.json`. */
export interface EcuDiagnostics extends Partial<Status> {
  stored: string[];
  pending: string[];
  permanent: string[];
  freeze_frame?: FreezeFrame;
  /** Raw Mode 06 payload per MID, uppercase hex keyed by the 2-digit MID. */
  mode06?: Record<string, string>;
}

/** `diagnostics.json`: per ECU source address (`'?'` for a headerless reply). */
export type Diagnostics = Record<string, EcuDiagnostics>;

const DTC_PREFIX = 'PCBU';

const CONTINUOUS_MONITORS = ['misfire', 'fuel_system', 'components'];

const SPARK_MONITORS = [
  'catalyst',
  'heated_catalyst',
  'evap',
  'secondary_air',
  'ac_refrigerant',
  'o2_sensor',
  'o2_heater',
  'egr',
];

const COMPRESSION_MONITORS: readonly (string | null)[] = [
  'nmhc_catalyst',
  'nox_scr',
  null,
  'boost_pressure',
  null,
  'exhaust_gas_sensor',
  'pm_filter',
  'egr_vvt',
];

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

const toHex = (b: Uint8Array): string => Array.from(b, hex2).join('');

const ascending = (x: number, y: number): number => x - y;

const fromHex = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
};

/** Decodes two DTC bytes into the SAE J2012 string, e.g. `0133` → `P0133`. */
export const decodeDtc = (code: Uint8Array): string => {
  const a = code[0] ?? 0;
  const b = code[1] ?? 0;
  return `${DTC_PREFIX[a >> 6]}${(a >> 4) & 3}${(a & 0xf).toString(16).toUpperCase()}${b
    .toString(16)
    .toUpperCase()
    .padStart(2, '0')}`;
};

/** Decodes a Mode 03/07/0A payload (`4x <count> <codes…>`) into DTC strings, skipping `0000` padding. */
export const decodeDtcs = (payload: Uint8Array): string[] => {
  const body = payload.slice(2);
  const out: string[] = [];
  for (let i = 0; i < body.length - 1; i += 2) {
    const pair = body.slice(i, i + 2);
    if ((pair[0] ?? 0) !== 0 || (pair[1] ?? 0) !== 0) out.push(decodeDtc(pair));
  }
  return out;
};

/** Decodes the four data bytes of Mode 01 PID 01 (MIL, DTC count, ignition type, monitor readiness). */
export const decodeStatus = (data: Uint8Array): Status => {
  const a = data[0] ?? 0;
  const b = data[1] ?? 0;
  const c = data[2] ?? 0;
  const d = data[3] ?? 0;
  const readiness: Record<string, Monitor> = {};
  for (const [bit, name] of CONTINUOUS_MONITORS.entries()) {
    readiness[name] = { available: (b & (1 << bit)) !== 0, complete: (b & (1 << (bit + 4))) === 0 };
  }
  const monitors: readonly (string | null)[] = (b & 0x08) !== 0 ? COMPRESSION_MONITORS : SPARK_MONITORS;
  for (const [bit, name] of monitors.entries()) {
    if (name === null) continue;
    readiness[name] = { available: (c & (1 << bit)) !== 0, complete: (d & (1 << bit)) === 0 };
  }
  return {
    mil: (a & 0x80) !== 0,
    dtc_count: a & 0x7f,
    ignition: (b & 0x08) !== 0 ? 'compression' : 'spark',
    readiness,
  };
};

/** Sends one request and returns its payload per ECU, or an empty map when the dongle or bus errors. */
const ask = async (link: Link, cmd: string, mode: number): Promise<Map<string | null, Uint8Array>> => {
  try {
    return parseReply(await link.send(cmd), mode);
  } catch (e: unknown) {
    if (e instanceof ElmError) return new Map();
    throw e;
  }
};

/** Walks the 0600/0620/… MID-mask chain and fetches the raw reply of every supported non-mask MID per ECU. */
const readMode06 = async (link: Link): Promise<Record<string, Record<string, string>>> => {
  const supportedMids = new Map<string, Set<number>>();
  let base = 0x00;
  while (base <= 0xe0) {
    const replies = await ask(link, `06${hex2(base)}`, 0x06);
    if (replies.size === 0) break;
    for (const [ecu, payload] of replies) {
      if (payload.length >= 6 && payload[1] === base) {
        const key = ecu ?? '?';
        const mids = supportedMids.get(key) ?? new Set<number>();
        for (const mid of parseSupported(base, payload.slice(2, 6))) mids.add(mid);
        supportedMids.set(key, mids);
      }
    }
    if (![...supportedMids.values()].some((mids: Set<number>): boolean => mids.has(base + 0x20))) break;
    base += 0x20;
  }

  const out: Record<string, Record<string, string>> = {};
  if (supportedMids.size === 0) return out;
  const masks = new Set<number>();
  for (let mask = 0x00; mask <= 0xe0; mask += 0x20) masks.add(mask);
  const all = new Set<number>();
  for (const mids of supportedMids.values()) for (const mid of mids) all.add(mid);
  const wanted = [...all].filter((mid: number): boolean => !masks.has(mid)).sort(ascending);
  for (const mid of wanted) {
    for (const [ecu, payload] of await ask(link, `06${hex2(mid)}`, 0x06)) {
      const key = ecu ?? '?';
      if (supportedMids.get(key)?.has(mid) === true) {
        const target = out[key] ?? {};
        target[hex2(mid)] = toHex(payload);
        out[key] = target;
      }
    }
  }
  return out;
};

/** Reads MIL/readiness, DTCs, freeze frame 0 and raw Mode 06 per ECU with broadcast requests only. */
export const readDiagnostics = async (
  link: Link,
  supported: ReadonlyMap<string, ReadonlySet<number>>,
): Promise<Diagnostics> => {
  const diag: Diagnostics = {};

  const entry = (ecu: string | null): EcuDiagnostics => {
    const key = ecu ?? '?';
    const existing = diag[key];
    if (existing !== undefined) return existing;
    const created: EcuDiagnostics = { stored: [], pending: [], permanent: [] };
    diag[key] = created;
    return created;
  };

  for (const [ecu, payload] of await ask(link, '0101', 0x01)) {
    if (payload.length >= 6 && payload[1] === 0x01) Object.assign(entry(ecu), decodeStatus(payload.slice(2, 6)));
  }

  const dtcModes: readonly (readonly [string, 'stored' | 'pending' | 'permanent'])[] = [
    ['03', 'stored'],
    ['07', 'pending'],
    ['0A', 'permanent'],
  ];
  for (const [cmd, key] of dtcModes) {
    for (const [ecu, payload] of await ask(link, cmd, parseInt(cmd, 16))) {
      entry(ecu)[key] = decodeDtcs(payload);
    }
  }

  for (const ecu of supported.keys()) entry(ecu);
  for (const values of Object.values(diag)) {
    if (values.freeze_frame === undefined) values.freeze_frame = { dtc: null, values: {} };
  }

  const freezeDtcs: Record<string, string> = {};
  for (const [ecu, payload] of await ask(link, '020200', 0x02)) {
    const code = payload.length >= 5 ? payload.slice(3, 5) : new Uint8Array(2);
    if ((code[0] ?? 0) !== 0 || (code[1] ?? 0) !== 0) freezeDtcs[ecu ?? '?'] = decodeDtc(code);
  }

  const freezeValues: Record<string, Record<string, number>> = {};
  for (const ecu of Object.keys(freezeDtcs)) freezeValues[ecu] = {};
  if (Object.keys(freezeDtcs).length > 0) {
    const wanted = new Set<number>();
    for (const ecu of Object.keys(freezeDtcs)) {
      for (const pid of supported.get(ecu) ?? []) if (PIDS.has(pid)) wanted.add(pid);
    }
    for (const pidCode of [...wanted].sort(ascending)) {
      const pid = PIDS.get(pidCode);
      if (pid === undefined) continue;
      for (const [ecu, payload] of await ask(link, `02${hex2(pidCode)}00`, 0x02)) {
        const key = ecu ?? '?';
        const values = freezeValues[key];
        if (values === undefined) continue;
        if (supported.get(key)?.has(pidCode) !== true) continue;
        if (payload.length < 3 + pid.nbytes || payload[1] !== pidCode) continue;
        values[pid.name] = pid.decode(payload.slice(3));
      }
    }
  }
  for (const [ecu, dtc] of Object.entries(freezeDtcs)) {
    entry(ecu).freeze_frame = { dtc, values: freezeValues[ecu] ?? {} };
  }

  for (const [ecu, raw] of Object.entries(await readMode06(link))) {
    entry(ecu).mode06 = raw;
  }

  return diag;
};

/** Misfire counts of one cylinder from Mode 06 MIDs A2–A5 (cylinders 1–4). */
export interface MisfireCount {
  cylinder: number;
  /** TID 0B: average over the last 10 driving cycles (SAE J1979 convention; not checked against Honda documentation). */
  average: number | null;
  /** TID 0C: count in the last/current driving cycle (same caveat). */
  lastCycle: number | null;
}

/** Decodes the misfire counters of cylinders 1–4 out of the raw Mode 06 payloads keyed by MID. */
export const misfireCounts = (mode06: Readonly<Record<string, string>>): MisfireCount[] => {
  const out: MisfireCount[] = [];
  for (let cylinder = 1; cylinder <= 4; cylinder += 1) {
    const mid = 0xa1 + cylinder;
    const raw = mode06[hex2(mid)];
    if (raw === undefined) continue;
    const bytes = fromHex(raw);
    let average: number | null = null;
    let lastCycle: number | null = null;
    for (let i = 1; i + 9 <= bytes.length; i += 9) {
      if (bytes[i] !== mid) continue;
      const value = (bytes[i + 3] ?? 0) * 256 + (bytes[i + 4] ?? 0);
      if (bytes[i + 1] === 0x0b) average = value;
      else if (bytes[i + 1] === 0x0c) lastCycle = value;
    }
    out.push({ cylinder, average, lastCycle });
  }
  return out;
};
