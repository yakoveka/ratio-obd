/**
 * Dashboard view: the handful of live values the Dashboard screen shows, picked from the store and the profile.
 */

import { inferGear, type InferredGear } from '../core/analysis/gear';
import type { VehicleProfile } from '../core/vehicles/generic';
import type { LiveEcu, LiveSessionState } from './liveSession';

/** What the Dashboard shows; every value is `null` until it has been read. */
export interface DashboardView {
  speed: number | null;
  rpm: number | null;
  gear: InferredGear;
  /** RPM above 0; `null` before RPM has been read. */
  engineOn: boolean | null;
  coolant: number | null;
  voltage: number | null;
  /** The car's displayed battery charge (GP5 Mode 22 `battery_charge`), never PID 5B. */
  battery: number | null;
  /** True when the session is not live, so the values are old or absent. */
  stale: boolean;
}

/** Latest value named `name` from the first ECU (in store order) that has it. */
const pick = (ecus: readonly LiveEcu[], name: string): number | null => {
  for (const e of ecus) {
    const v = e.values.find((x): boolean => x.name === name);
    if (v !== undefined) return v.value;
  }
  return null;
};

/** The Dashboard view of `state` for `profile`. */
export const selectDashboard = (
  state: Pick<LiveSessionState, 'status' | 'ecus'>,
  profile: VehicleProfile,
): DashboardView => {
  const speed = pick(state.ecus, 'speed');
  const rpm = pick(state.ecus, 'rpm');
  return {
    speed,
    rpm,
    gear: inferGear(rpm, speed, profile),
    engineOn: rpm === null ? null : rpm > 0,
    coolant: pick(state.ecus, 'coolant_temp'),
    voltage: pick(state.ecus, 'module_voltage'),
    battery: pick(state.ecus, 'battery_charge'),
    stale: state.status !== 'live',
  };
};
