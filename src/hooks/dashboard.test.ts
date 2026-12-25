/**
 * Dashboard selector on hand-built states: GP5 values, the coolant fallback between ECUs, and the battery source.
 */

import { GP5 } from '../core/vehicles/gp5';
import type { LiveEcu, LiveSessionState, LiveValue } from './liveSession';
import { selectDashboard } from './dashboard';

/** One value as the store holds it. */
const value = (pid: number, name: string, v: number, unit: string): LiveValue => ({
  pid,
  name,
  value: v,
  unit,
});

/** One ECU with its values. */
const ecu = (address: string, values: LiveValue[]): LiveEcu => ({
  ecu: address,
  supported: values.length,
  values,
});

/** A store state with only the fields the selector reads. */
const state = (
  status: LiveSessionState['status'],
  ecus: LiveEcu[],
): Pick<LiveSessionState, 'status' | 'ecus'> => ({ status, ecus });

describe('selectDashboard', () => {
  it('reads every value from the engine ECU while live', () => {
    const view = selectDashboard(
      state('live', [
        ecu('0E', [
          value(0x05, 'coolant_temp', 82, '°C'),
          value(0x0c, 'rpm', 1958, 'rpm'),
          value(0x0d, 'speed', 40, 'km/h'),
          value(0x42, 'module_voltage', 14.4, 'V'),
        ]),
      ]),
      GP5,
    );
    expect(view.speed).toBe(40);
    expect(view.rpm).toBe(1958);
    expect(view.gear).toBe(4);
    expect(view.engineOn).toBe(true);
    expect(view.coolant).toBe(82);
    expect(view.voltage).toBe(14.4);
    expect(view.battery).toBeNull();
    expect(view.stale).toBe(false);
  });

  it('reports EV with the engine stopped', () => {
    const view = selectDashboard(
      state('live', [
        ecu('0E', [value(0x0c, 'rpm', 0, 'rpm'), value(0x0d, 'speed', 30, 'km/h')]),
      ]),
      GP5,
    );
    expect(view.gear).toBe('EV');
    expect(view.engineOn).toBe(false);
  });

  it('falls back to the next ECU for a missing value', () => {
    const view = selectDashboard(
      state('live', [
        ecu('0E', [value(0x0c, 'rpm', 1000, 'rpm')]),
        ecu('05', [value(0x05, 'coolant_temp', 70, '°C')]),
      ]),
      GP5,
    );
    expect(view.coolant).toBe(70);
  });

  it('takes the value from the first ECU when both have it', () => {
    const view = selectDashboard(
      state('live', [
        ecu('0E', [value(0x05, 'coolant_temp', 82, '°C')]),
        ecu('05', [value(0x05, 'coolant_temp', 70, '°C')]),
      ]),
      GP5,
    );
    expect(view.coolant).toBe(82);
  });

  it('never shows PID 5B as the battery charge', () => {
    const view = selectDashboard(
      state('live', [ecu('05', [value(0x5b, 'hv_battery_charge', 85, '%')])]),
      GP5,
    );
    expect(view.battery).toBeNull();
  });

  it('shows the Mode 22 battery charge', () => {
    const view = selectDashboard(
      state('live', [ecu('05', [value(0x2012, 'battery_charge', 33, '%')])]),
      GP5,
    );
    expect(view.battery).toBe(33);
  });

  it('is all null and stale before a session', () => {
    const view = selectDashboard(state('idle', []), GP5);
    expect(view.speed).toBeNull();
    expect(view.rpm).toBeNull();
    expect(view.gear).toBeNull();
    expect(view.engineOn).toBeNull();
    expect(view.coolant).toBeNull();
    expect(view.voltage).toBeNull();
    expect(view.battery).toBeNull();
    expect(view.stale).toBe(true);
  });

  it('keeps the values but marks them stale while reconnecting', () => {
    const view = selectDashboard(
      state('reconnecting', [
        ecu('0E', [value(0x0c, 'rpm', 1958, 'rpm'), value(0x0d, 'speed', 40, 'km/h')]),
      ]),
      GP5,
    );
    expect(view.rpm).toBe(1958);
    expect(view.speed).toBe(40);
    expect(view.stale).toBe(true);
  });
});
