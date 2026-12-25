/**
 * Offline SAE J2012 generic OBD-II DTC lookup and plain-language formatting.
 *
 * Data in `dtcData.json` is extracted from OBDex (CC0-1.0, generic SAE J2012 titles).
 */

import type { Messages } from '../i18n/en';
import rawDtcData from './dtcData.json';

/** SAE J2012 first-character system group. */
export type DtcSystem = 'powertrain' | 'chassis' | 'body' | 'network';

/** Whether the code is SAE J2012 generic or manufacturer-specific. */
export type DtcScope = 'generic' | 'manufacturer';

/** Decoded metadata and optional description for one DTC string. */
export interface DtcInfo {
  code: string;
  system: DtcSystem | null;
  scope: DtcScope | null;
  description: string | null;
}

const DTC_TABLE: Readonly<Record<string, string>> = rawDtcData;

const VALID_DTC = /^([PCBU])([0-3])([0-9A-F])([0-9A-F]{2})$/;

const SYSTEMS: Readonly<Record<string, DtcSystem>> = {
  P: 'powertrain',
  C: 'chassis',
  B: 'body',
  U: 'network',
};

const classifyScope = (prefix: string, second: string, third: string): DtcScope => {
  if (prefix === 'P') {
    if (second === '0' || second === '2') return 'generic';
    if (second === '3') return third >= '4' && third <= '9' ? 'generic' : 'manufacturer';
    return 'manufacturer';
  }
  return second === '0' || second === '3' ? 'generic' : 'manufacturer';
};

/**
 * Looks up an OBD-II DTC in the bundled SAE J2012 generic table and classifies its system and scope.
 *
 * @param rawCode - Five-character DTC such as `P0420` or `P1456`.
 */
export const lookupDtc = (rawCode: string): DtcInfo => {
  const code = rawCode.trim().toUpperCase();
  const match = VALID_DTC.exec(code);
  if (match === null) {
    return { code, system: null, scope: null, description: null };
  }
  const prefix = match[1] ?? '';
  const second = match[2] ?? '';
  const third = match[3] ?? '';
  const system = SYSTEMS[prefix] ?? null;
  const scope = classifyScope(prefix, second, third);
  const description = DTC_TABLE[code] ?? null;
  return { code, system, scope, description };
};

/**
 * Formats a DTC with its plain-language description or a localized fallback when unlisted or manufacturer-specific.
 *
 * @param rawCode - Five-character DTC such as `P0420` or `P1456`.
 * @param m - The active language messages.
 */
export const formatDtc = (rawCode: string, m: Messages): string => {
  const info = lookupDtc(rawCode);
  if (info.description !== null) return `${info.code} — ${info.description}`;
  if (info.system !== null && info.scope !== null) {
    const systemLabel = m.dtc.system[info.system];
    const fallback =
      info.scope === 'manufacturer' ? m.dtc.manufacturer(systemLabel) : m.dtc.unknownGeneric(systemLabel);
    return `${info.code} — ${fallback}`;
  }
  return info.code === '' ? m.dtc.unknown : `${info.code} — ${m.dtc.unknown}`;
};
