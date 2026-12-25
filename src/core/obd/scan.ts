/**
 * One read-only scan of a parked car: ELM init, discovery, faults, readiness, a few key values and Mode 09 info.
 *
 * Everything comes back in one {@link ScanResult} that the report renders and shares; nothing is written to the car.
 */

import { ElmError, parseReply } from '../elm/parser';
import type { VehicleProfile } from '../vehicles/generic';
import { readDiagnostics, type Diagnostics } from './diagnostics';
import { FaultError } from './fault';
import { decodeMode01, type Reading } from './pids';
import { discoverSupported, initCommands, preferredEcus } from './session';
import type { Link } from './session';
import { readVehicleInfo, type VehicleInfo } from './vehicleInfo';

/** PIDs read once per ECU for the report, in report order: distance since codes cleared, coolant, STFT, LTFT, 12V, PID 5B. */
export const SCAN_PIDS: readonly number[] = [0x31, 0x05, 0x06, 0x07, 0x42, 0x5b];

/** What one scan read. */
export interface ScanResult {
  /** When the scan started, ISO 8601 UTC. */
  readAt: string;
  /** ECUs that answered discovery, in `preferredEcus` order. */
  ecus: string[];
  /** Supported-PID count per ECU. */
  supportedCount: Record<string, number>;
  diagnostics: Diagnostics;
  info: VehicleInfo;
  /** One reading per ECU and `SCAN_PIDS` entry it answered, in `SCAN_PIDS` order, then ECU order. */
  values: Reading[];
}

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

/**
 * Runs one scan on an open link: ELM init per profile, discovery, then the diagnostics, the Mode 09 info and one
 * broadcast request per `SCAN_PIDS` entry that at least one ECU supports.
 *
 * @param link - A fresh link; the scan sends its own init sequence.
 * @param profile - The car the app is set to.
 * @param now - Clock for `readAt` (default `Date`).
 * @throws FaultError when no ECU answers discovery.
 */
export const runScan = async (
  link: Link,
  profile: VehicleProfile,
  now: () => Date = (): Date => new Date(),
): Promise<ScanResult> => {
  const readAt = now().toISOString();
  for (const cmd of initCommands(profile)) await link.send(cmd);

  const supported = await discoverSupported(link);
  if (supported.size === 0) throw new FaultError({ code: 'no-ecu' });

  const diagnostics = await readDiagnostics(link, supported);
  const info = await readVehicleInfo(link);
  const ecus = preferredEcus(supported, profile);

  const values: Reading[] = [];
  for (const pid of SCAN_PIDS) {
    if (![...supported.values()].some((pids: Set<number>): boolean => pids.has(pid))) continue;
    let replies: Map<string | null, Uint8Array>;
    try {
      replies = parseReply(await link.send(`01${hex2(pid)}`), 0x01);
    } catch (e: unknown) {
      if (!(e instanceof ElmError)) throw e;
      continue;
    }
    for (const ecu of ecus) {
      const payload = replies.get(ecu);
      if (payload === undefined || supported.get(ecu)?.has(pid) !== true) continue;
      values.push(...decodeMode01(ecu, payload, [pid]));
    }
  }

  const supportedCount: Record<string, number> = {};
  for (const ecu of ecus) supportedCount[ecu] = supported.get(ecu)?.size ?? 0;

  return { readAt, ecus, supportedCount, diagnostics, info, values };
};
