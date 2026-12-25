import type { ClosableLink, Link } from './session';
import {
  LinkLost,
  discoverSupported,
  initCommands,
  preferredEcus,
  probe,
  probeNote,
  runWithReconnect,
  startSession,
} from './session';
import { parseReply } from '../elm/parser';
import type { Reading } from './pids';
import { decodeMode01 } from './pids';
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

describe('initCommands', () => {
  it('auto-detects the protocol and leaves the header alone for a generic car', () => {
    expect(initCommands(GENERIC)).toEqual(['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1']);
  });

  it('adds the GP5 protocol and broadcast header', () => {
    expect(initCommands(GP5)).toEqual([
      'ATZ',
      'ATE0',
      'ATL0',
      'ATS0',
      'ATH1',
      'ATSP7',
      'ATAT1',
      'ATSHDB33F1',
    ]);
  });
});

describe('discoverSupported', () => {
  it('stops after 0100 when no ECU reports the next range', async () => {
    const link = new FakeLink({ '0100': '18DAF10E064100BE3FA812\r\r' });
    const got = await discoverSupported(link);
    expect([...got.keys()]).toEqual(['0E']);
    expect(link.sent).toEqual(['0100']);
    const pids = got.get('0E');
    expect(pids).toContain(0x01);
    expect(pids).toContain(0x0c);
  });

  it('stops on NO DATA with an empty map', async () => {
    const link = new FakeLink({ '0100': 'NO DATA\r\r' });
    expect(await discoverSupported(link)).toEqual(new Map());
  });

  it('walks two ranges', async () => {
    const link = new FakeLink({
      '0100': '18DAF10E064100BE3FA813\r\r',
      '0120': '18DAF10E064120801DB010\r\r',
    });
    const got = await discoverSupported(link);
    expect(link.sent).toEqual(['0100', '0120']);
    expect(got.get('0E')).toContain(0x21);
  });

  it('reads an 11-bit car with the 3-hex id as the ECU', async () => {
    const link = new FakeLink({ '0100': '7E8064100BE3FA812\r\r' });
    const got = await discoverSupported(link);
    expect([...got.keys()]).toEqual(['7E8']);
    expect(link.sent).toEqual(['0100']);
    const pids = got.get('7E8');
    expect(pids).toContain(0x01);
    expect(pids).toContain(0x0c);
  });
});

describe('preferredEcus', () => {
  const supported = new Map<string, Set<number>>([
    ['05', new Set([1, 2, 3])],
    ['0E', new Set([1])],
  ]);

  it('orders a generic car by number of supported PIDs', () => {
    expect(preferredEcus(supported, GENERIC)).toEqual(['05', '0E']);
  });

  it('orders the profile ECUs first', () => {
    expect(preferredEcus(supported, GP5)).toEqual(['0E', '05']);
  });

  it('breaks generic ties by address', () => {
    const tied = new Map<string, Set<number>>([
      ['7E9', new Set([1])],
      ['7E8', new Set([1])],
    ]);
    expect(preferredEcus(tied, GENERIC)).toEqual(['7E8', '7E9']);
  });

  it('skips profile ECUs that did not answer', () => {
    expect(preferredEcus(new Map([['05', new Set([1])]]), GP5)).toEqual(['05']);
  });
});

describe('probe', () => {
  it('passes both probes on the physical header', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': '18DAF10E06410C1AF80D3C\r\r',
      '010C1': '18DAF10E04410C1AF8\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: true, countOk: true });
    expect(link.sent).toEqual(['ATSHDA0EF1', '010C0D', '010C1']);
  });

  it('fails both probes on RPM-only data and NO DATA', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': '18DAF10E04410C1AF8\r\r',
      '010C1': 'NO DATA\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: false, countOk: false });
  });

  it('fails only the multi-PID probe on NO DATA', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': 'NO DATA\r\r',
      '010C1': '18DAF10E04410C1AF8\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: false, countOk: true });
  });

  it('fails only the response-count probe on NO DATA', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': '18DAF10E06410C1AF80D3C\r\r',
      '010C1': 'NO DATA\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: true, countOk: false });
  });

  it('treats a dongle error as a failed probe', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': 'CAN ERROR\r\r',
      '010C1': 'CAN ERROR\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: false, countOk: false });
  });

  it('counts only the probed ECU', async () => {
    const link = new FakeLink({
      ATSHDA0EF1: 'OK\r\r',
      '010C0D': '18DAF10506410C1AF80D3C\r\r',
      '010C1': '18DAF10504410C1AF8\r\r',
    });
    expect(await probe(link, '0E', GP5)).toEqual({ multiOk: false, countOk: false });
  });

  it('stays on the broadcast header for a generic car', async () => {
    const link = new FakeLink({
      '010C0D': '7E806410C1AF80D3C\r\r',
      '010C1': '7E804410C1AF8\r\r',
    });
    expect(await probe(link, '7E8', GENERIC)).toEqual({ multiOk: true, countOk: true });
    expect(link.sent).toEqual(['010C0D', '010C1']);
  });
});

describe('probeNote', () => {
  it('names both probes when they passed', () => {
    expect(probeNote({ multiOk: true, countOk: true })).toBe('probe multi-pid ok, response-count ok');
  });

  it('names both probes when they failed', () => {
    expect(probeNote({ multiOk: false, countOk: false })).toBe('probe multi-pid failed, response-count failed');
  });
});

describe('startSession', () => {
  const startReplies = (extra: Record<string, string>): Record<string, string> => ({
    ATZ: 'ELM327 v2.3\r\r',
    ATE0: 'OK\r\r',
    ATL0: 'OK\r\r',
    ATS0: 'OK\r\r',
    ATH1: 'OK\r\r',
    ATSP7: 'OK\r\r',
    ATAT1: 'OK\r\r',
    ATSHDB33F1: 'OK\r\r',
    ...extra,
  });

  const probeReplies = {
    ATSHDA0EF1: 'OK\r\r',
    '010C0D': '18DAF10E06410C1AF80D3C\r\r',
    '010C1': '18DAF10E04410C1AF8\r\r',
  };

  it('initialises, discovers once, probes and reports the session', async () => {
    const link = new FakeLink(
      startReplies({
        '0100': '18DAF10E06410000180000\r18DAF10506410000180000\r\r',
        ...probeReplies,
      }),
    );
    const discovered: (Map<string, Set<number>> | null)[] = [];
    const sentAtDiscovery: number[] = [];

    const result = await startSession(link, GP5, null, async (_l: Link, supported: Map<string, Set<number>>) => {
      discovered.push(supported);
      sentAtDiscovery.push(link.sent.length);
    });

    expect(result.ecu).toBe('0E');
    expect(result.multiOk).toBe(true);
    expect(result.countOk).toBe(true);
    expect([...result.supported.keys()]).toEqual(['0E', '05']);
    expect(link.sent).toEqual([...initCommands(GP5), '0100', 'ATSHDA0EF1', '010C0D', '010C1']);
    expect(discovered).toEqual([result.supported]);
    expect(sentAtDiscovery).toEqual([initCommands(GP5).length + 1]);
  });

  it('keeps the first discovery on a reconnect and probes again', async () => {
    const link = new FakeLink(startReplies(probeReplies));
    const known = new Map<string, Set<number>>([['0E', new Set([0x0c, 0x0d])]]);
    let called = 0;

    const result = await startSession(link, GP5, known, async () => {
      called += 1;
    });

    expect(link.sent).toEqual([...initCommands(GP5), 'ATSHDA0EF1', '010C0D', '010C1']);
    expect(called).toBe(0);
    expect(result.supported).toBe(known);
    expect(result.ecu).toBe('0E');
    expect(result.multiOk).toBe(true);
    expect(result.countOk).toBe(true);
  });

  it('reports no ECU when discovery gets NO DATA', async () => {
    const link = new FakeLink(startReplies({ '0100': 'NO DATA\r\r' }));

    const result = await startSession(link, GP5, null);

    expect(result.ecu).toBeNull();
    expect(result.multiOk).toBe(false);
    expect(result.countOk).toBe(false);
    expect([...result.supported.keys()]).toEqual([]);
    expect(link.sent).toEqual([...initCommands(GP5), '0100']);
  });
});

describe('runWithReconnect', () => {
  class ScriptedLink implements ClosableLink {
    /** Every command the module sent, in order. */
    readonly sent: string[] = [];
    /** Set once the link is closed. */
    closed = false;

    constructor(
      private readonly replies: Record<string, string>,
      private readonly dieAfter: number = Infinity,
    ) {}

    send = async (cmd: string): Promise<string> => {
      this.sent.push(cmd);
      if (this.sent.length > this.dieAfter) throw new LinkLost('stall');
      return this.replies[cmd] ?? 'NO DATA\r';
    };

    close = async (): Promise<void> => {
      this.closed = true;
    };
  }

  // 29-bit CAN reply: ECU 0E, PID 0C, 1726 rpm.
  const RX_RPM = '18DAF10E04410C1AF8\r';

  const pollRpm = (rows: Reading[], want: number) => async (link: Link): Promise<void> => {
    while (rows.length < want) {
      for (const [ecu, payload] of parseReply(await link.send('010C'), 1)) {
        rows.push(...decodeMode01(ecu ?? '?', payload, [0x0c]));
      }
    }
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reconnects after a stall and rows continue', async () => {
    const first = new ScriptedLink({ '010C': RX_RPM }, 1);
    const second = new ScriptedLink({ '010C': RX_RPM });
    const links = [first, second];
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      const link = links[calls - 1];
      if (link === undefined) throw new Error('no more links');
      return link;
    };
    const rows: Reading[] = [];
    const lost: LinkLost[] = [];

    await runWithReconnect(connect, pollRpm(rows, 5), { retryMs: 0, onLinkLost: (e) => lost.push(e) });

    expect(first.sent).toEqual(['010C', '010C']);
    expect(rows).toHaveLength(5);
    for (const row of rows) expect(row).toMatchObject({ ecu: '0E', name: 'rpm', value: 1726 });
    expect(second.sent).toHaveLength(4);
    expect(lost.map((e) => e.message)).toEqual(['stall']);
    expect(first.closed).toBe(true);
    expect(second.closed).toBe(true);
    expect(calls).toBe(2);
  });

  it('waits retryMs (3 s by default) before reconnecting', async () => {
    jest.useFakeTimers();
    const first = new ScriptedLink({ '010C': RX_RPM }, 0);
    const second = new ScriptedLink({ '010C': RX_RPM });
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      return calls === 1 ? first : second;
    };
    const rows: Reading[] = [];

    const promise = runWithReconnect(connect, pollRpm(rows, 1));
    await jest.advanceTimersByTimeAsync(2999);
    expect(calls).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);
    await promise;
    expect(rows).toHaveLength(1);
  });

  it('rethrows when the first connect fails', async () => {
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      throw new LinkLost('no device');
    };

    await expect(runWithReconnect(connect, pollRpm([], 1))).rejects.toThrow('no device');
    expect(calls).toBe(1);
  });

  it('keeps retrying when a reconnect fails', async () => {
    const dying = new ScriptedLink({ '010C': RX_RPM }, 0);
    const good = new ScriptedLink({ '010C': RX_RPM });
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      if (calls === 1) return dying;
      if (calls === 2) throw new LinkLost('not found');
      return good;
    };
    const lost: string[] = [];

    await runWithReconnect(connect, pollRpm([], 1), { retryMs: 0, onLinkLost: (e) => lost.push(e.message) });

    expect(lost).toEqual(['stall', 'not found']);
  });

  it('propagates other errors and closes the link', async () => {
    const link = new ScriptedLink({});
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      return link;
    };
    const session = async (): Promise<void> => {
      throw new Error('boom');
    };

    await expect(runWithReconnect(connect, session)).rejects.toThrow('boom');
    expect(link.closed).toBe(true);
    expect(calls).toBe(1);
  });

  it('abort during the pause ends the loop', async () => {
    jest.useFakeTimers();
    const controller = new AbortController();
    const link = new ScriptedLink({}, 0);
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      return link;
    };

    const promise = runWithReconnect(connect, pollRpm([], 1), { signal: controller.signal });
    await jest.advanceTimersByTimeAsync(1000);
    controller.abort();
    await promise;
    expect(calls).toBe(1);
  });

  it('a link lost after abort ends the loop without the pause', async () => {
    jest.useFakeTimers();
    const controller = new AbortController();
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      return new ScriptedLink({}, 0);
    };
    const session = async (link: Link): Promise<void> => {
      controller.abort();
      await link.send('010C');
    };

    let settled = false;
    const promise = runWithReconnect(connect, session, { signal: controller.signal }).then((): void => {
      settled = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    await promise;
    expect(calls).toBe(1);
  });

  it('an abort while connecting closes the new link without starting the session', async () => {
    const controller = new AbortController();
    const link = new ScriptedLink({});
    const connect = async (): Promise<ClosableLink> => {
      controller.abort();
      return link;
    };
    let sessions = 0;
    const session = async (): Promise<void> => {
      sessions += 1;
    };

    await runWithReconnect(connect, session, { signal: controller.signal });
    expect(sessions).toBe(0);
    expect(link.closed).toBe(true);
  });

  it('an abort that rejects connect ends the loop cleanly without throwing', async () => {
    const controller = new AbortController();
    const connect = async (signal?: AbortSignal): Promise<ClosableLink> =>
      new Promise<ClosableLink>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new LinkLost({ code: 'closed' })), { once: true });
      });

    const promise = runWithReconnect(connect, pollRpm([], 1), { signal: controller.signal });
    controller.abort();
    await expect(promise).resolves.toBeUndefined();
  });
});
