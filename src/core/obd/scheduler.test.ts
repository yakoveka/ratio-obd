import type { Link } from './session';
import { LinkLost } from './session';
import type { PollRequest, Row } from './scheduler';
import { Scheduler, poll, targetEcu } from './scheduler';
import { validateCommand } from '../elm/whitelist';
import { GENERIC } from '../vehicles/generic';
import { GP5 } from '../vehicles/gp5';

class FakeLink implements Link {
  /** Every command the module sent, in order. */
  readonly sent: string[] = [];

  constructor(private readonly replies: Record<string, string>) {}

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    const reply = this.replies[cmd];
    if (reply === undefined) throw new Error(`unexpected command: ${cmd}`);
    return reply;
  };
}

/** A command -> raw reply map, with PIDs given as numbers. */
const asMap = (entries: Record<string, number[]>): Map<string, Set<number>> =>
  new Map(Object.entries(entries).map(([ecu, pids]): [string, Set<number>] => [ecu, new Set(pids)]));

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

/** An `onRow` that appends to `rows`. */
const collect = (rows: Row[]) => (row: Row): void => {
  rows.push(row);
};

// The logger's `SCHEDULER_SUPPORTED`: the engine ECU answers six PIDs, the hybrid ECU a seventh.
const SCHEDULER_SUPPORTED = asMap({
  '0E': [0x0c, 0x0d, 0x05, 0x04, 0x31, 0x0f],
  '05': [0x0c, 0x5b],
});

describe('targetEcu', () => {
  it('picks the engine ECU first when both answer', () => {
    expect(targetEcu(0x0c, asMap({ '0E': [0x0c], '05': [0x0c] }), GP5)).toBe('0E');
  });

  it('picks the hybrid ECU when only it answers', () => {
    expect(targetEcu(0x0c, asMap({ '05': [0x0c] }), GP5)).toBe('05');
  });

  it('returns null when no ECU supports the PID', () => {
    expect(targetEcu(0x5b, asMap({ '0E': [0x0c] }), GP5)).toBeNull();
  });

  it('never targets an ECU the profile has no header for', () => {
    expect(targetEcu(0x0c, asMap({ '0E': [0x0d], '10': [0x0c] }), GP5)).toBeNull();
  });

  it('follows the preferred-ECU order for a generic car', () => {
    expect(targetEcu(0x0c, asMap({ '0E': [0x0c], '05': [0x0c, 0x0d] }), GENERIC)).toBe('05');
  });
});

describe('Scheduler', () => {
  it('groups the fast tier and spreads the rest', () => {
    const scheduler = new Scheduler(SCHEDULER_SUPPORTED, GP5, true);
    const cycles = Array.from({ length: 20 }, (): PollRequest[] => scheduler.nextCycle());

    expect(scheduler.wanted).toEqual([0x0c, 0x0d, 0x04, 0x05, 0x5b, 0x0f, 0x31]);
    for (const cycle of cycles) {
      expect(cycle[0]).toEqual({ ecu: '0E', pids: [0x0c, 0x0d] });
      expect(cycle.length).toBeLessThanOrEqual(3);
    }
    expect(cycles.flat().some((r: PollRequest): boolean => r.ecu === '05' && r.pids.includes(0x5b))).toBe(true);

    const polled = new Set(
      cycles.flat().flatMap((r: PollRequest): string[] => r.pids.map((pid: number): string => `${r.ecu}:${hex2(pid)}`)),
    );
    expect(polled).toEqual(
      new Set(['0E:0C', '0E:0D', '0E:04', '0E:05', '0E:31', '0E:0F', '05:5B']),
    );
  });

  it('falls back to one request per fast PID', () => {
    expect(new Scheduler(SCHEDULER_SUPPORTED, GP5, false).nextCycle().slice(0, 2)).toEqual([
      { ecu: '0E', pids: [0x0c] },
      { ecu: '0E', pids: [0x0d] },
    ]);
  });
});

describe('poll', () => {
  it('polls the fast tier every cycle and round-robins the rest', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C': 'NO DATA\r\r',
      '0104': 'NO DATA\r\r',
      '0105': 'NO DATA\r\r',
      '0131': 'NO DATA\r\r',
      '010F': 'NO DATA\r\r',
    });
    await poll(link, asMap({ '0E': [0x0c, 0x04, 0x05, 0x31, 0x0f] }), GP5, (): void => {}, {
      multiOk: false,
      countOk: false,
      cycles: 4,
    });

    const count = (cmd: string): number => link.sent.filter((each: string): boolean => each === cmd).length;
    expect(count('010C')).toBe(4); // fast tier: every cycle
    expect(count('0104')).toBe(2);
    expect(count('0105')).toBe(2); // medium tier: round-robin
    expect(count('0131')).toBe(2);
    expect(count('010F')).toBe(2); // slow tier: round-robin
  });

  it('switches physical headers and shares one timestamp', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      ATSHDA05F1: 'OK\r\r',
      '010C0D': '18DAF10E06410C1AF80D3C\r\r',
      '015B': '18DAF10503415B80\r\r',
    });
    const ticks = [1, 2, 3, 4];
    let tick = 0;
    const clock = (): number => {
      const t = ticks[tick];
      tick += 1;
      return t ?? 0;
    };
    const rows: Row[] = [];

    await poll(link, asMap({ '0E': [0x0c, 0x0d], '05': [0x5b] }), GP5, collect(rows), {
      multiOk: true,
      countOk: false,
      cycles: 2,
      clock,
    });

    expect(rows.map((r: Row): [number, number] => [r.pid, r.t])).toEqual([
      [0x0c, 1.0],
      [0x0d, 1.0],
      [0x5b, 2.0],
      [0x5b, 3.0],
      [0x0c, 4.0],
      [0x0d, 4.0],
    ]);
    const headers = link.sent.filter((cmd: string): boolean => cmd.startsWith('ATSH'));
    expect(headers).toEqual(['ATSHDA0EF1', 'ATSHDA05F1', 'ATSHDA0EF1']);
    for (const cmd of link.sent) validateCommand(cmd);
  });

  it('appends the response count when probed ok', async () => {
    const link = new FakeLink({ ATSHDA0EF1: 'OK\r\r', '010C1': '18DAF10E04410C1AF8\r\r' });
    await poll(link, asMap({ '0E': [0x0c] }), GP5, (): void => {}, { multiOk: true, countOk: true, cycles: 1 });

    expect(link.sent.filter((cmd: string): boolean => !cmd.startsWith('AT'))).toEqual(['010C1']);
  });

  it('sends single-PID requests when the multi-PID probe failed', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C': '18DAF10E04410C1AF8\r\r',
      '010D': '18DAF10E03410D3C\r\r',
    });
    const rows: Row[] = [];
    await poll(link, asMap({ '0E': [0x0c, 0x0d] }), GP5, collect(rows), {
      multiOk: false,
      countOk: false,
      cycles: 1,
    });

    expect(rows.map((r: Row): number => r.pid)).toEqual([0x0c, 0x0d]);
    expect(link.sent.filter((cmd: string): boolean => cmd.startsWith('01'))).toEqual(['010C', '010D']);
  });

  it('skips an error reply and keeps going in the cycle', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C1': 'CAN ERROR\r\r',
      '01041': '18DAF10E03410400\r\r',
    });
    const rows: Row[] = [];
    await poll(link, asMap({ '0E': [0x0c, 0x04] }), GP5, collect(rows), {
      multiOk: true,
      countOk: true,
      cycles: 1,
    });

    expect(link.sent).toEqual(['ATSHDA0EF1', '010C1', '01041']);
    expect(rows.map((r: Row): number => r.pid)).toEqual([0x04]);
  });

  it('propagates LinkLost', async () => {
    class BrokenLink implements Link {
      send = async (cmd: string): Promise<string> => {
        if (cmd.startsWith('01')) throw new LinkLost('stall');
        return 'OK\r\r';
      };
    }

    await expect(
      poll(new BrokenLink(), asMap({ '0E': [0x0c] }), GP5, (): void => {}, {
        multiOk: true,
        countOk: false,
        cycles: 1,
      }),
    ).rejects.toBeInstanceOf(LinkLost);
  });

  it('stops before the next cycle when the signal aborts', async () => {
    const controller = new AbortController();
    const link = new FakeLink({ ATSHDA0EF1: 'OK\r\r', '010C': '18DAF10E04410C1AF8\r\r' });
    const rows: Row[] = [];

    await poll(
      link,
      asMap({ '0E': [0x0c] }),
      GP5,
      (row: Row): void => {
        rows.push(row);
        controller.abort();
      },
      { multiOk: false, countOk: false, signal: controller.signal },
    );

    expect(rows).toHaveLength(1);
    expect(link.sent).toEqual(['ATSHDA0EF1', '010C']);
  });

  it('sends no header command for a generic car', async () => {
    const link = new FakeLink({ '010C': '18DAF10E04410C1AF8\r\r' });
    const rows: Row[] = [];
    await poll(link, asMap({ '0E': [0x0c] }), GENERIC, collect(rows), {
      multiOk: true,
      countOk: false,
      cycles: 1,
    });

    expect(link.sent.some((cmd: string): boolean => cmd.startsWith('ATSH'))).toBe(false);
    expect(rows[0]?.ecu).toBe('0E');
  });
});
