/**
 * Central vehicle profile registry: every shipped profile and safe lookup by id.
 *
 * New car profiles are registered in {@link VEHICLE_PROFILES}; unknown or missing ids fall back to {@link GENERIC}.
 */

import { GENERIC, type VehicleProfile } from './generic';
import { GP5 } from './gp5';

/** All vehicle profiles shipped in the app, in display order. */
export const VEHICLE_PROFILES: readonly VehicleProfile[] = [GENERIC, GP5];

/** The default profile on a fresh install: auto-detect protocol, standard OBD-II PIDs. */
export const DEFAULT_VEHICLE_PROFILE: VehicleProfile = GENERIC;

const BY_ID: ReadonlyMap<string, VehicleProfile> = new Map(
  VEHICLE_PROFILES.map((profile): [string, VehicleProfile] => [profile.id, profile]),
);

/** Returns the profile matching `id`, or `null` when not registered. */
export const findVehicleProfile = (id: string): VehicleProfile | null => BY_ID.get(id) ?? null;

/** Resolves `id` to a registered profile, falling back to {@link DEFAULT_VEHICLE_PROFILE}. */
export const resolveVehicleProfile = (id: string | null | undefined): VehicleProfile =>
  id === null || id === undefined ? DEFAULT_VEHICLE_PROFILE : (BY_ID.get(id) ?? DEFAULT_VEHICLE_PROFILE);
