/**
 * Gear inference from the RPM to road-speed ratio, against the profile's measured gear table.
 */

import type { VehicleProfile } from '../vehicles/generic';

/** Below this road speed no gear is inferred (km/h). */
export const GEAR_MIN_SPEED_KMH = 5;

/** A gear number from the profile's table, `'EV'` when moving with the engine stopped, `null` when unknown. */
export type InferredGear = number | 'EV' | null;

/** The gear whose measured rpm-per-km/h is closest to `rpm / speedKmh`; see {@link InferredGear}. */
export const inferGear = (
  rpm: number | null,
  speedKmh: number | null,
  profile: VehicleProfile,
): InferredGear => {
  if (rpm === null || speedKmh === null || speedKmh <= GEAR_MIN_SPEED_KMH) return null;
  if (rpm <= 0) return 'EV';
  const ratio = rpm / speedKmh;
  let best: number | null = null;
  let bestDiff = Infinity;
  for (const g of profile.gears) {
    const diff = Math.abs(ratio - g.rpmPerKmh);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = g.gear;
    }
  }
  return best;
};
