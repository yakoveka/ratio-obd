import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';
import { PIDS, PID_SIZES, decodeMode01, isPlausible, parseSupported, type Reading } from './pids';

const hex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'hex'));

const decode = (pid: number, data: string): number => {
  const definition = PIDS.get(pid);
  if (definition === undefined) throw new Error(`unknown PID ${pid}`);
  return definition.decode(hex(data));
};

describe('unit tests ported from the logger', () => {
  it.each([
    [0x0c, '1AF8', 1726],
    [0x0d, '3C', 60],
    [0x05, '5F', 55],
    [0x03, '0200', 2],
    [0x44, '8000', 1],
    [0x34, '80008000', 1],
  ])('decodes PID %s exactly', (pid: number, data: string, expected: number) => {
    expect(decode(pid, data)).toBe(expected);
  });

  it.each([
    [0x07, '81', 0.78125],
    [0x42, '37C3', 14.275],
    [0x5b, '8B', 54.5098],
    [0x3c, '0E87', 331.9],
  ])('decodes PID %s approximately', (pid: number, data: string, expected: number) => {
    expect(decode(pid, data)).toBeCloseTo(expected, 4);
  });

  it('declares 26 PIDs and a length for each', () => {
    expect(PIDS.size).toBe(26);
    for (const pid of PIDS.values()) {
      expect(Number.isFinite(pid.decode(new Uint8Array(pid.nbytes)))).toBe(true);
    }
    expect(PID_SIZES.get(0x34)).toBe(4);
  });

  it('parses the supported PID bitmask MSB first from the base', () => {
    const got = parseSupported(0x00, hex('BE3EB813'));
    for (const pid of [0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0c, 0x0d, 0x11, 0x13, 0x15, 0x1c, 0x1f, 0x20]) {
      expect(got).toContain(pid);
    }
    expect(got).not.toContain(0x02);
    expect(got).not.toContain(0x08);
  });

  it('offsets the supported PIDs by the base', () => {
    expect(parseSupported(0x40, hex('80000001'))).toEqual(new Set([0x41, 0x60]));
  });

  it('polls rpm and speed every cycle and slow PIDs less often', () => {
    expect(PIDS.get(0x0c)?.period).toBe(1);
    expect(PIDS.get(0x0d)?.period).toBe(1);
    expect(PIDS.get(0x05)?.period).toBe(3);
    expect(PIDS.get(0x5b)?.period).toBe(3);
    expect(PIDS.get(0x31)?.period).toBe(10);
  });
});

describe('decodeMode01', () => {
  it('builds a row per requested PID, in payload order', () => {
    expect(decodeMode01('0E', hex('410C1BD40D32'), [0x0c, 0x0d])).toEqual([
      { ecu: '0E', pid: 0x0c, name: 'rpm', value: 1781, unit: 'rpm' },
      { ecu: '0E', pid: 0x0d, name: 'speed', value: 50, unit: 'km/h' },
    ]);
  });

  it('drops PIDs that were not requested', () => {
    expect(decodeMode01('0E', hex('410C1BD40D32'), [0x0d])).toEqual([
      { ecu: '0E', pid: 0x0d, name: 'speed', value: 50, unit: 'km/h' },
    ]);
  });

  it('drops a PID whose data is shorter than declared', () => {
    expect(decodeMode01('0E', hex('410C1B'), [0x0c])).toEqual([]);
  });

  it('keeps an implausible absolute load', () => {
    const rows = decodeMode01('0E', hex('41430E4D'), [0x43]);
    const row = rows[0];
    if (row === undefined) throw new Error('absolute load dropped');
    expect(row.value).toBeCloseTo(1435.686, 2);
    expect(isPlausible(row, GP5)).toBe(false);
    expect(isPlausible(row, GENERIC)).toBe(true);
  });
});

describe('isPlausible', () => {
  const reading = (pid: number, value: number): Reading => ({
    ecu: '0E',
    pid,
    name: PIDS.get(pid)?.name ?? '',
    value,
    unit: '',
  });

  it('accepts a plausible absolute load', () => {
    expect(isPlausible(reading(0x43, 100), GP5)).toBe(true);
  });

  it('accepts a high rpm', () => {
    expect(isPlausible(reading(0x0c, 5000), GP5)).toBe(true);
  });

  it('has no ceiling in the generic profile', () => {
    expect(isPlausible(reading(0x43, 4500), GENERIC)).toBe(true);
  });
});
