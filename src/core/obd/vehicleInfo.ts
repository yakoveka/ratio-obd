/**
 * Mode 09 vehicle information as the control units store it: VIN or chassis number, calibration IDs and ECU name.
 *
 * Read-only; the requests (`0900`, `0902`, `0904`, `090A`) are in the ELM whitelist. A control unit can be replaced
 * with one from another car, so the text it reports is what that unit stores, not proof of the car's identity.
 */

import { ElmError, parseReply } from '../elm/parser';
import { parseSupported } from './pids';
import type { Link } from './session';

/** Mode 09 text one ECU reported; `null` / empty when it did not report it. */
export interface EcuInfo {
  vin: string | null;
  calibrationIds: string[];
  ecuName: string | null;
}

/** Mode 09 info per ECU address (`'?'` for a headerless reply). */
export type VehicleInfo = Record<string, EcuInfo>;

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

/**
 * Splits a Mode 09 payload (`49 <pid> <count> <data…>`) into its text items.
 *
 * Keeps the printable ASCII bytes only (NUL and other padding drop out), trims each item and drops the empty ones.
 *
 * @param payload - The full payload, starting with the response SID `0x49`.
 * @param itemLength - Fixed item size in bytes, or `null` when the rest of the payload is one item.
 * @returns The non-empty items, in payload order.
 */
export const decodeInfoText = (payload: Uint8Array, itemLength: number | null): string[] => {
  const body = payload.subarray(3);
  const items: Uint8Array[] = [];
  if (itemLength === null) items.push(body);
  else for (let i = 0; i < body.length; i += itemLength) items.push(body.subarray(i, i + itemLength));
  const out: string[] = [];
  for (const item of items) {
    let text = '';
    for (const byte of item) if (byte >= 0x20 && byte <= 0x7e) text += String.fromCharCode(byte);
    const trimmed = text.trim();
    if (trimmed !== '') out.push(trimmed);
  }
  return out;
};

/** Sends one Mode 09 request and returns its payload per ECU, or an empty map when the dongle or bus errors. */
const ask = async (link: Link, cmd: string): Promise<Map<string | null, Uint8Array>> => {
  try {
    return parseReply(await link.send(cmd), 0x09);
  } catch (e: unknown) {
    if (e instanceof ElmError) return new Map();
    throw e;
  }
};

/**
 * Reads the vehicle information every control unit that answers `0900` reports, one ECU at a time as that ECU lists
 * the PID. A PID no ECU lists is not requested; an error on one request leaves that field `null` and stops nothing.
 *
 * @param link - An open link, already initialised.
 * @returns Info per ECU address; `{}` when no ECU answered the supported-list request.
 */
export const readVehicleInfo = async (link: Link): Promise<VehicleInfo> => {
  const supported = new Map<string, Set<number>>();
  for (const [ecu, payload] of await ask(link, '0900')) {
    if (payload.length >= 6 && payload[1] === 0x00) {
      supported.set(ecu ?? '?', parseSupported(0x00, payload.subarray(2, 6)));
    }
  }
  if (supported.size === 0) return {};

  const info: VehicleInfo = {};
  for (const ecu of supported.keys()) info[ecu] = { vin: null, calibrationIds: [], ecuName: null };

  for (const pid of [0x02, 0x04, 0x0a]) {
    if (![...supported.values()].some((pids: Set<number>): boolean => pids.has(pid))) continue;
    for (const [ecu, payload] of await ask(link, `09${hex2(pid)}`)) {
      const key = ecu ?? '?';
      const entry = info[key];
      if (entry === undefined || supported.get(key)?.has(pid) !== true || payload[1] !== pid) continue;
      if (pid === 0x02) entry.vin = decodeInfoText(payload, null)[0] ?? null;
      else if (pid === 0x04) entry.calibrationIds = decodeInfoText(payload, 16);
      else entry.ecuName = decodeInfoText(payload, 20)[0] ?? null;
    }
  }
  return info;
};
