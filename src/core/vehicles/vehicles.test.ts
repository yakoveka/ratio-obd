import { PIDS } from '../obd/pids';
import { GENERIC } from './generic';
import { GP5 } from './gp5';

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
