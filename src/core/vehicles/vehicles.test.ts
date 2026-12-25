import { PIDS } from '../obd/pids';
import { GENERIC } from './generic';
import { GP5 } from './gp5';
import {
  DEFAULT_VEHICLE_PROFILE,
  VEHICLE_PROFILES,
  findVehicleProfile,
  resolveVehicleProfile,
} from './registry';

describe('GP5 profile', () => {
  const names = new Set([...PIDS.values()].map((p) => p.name));

  it('numbers the gears 1..7 in order with a strictly falling rpm per km/h', () => {
    expect(GP5.gears.map((g) => g.gear)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (let i = 1; i < GP5.gears.length; i += 1) {
      expect(GP5.gears[i]?.rpmPerKmh ?? 0).toBeLessThan(GP5.gears[i - 1]?.rpmPerKmh ?? 0);
    }
  });

  it('keys every range and ceiling by a known PID name', () => {
    for (const name of [...Object.keys(GP5.ranges), ...Object.keys(GP5.plausibleMax)]) {
      expect(names).toContain(name);
    }
  });

  it('gives every range a min below its max', () => {
    for (const range of Object.values(GP5.ranges)) expect(range.min).toBeLessThan(range.max);
  });

  it('reads plausible Mode 22 commands at integer offsets', () => {
    expect(GP5.mode22.length).toBeGreaterThan(0);
    for (const read of GP5.mode22) {
      expect(read.command).toMatch(/^22[0-9A-F]{4}$/);
      for (const field of read.fields) {
        expect(Number.isInteger(field.offset)).toBe(true);
        expect(field.offset).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('decodes the battery charge out of 222012', () => {
    const read = GP5.mode22.find((r) => r.command === '222012');
    expect(read).toMatchObject({ fields: [{ name: 'battery_charge', offset: 5 }] });
  });
});

describe('generic profile', () => {
  it('auto-detects the protocol and keeps the dongle default header', () => {
    expect(GENERIC.protocol).toBe('0');
    expect(GENERIC.broadcastHeader).toBeNull();
  });

  it('has no ECUs, gears, Mode 22 reads, ranges or ceilings', () => {
    expect(GENERIC.ecus).toEqual([]);
    expect(GENERIC.gears).toEqual([]);
    expect(GENERIC.mode22).toEqual([]);
    expect(GENERIC.ranges).toEqual({});
    expect(GENERIC.plausibleMax).toEqual({});
  });
});

describe('vehicle profile registry', () => {
  it('lists Generic OBD-II first as the default and keeps unique ids', () => {
    expect(DEFAULT_VEHICLE_PROFILE).toBe(GENERIC);
    expect(VEHICLE_PROFILES[0]).toBe(GENERIC);
    expect(VEHICLE_PROFILES).toContain(GP5);
    const ids = VEHICLE_PROFILES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('finds registered profiles by id and returns null for unknown ids', () => {
    expect(findVehicleProfile('generic')).toBe(GENERIC);
    expect(findVehicleProfile('gp5')).toBe(GP5);
    expect(findVehicleProfile('unknown-car')).toBeNull();
  });

  it('resolves unknown, null, or undefined ids back to Generic OBD-II', () => {
    expect(resolveVehicleProfile('gp5')).toBe(GP5);
    expect(resolveVehicleProfile('generic')).toBe(GENERIC);
    expect(resolveVehicleProfile('removed-profile')).toBe(GENERIC);
    expect(resolveVehicleProfile(null)).toBe(GENERIC);
    expect(resolveVehicleProfile(undefined)).toBe(GENERIC);
  });
});
