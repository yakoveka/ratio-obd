/**
 * A trip's print on the gear fan: engine-on moments sampled evenly over the drive, small enough to store and draw.
 */

import type { VehicleProfile } from '../vehicles/generic';
import { GEAR_MIN_SPEED_KMH } from './gear';
import type { FanPoint } from './gearFan';
import { series, type SummaryRow } from './summary';

/** A print never holds more points than this. */
export const PRINT_MAX_POINTS = 500;

/** Prints are drawn a few hundred pixels tall: finer rpm steps would not show. */
const RPM_STEP = 10;

/**
 * The print of one drive.
 *
 * The drive is cut into {@link PRINT_MAX_POINTS} equal slices of time and only the first rpm sample of each is looked
 * at. It is kept, with the speed in force, when the engine runs above {@link GEAR_MIN_SPEED_KMH}. Waiting for an
 * engine-on sample instead would pick out engine starts, which this car makes about every 20 s.
 */
export const tripPrint = (rows: readonly SummaryRow[], profile: VehicleProfile): FanPoint[] => {
  const speed = series(rows, 'speed', profile);
  const rpm = series(rows, 'rpm', profile);
  const first = rpm[0];
  const last = rpm[rpm.length - 1];
  if (first === undefined || last === undefined) return [];
  const slice = (last[0] - first[0]) / PRINT_MAX_POINTS;
  const points: FanPoint[] = [];
  let next = first[0];
  let at = -1;
  for (const [t, revs] of rpm) {
    while ((speed[at + 1]?.[0] ?? Infinity) <= t) at += 1;
    const kmh = speed[at]?.[1];
    if (t < next) continue;
    next = first[0] + (Math.floor((t - first[0]) / slice) + 1) * slice;
    if (kmh === undefined || revs <= 0 || kmh <= GEAR_MIN_SPEED_KMH) continue;
    points.push({ speed: Math.round(kmh), rpm: Math.round(revs / RPM_STEP) * RPM_STEP });
    if (points.length === PRINT_MAX_POINTS) break;
  }
  return points;
};
