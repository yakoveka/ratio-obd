/**
 * Pure BLE adapter classification and sorting for the device picker.
 */

import type { SavedAdapter } from '../storage/Settings';

export type { SavedAdapter };

/** One BLE peripheral seen during a picker scan. */
export interface DiscoveredAdapter {
  id: string;
  name: string;
  rssi: number | null;
  /** True when the advertised name or service UUID matches known BLE ELM327 adapters. */
  likelyObd: boolean;
}

/** Minimal peripheral fields needed from `react-native-ble-plx` `Device`. */
export interface ScannedDeviceLike {
  id: string;
  name?: string | null;
  localName?: string | null;
  rssi?: number | null;
  serviceUUIDs?: readonly string[] | null;
}

// Common genuine BLE ELM327 adapter advertised name fragments (lowercase).
const KNOWN_NAME_PATTERNS: readonly string[] = [
  'vlink',
  'vlinker',
  'vgate',
  'icar',
  'veepeak',
  'obdlink',
  'obd',
  'elm327',
  'carista',
  'bimmer',
  'tonwon',
  'konnwei',
  'lelink',
  'viecar',
];

// Common BLE ELM327 GATT service UUID prefixes (Vgate e7810a71, 18F0, FFF0).
const KNOWN_SERVICE_PREFIXES: readonly string[] = ['e7810a71', '000018f0', '18f0', '0000fff0', 'fff0'];

/** Returns true when a peripheral's advertised name or service UUIDs look like an OBD-II BLE adapter. */
export const isLikelyObdAdapter = (
  name: string,
  serviceUUIDs?: readonly string[] | null,
): boolean => {
  const lower = name.toLowerCase();
  if (KNOWN_NAME_PATTERNS.some((pattern: string): boolean => lower.includes(pattern))) return true;
  if (serviceUUIDs == null) return false;
  return serviceUUIDs.some((uuid: string): boolean => {
    const normalized = uuid.toLowerCase();
    return KNOWN_SERVICE_PREFIXES.some((prefix: string): boolean => normalized.startsWith(prefix));
  });
};

/**
 * Converts a scanned BLE peripheral into a picker entry, or `null` for unnamed non-OBD beacons.
 */
export const toDiscoveredAdapter = (device: ScannedDeviceLike): DiscoveredAdapter | null => {
  const rawName = (device.localName ?? device.name ?? '').trim();
  const likelyObd = isLikelyObdAdapter(rawName, device.serviceUUIDs);
  if (rawName === '' && !likelyObd) return null;
  const name = rawName !== '' ? rawName : `OBD-II (${device.id.slice(0, 8)})`;
  return {
    id: device.id,
    name,
    rssi: device.rssi ?? null,
    likelyObd,
  };
};

/** Sorts picker entries: likely OBD adapters first, then strongest RSSI, then name. */
export const sortDiscovered = (devices: readonly DiscoveredAdapter[]): DiscoveredAdapter[] =>
  [...devices].sort((a: DiscoveredAdapter, b: DiscoveredAdapter): number => {
    if (a.likelyObd !== b.likelyObd) return a.likelyObd ? -1 : 1;
    const rssiA = a.rssi ?? -Infinity;
    const rssiB = b.rssi ?? -Infinity;
    if (rssiA !== rssiB) return rssiB - rssiA;
    return a.name.localeCompare(b.name);
  });
