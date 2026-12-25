/**
 * Geometry of the gear fan: road speed across, engine speed up, one ray from the origin per gear in the profile.
 */

import type { VehicleProfile } from '../vehicles/generic';

/** A moment of driving: road speed (km/h) and engine speed (rpm). */
export interface FanPoint {
  speed: number;
  rpm: number;
}

/** The speed and rpm at the right and top edges of the plot. */
export interface FanScale {
  maxSpeed: number;
  maxRpm: number;
}

/** One gear's ray, from the origin to where it leaves the plot. */
export interface GearRay {
  gear: number;
  end: FanPoint;
}

/** Every trip's print uses this scale, so two prints can be compared by eye. */
export const PRINT_SCALE: FanScale = { maxSpeed: 100, maxRpm: 4200 };

/** The live plot reaches further: the dot must have room on a motorway. */
export const LIVE_SCALE: FanScale = { maxSpeed: 120, maxRpm: 4500 };

/** The profile's gears as rays clipped to `scale`; none for a profile with no measured gears. */
export const gearRays = (profile: VehicleProfile, scale: FanScale): GearRay[] =>
  profile.gears.map(({ gear, rpmPerKmh }): GearRay => {
    const speed = Math.min(scale.maxSpeed, scale.maxRpm / rpmPerKmh);
    return { gear, end: { speed, rpm: speed * rpmPerKmh } };
  });

/** `point` moved to the nearest edge when it lies outside `scale`. */
export const clampPoint = (point: FanPoint, scale: FanScale): FanPoint => ({
  speed: Math.min(Math.max(point.speed, 0), scale.maxSpeed),
  rpm: Math.min(Math.max(point.rpm, 0), scale.maxRpm),
});
