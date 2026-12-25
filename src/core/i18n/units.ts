/**
 * Pure display unit conversions for speed, distance, and temperature.
 *
 * Storage and exports always stay in SI (`km/h`, `km`, `°C`); only user-facing values pass through here.
 */

import type { Messages } from './en';

/** Preferred display unit system. */
export type UnitSystem = 'metric' | 'imperial';

/** Default display unit system for fresh installs. */
export const DEFAULT_UNIT_SYSTEM: UnitSystem = 'metric';

/** Exact statute miles per kilometre (`1 / 1.609344`). */
const KM_TO_MILES = 0.621371192237334;

/** Converts a speed in `km/h` to `units`. */
export const convertSpeed = (kmh: number, units: UnitSystem): number =>
  units === 'imperial' ? kmh * KM_TO_MILES : kmh;

/** Converts a distance in `km` to `units`. */
export const convertDistance = (km: number, units: UnitSystem): number =>
  units === 'imperial' ? km * KM_TO_MILES : km;

/** Converts a temperature in `°C` to `units`. */
export const convertTemp = (celsius: number, units: UnitSystem): number =>
  units === 'imperial' ? (celsius * 9) / 5 + 32 : celsius;

/** The English unit key for speed (`km/h` or `mph`). */
export const speedUnit = (units: UnitSystem): string => (units === 'imperial' ? 'mph' : 'km/h');

/** The English unit key for distance (`km` or `mi`). */
export const distanceUnit = (units: UnitSystem): string => (units === 'imperial' ? 'mi' : 'km');

/** The English unit key for temperature (`°C` or `°F`). */
export const tempUnit = (units: UnitSystem): string => (units === 'imperial' ? '°F' : '°C');

/** Converts a generic PID reading if its SI unit is speed, distance, or temperature; passes all other units through. */
export const convertReading = (
  value: number,
  siUnit: string,
  units: UnitSystem,
): { value: number; unit: string } => {
  if (units === 'metric') return { value, unit: siUnit };
  switch (siUnit) {
    case 'km/h':
      return { value: convertSpeed(value, units), unit: 'mph' };
    case 'km':
      return { value: convertDistance(value, units), unit: 'mi' };
    case '°C':
      return { value: convertTemp(value, units), unit: '°F' };
    default:
      return { value, unit: siUnit };
  }
};

/** Formats a speed in `km/h` as a whole number with its localized unit. */
export const formatSpeed = (kmh: number, units: UnitSystem, m: Messages): string =>
  `${m.num.fixed(Math.round(convertSpeed(kmh, units)), 0)} ${m.unit(speedUnit(units))}`;

/** Formats a distance in `km` with `digits` decimals and its localized unit. */
export const formatDistance = (km: number, units: UnitSystem, m: Messages, digits = 1): string => {
  const converted = convertDistance(km, units);
  const formatted = digits === 0 ? m.num.fixed(Math.round(converted), 0) : m.num.fixed(converted, digits);
  return `${formatted} ${m.unit(distanceUnit(units))}`;
};

/** Formats a temperature in `°C` as a whole number with its localized unit. */
export const formatTemp = (celsius: number, units: UnitSystem, m: Messages): string =>
  `${m.num.fixed(Math.round(convertTemp(celsius, units)), 0)} ${m.unit(tempUnit(units))}`;
