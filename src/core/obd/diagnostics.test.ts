import { validateCommand } from '../elm/whitelist';
import { decodeDtc, decodeDtcs, decodeStatus, misfireCounts, readDiagnostics } from './diagnostics';
import type { Link } from './session';

const hex = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'hex'));

class FakeLink implements Link {
  /** Every command the module sent, in order. */
  readonly sent: string[] = [];
  private readonly replies: Record<string, string>;

  constructor(replies: Record<string, string>) {
    this.replies = replies;
  }

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    return this.replies[cmd] ?? 'NO DATA\r';
  };
}

const REPLIES: Record<string, string> = {
  '0101': '18DAF10E06410181076504\r18DAF10506410100000000\r',
  '03': '18DAF10E0443010133\r18DAF105024300\r',
  '020200': '18DAF10E054202000133\r',
  '020C00': '18DAF10E05420C001AF8\r',
  '0600': '18DAF10E06460040000000\r',
  '0602': '18DAF10E0546020B8000\r',
};

const SUPPORTED = new Map<string, Set<number>>([
  ['0E', new Set([0x01, 0x0c])],
  ['05', new Set([0x01])],
]);

describe('unit tests ported from the logger', () => {
  it.each([
    ['0133', 'P0133'],
    ['4123', 'C0123'],
    ['8456', 'B0456'],
    ['C1AB', 'U01AB'],
    ['1234', 'P1234'],
  ])('decodes DTC %s', (code: string, want: string) => {
    expect(decodeDtc(hex(code))).toBe(want);
  });

  it('decodes DTCs skipping the padding and the count byte', () => {
    expect(decodeDtcs(hex('43020133C1AB0000'))).toEqual(['P0133', 'U01AB']);
  });

  it('decodes a payload with no codes', () => {
    expect(decodeDtcs(hex('4300'))).toEqual([]);
  });

  it('decodes MIL, readiness and the spark monitor names', () => {
    const status = decodeStatus(hex('81076504'));
    expect(status.mil).toBe(true);
    expect(status.dtc_count).toBe(1);
    expect(status.ignition).toBe('spark');
    for (const monitor of ['misfire', 'fuel_system', 'components', 'catalyst', 'o2_sensor', 'o2_heater']) {
      expect(status.readiness[monitor]).toEqual({ available: true, complete: true });
    }
    expect(status.readiness['evap']).toEqual({ available: true, complete: false });
    expect(status.readiness['catalyst']?.available).toBe(true);
  });

  it('decodes compression ignition and its monitor names', () => {
    const status = decodeStatus(hex('00080000'));
    expect(status.ignition).toBe('compression');
    expect(status.readiness['boost_pressure']).toEqual({ available: false, complete: true });
    expect(Object.keys(status.readiness)).toHaveLength(9);
    expect(status.readiness).not.toHaveProperty('catalyst');
  });

  it('reports faults per ECU', async () => {
    const link = new FakeLink(REPLIES);
    const diag = await readDiagnostics(link, SUPPORTED);

    expect(diag['0E']?.mil).toBe(true);
    expect(diag['0E']?.dtc_count).toBe(1);
    expect(diag['0E']?.stored).toEqual(['P0133']);
    expect(diag['0E']?.pending).toEqual([]);
    expect(diag['0E']?.permanent).toEqual([]);
    expect(diag['0E']?.freeze_frame).toEqual({ dtc: 'P0133', values: { rpm: 1726 } });
    expect(diag['0E']?.mode06).toEqual({ '02': '46020B8000' });

    expect(diag['05']?.mil).toBe(false);
    expect(diag['05']?.stored).toEqual([]);
    expect(diag['05']?.freeze_frame?.dtc).toBeNull();
    expect(diag['05'] !== undefined && 'mode06' in diag['05']).toBe(false);

    for (const cmd of link.sent) validateCommand(cmd);
  });

  it('survives Elm errors', async () => {
    const link = new FakeLink({ ...REPLIES, '03': 'CAN ERROR\r' });
    const diag = await readDiagnostics(link, SUPPORTED);
    expect(diag['0E']?.stored).toEqual([]);
    expect(diag['05']?.stored).toEqual([]);
  });

  it('propagates errors that are not Elm errors', async () => {
    class Boom extends Error {}
    const link: Link = {
      send: async (): Promise<string> => {
        throw new Boom('boom');
      },
    };
    await expect(readDiagnostics(link, SUPPORTED)).rejects.toThrow(Boom);
  });
});

describe('misfireCounts', () => {
  it('decodes the average and last-cycle counters of each MID', () => {
    expect(
      misfireCounts({
        A2: '46A20B2400000000FFFFA20C2400020000FFFF',
        A5: '46A50B2400000000FFFFA50C2400000000FFFF',
      }),
    ).toEqual([
      { cylinder: 1, average: 0, lastCycle: 2 },
      { cylinder: 4, average: 0, lastCycle: 0 },
    ]);
  });

  it('ignores MIDs outside A2–A5', () => {
    expect(misfireCounts({ '01': '46018011006E000003840187140025000000C001848DFE96FDD4FF' })).toEqual([]);
  });

  it('leaves a missing TID as null', () => {
    expect(misfireCounts({ A3: '46A30B2400030000FFFF' })).toEqual([{ cylinder: 2, average: 3, lastCycle: null }]);
  });
});
