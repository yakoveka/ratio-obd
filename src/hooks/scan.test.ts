/**
 * The scan store against a generic 11-bit car: a finished scan, a dongle that never opens, a car that never answers and
 * a second tap while the first scan runs.
 */

import { buildDemoScan } from '../core/demo/sampleData';
import type { ClosableLink } from '../core/obd/session';
import { GENERIC, type VehicleProfile } from '../core/vehicles/generic';
import { GP5 } from '../core/vehicles/gp5';
import { createScanStore } from './scan';

/** The generic car's replies, as in the `runScan` test. */
const carReplies = (): Map<string, string> =>
  new Map<string, string>([
    ...['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1'].map(
      (cmd: string): [string, string] => [cmd, 'OK\r\r'],
    ),
    ['0100', '7E806410088180000\r\r'],
    ['0101', '7E806410100070000\r\r'],
    ['03', '7E8024300\r\r'],
    ['07', '7E8024700\r\r'],
    ['0A', '7E8024A00\r\r'],
    ['020200', 'NO DATA\r\r'],
    ['0600', 'NO DATA\r\r'],
    ['0900', 'NO DATA\r\r'],
    ['0105', '7E803410561\r\r'],
  ]);

class FakeLink implements ClosableLink {
  /** How many times the scan closed the link. */
  closed = 0;
  /** Every command sent, in order. */
  readonly sent: string[] = [];

  constructor(private readonly table: ReadonlyMap<string, string>) {}

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    const reply = this.table.get(cmd);
    if (reply === undefined) throw new Error(`unexpected command: ${cmd}`);
    return reply;
  };

  close = async (): Promise<void> => {
    this.closed += 1;
  };
}

describe('createScanStore', () => {
  it('finishes with the scan result and closes the link once', async () => {
    const link = new FakeLink(carReplies());
    const store = createScanStore(async (): Promise<ClosableLink> => link, GENERIC);

    await store.getState().run();

    expect(store.getState().status).toBe('done');
    expect(store.getState().result?.ecus).toEqual(['7E8']);
    expect(store.getState().error).toBeNull();
    expect(link.closed).toBe(1);
  });

  it('keeps the message when the dongle does not open', async () => {
    let calls = 0;
    const store = createScanStore(async (): Promise<ClosableLink> => {
      calls += 1;
      throw new Error('no dongle');
    }, GENERIC);

    await store.getState().run();

    expect(calls).toBe(1);
    expect(store.getState().status).toBe('error');
    expect(store.getState().error).toEqual({ code: 'unknown', detail: 'no dongle' });
  });

  it('fails with the discovery error and still closes the link', async () => {
    const table = new Map<string, string>([
      ...['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1'].map(
        (cmd: string): [string, string] => [cmd, 'OK\r\r'],
      ),
      ['0100', 'NO DATA\r\r'],
    ]);
    const link = new FakeLink(table);
    const store = createScanStore(async (): Promise<ClosableLink> => link, GENERIC);

    await store.getState().run();

    expect(store.getState().status).toBe('error');
    expect(store.getState().error).toEqual({ code: 'no-ecu' });
    expect(link.closed).toBe(1);
  });

  it('does not connect again while a scan runs', async () => {
    let calls = 0;
    let release: (link: ClosableLink) => void = (): void => undefined;
    const opened = new Promise<ClosableLink>((resolve: (link: ClosableLink) => void): void => {
      release = resolve;
    });
    const link = new FakeLink(carReplies());
    const store = createScanStore((): Promise<ClosableLink> => {
      calls += 1;
      return opened;
    }, GENERIC);

    const first = store.getState().run();
    const second = store.getState().run();
    expect(calls).toBe(1);

    release(link);
    await Promise.all([first, second]);

    expect(calls).toBe(1);
    expect(store.getState().status).toBe('done');
    expect(link.closed).toBe(1);
  });

  it('uses the latest active profile on each scan when given a profile loader', async () => {
    const gp5Replies = new Map<string, string>([
      ...['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP7', 'ATAT1', 'ATSHDB33F1'].map(
        (cmd: string): [string, string] => [cmd, 'OK\r\r'],
      ),
      ['0100', '18DAF10E06410088180000\r\r'],
      ['0101', '18DAF10E06410100070000\r\r'],
      ['03', '18DAF10E024300\r\r'],
      ['07', '18DAF10E024700\r\r'],
      ['0A', '18DAF10E024A00\r\r'],
      ['020200', 'NO DATA\r\r'],
      ['0600', 'NO DATA\r\r'],
      ['0900', 'NO DATA\r\r'],
      ['0105', '18DAF10E03410561\r\r'],
    ]);
    let active: VehicleProfile = GENERIC;
    const links: FakeLink[] = [];
    const store = createScanStore(
      async (): Promise<ClosableLink> => {
        const link = new FakeLink(active.id === 'generic' ? carReplies() : gp5Replies);
        links.push(link);
        return link;
      },
      async (): Promise<VehicleProfile> => active,
    );

    await store.getState().run();
    expect(store.getState().status).toBe('done');
    expect(store.getState().result?.ecus).toEqual(['7E8']);
    expect(links[0]?.sent).toContain('ATSP0');
    expect(links[0]?.sent).not.toContain('ATSHDB33F1');

    active = GP5;
    await store.getState().run();
    expect(store.getState().status).toBe('done');
    expect(store.getState().result?.ecus).toEqual(['0E']);
    expect(links[1]?.sent).toContain('ATSP7');
    expect(links[1]?.sent).toContain('ATSHDB33F1');
  });

  it('loads and clears a demo scan without touching BLE, and never clears a real scan', async () => {
    let connects = 0;
    const store = createScanStore(async (): Promise<ClosableLink> => {
      connects += 1;
      return new FakeLink(carReplies());
    }, GENERIC);

    store.getState().loadDemo(buildDemoScan(GENERIC));
    expect(connects).toBe(0);
    expect(store.getState().status).toBe('done');
    expect(store.getState().isDemo).toBe(true);
    expect(store.getState().result).not.toBeNull();

    store.getState().clearDemo();
    expect(store.getState().status).toBe('idle');
    expect(store.getState().isDemo).toBe(false);
    expect(store.getState().result).toBeNull();

    // Real scan sets isDemo=false and clearDemo does not erase it.
    await store.getState().run();
    expect(connects).toBe(1);
    expect(store.getState().isDemo).toBe(false);
    store.getState().clearDemo();
    expect(store.getState().status).toBe('done');
    expect(store.getState().result?.ecus).toEqual(['7E8']);
  });
});
