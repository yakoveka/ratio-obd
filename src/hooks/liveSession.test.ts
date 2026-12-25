/**
 * The live session store against the logged run: values per ECU, status changes, reconnects and errors.
 */

import { loadRawLog, loadReadings, loadSupported } from '../../test/fixtures';
import { openNodeDb } from '../../test/nodeSqlite';
import { RU } from '../core/i18n/ru';
import { readDiagnostics } from '../core/obd/diagnostics';
import type { Fault } from '../core/obd/fault';
import { LinkLost, preferredEcus } from '../core/obd/session';
import type { ClosableLink } from '../core/obd/session';
import { GENERIC, type VehicleProfile } from '../core/vehicles/generic';
import { GP5 } from '../core/vehicles/gp5';
import { migrate, type SqlDb } from '../services/storage/Database';
import { createLiveSession } from './liveSession';
import type { LiveStatus } from './liveSession';

const RUN = 'sample-drive';

const log = loadRawLog(`${RUN}/head.raw.log`);
const csv = loadReadings(`${RUN}/head.readings.csv`);
const supportedJson = loadSupported(`${RUN}/supported.json`);

/** Each command's last reply in the log: later exchanges overwrite earlier ones. */
const replies = new Map<string, string>();
for (const exchange of log.exchanges) {
  if (exchange.reply !== null) replies.set(exchange.command, exchange.reply);
}

/** Exchanges before the first `010C0D`: init, discovery and the diagnostics. */
const beforeProbe = log.exchanges.findIndex((e) => e.command === '010C0D');

const supported = new Map<string, Set<number>>(
  Object.entries(supportedJson).map(([ecu, pids]): [string, Set<number>] => [
    ecu,
    new Set(pids.map((pid: string): number => parseInt(pid, 16))),
  ]),
);

/** How a {@link ReplayLink} dies. */
const STALL: Fault = { code: 'no-reply', cmd: '010C', seconds: 5 };

class ReplayLink implements ClosableLink {
  /** Every command sent, in order. */
  readonly sent: string[] = [];
  closed = false;

  constructor(
    private readonly table: ReadonlyMap<string, string>,
    private readonly failAfter: number | null = null,
  ) {}

  send = async (cmd: string): Promise<string> => {
    this.sent.push(cmd);
    if (this.failAfter !== null && this.sent.length >= this.failAfter) throw new LinkLost(STALL);
    const reply = this.table.get(cmd);
    if (reply === undefined) throw new Error(`unexpected command: ${cmd}`);
    return reply;
  };

  close = async (): Promise<void> => {
    this.closed = true;
  };
}

const waitFor = async (cond: () => boolean): Promise<void> => {
  for (let i = 0; i < 2000; i += 1) {
    if (cond()) return;
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0);
    });
  }
  throw new Error('condition not met within 2000 turns');
};

/** A millisecond clock that moves 1 s per call, so every row flushes and `liveAfterMs` is positive. */
const countingClock = (): (() => number) => {
  let t = 0;
  return (): number => {
    t += 1000;
    return t;
  };
};

describe('createLiveSession', () => {
  it('keeps the latest value per ECU and PID', async () => {
    const store = createLiveSession(async () => new ReplayLink(replies), GP5, {
      retryMs: 0,
      now: countingClock(),
    });
    const run = store.getState().start();
    await waitFor(() =>
      csv.every((row) =>
        store.getState().ecus.some(
          (ecu) => ecu.ecu === row.ecu && ecu.values.some((v) => v.pid === parseInt(row.pid, 16)),
        ),
      ),
    );
    store.getState().stop();
    await run;

    const state = store.getState();
    expect(state.status).toBe('stopped');
    expect(state.ecus.map((e) => e.ecu)).toEqual(preferredEcus(supported, GP5));
    for (const ecu of state.ecus) {
      expect({ ecu: ecu.ecu, supported: ecu.supported }).toEqual({
        ecu: ecu.ecu,
        supported: supportedJson[ecu.ecu]?.length,
      });
      const pids = ecu.values.map((v) => v.pid);
      expect(pids).toEqual([...pids].sort((a: number, b: number): number => a - b));
    }

    const latest = new Map<string, (typeof csv)[number]>();
    for (const row of csv) latest.set(`${row.ecu}/${row.pid}`, row);
    for (const row of latest.values()) {
      const value = state.ecus
        .find((ecu) => ecu.ecu === row.ecu)
        ?.values.find((v) => v.pid === parseInt(row.pid, 16));
      if (value === undefined) throw new Error(`no value for ${row.ecu} ${row.pid}`);
      expect({ pid: row.pid, name: value.name, unit: value.unit }).toEqual({
        pid: row.pid,
        name: row.name,
        unit: row.unit,
      });
      expect(value.value).toBeCloseTo(row.value, 3);
    }

    expect(state.liveAfterMs).toBeGreaterThan(0);
    expect(state.rpmHz).not.toBeNull();
    expect(state.maxGapS).not.toBeNull();
  });

  it('is live with no reconnects once the session starts', async () => {
    const store = createLiveSession(async () => new ReplayLink(replies), GP5, {
      retryMs: 0,
      now: countingClock(),
    });
    const run = store.getState().start();
    await waitFor(() => store.getState().status === 'live');
    expect(store.getState().status).toBe('live');
    expect(store.getState().reconnects).toBe(0);
    store.getState().stop();
    await run;
  });

  it('reconnects after the link is lost mid-poll', async () => {
    const first = new ReplayLink(replies, beforeProbe + 3);
    const second = new ReplayLink(replies);
    const links = [first, second];
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      const link = links[calls];
      calls += 1;
      if (link === undefined) throw new Error('no more links');
      return link;
    };
    const store = createLiveSession(connect, GP5, { retryMs: 0, now: countingClock() });
    const statuses: LiveStatus[] = [];
    store.subscribe((s) => statuses.push(s.status));

    const run = store.getState().start();
    await waitFor(() => store.getState().reconnects === 1 && store.getState().status === 'live');
    expect(store.getState().lastEvent).toEqual(STALL);
    const firstLive = statuses.indexOf('live');
    expect(firstLive).toBeGreaterThanOrEqual(0);
    expect(statuses.slice(firstLive + 1)).toContain('reconnecting');
    expect(first.closed).toBe(true);
    expect(second.sent).not.toContain('0100');
    expect(calls).toBe(2);
    store.getState().stop();
    await run;
  });

  it('keeps a passed probe when the probe after a reconnect gets NO DATA', async () => {
    // The car was switched off and on: the dongle reconnects while the ECU is still waking up.
    const waking = new Map(replies);
    waking.set('010C0D', 'NO DATA\r\r');
    waking.set('010C1', 'NO DATA\r\r');
    const first = new ReplayLink(replies, beforeProbe + 10);
    const second = new ReplayLink(waking);
    const links = [first, second];
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      const link = links[calls];
      calls += 1;
      if (link === undefined) throw new Error('no more links');
      return link;
    };
    const store = createLiveSession(connect, GP5, { retryMs: 0, now: countingClock() });

    const run = store.getState().start();
    await waitFor(() => second.sent.includes('010C0D1'));
    store.getState().stop();
    await run;

    expect(second.sent).toContain('010C1');
    expect(second.sent).not.toContain('010C');
  });

  it('reports an error when the first connect fails', async () => {
    const connect = async (): Promise<ClosableLink> => {
      throw new LinkLost('connect failed: no device');
    };
    const store = createLiveSession(connect, GP5, { retryMs: 0, now: countingClock() });

    await store.getState().start();

    expect(store.getState().status).toBe('error');
    expect(store.getState().lastEvent).toEqual({ code: 'unknown', detail: 'connect failed: no device' });
    expect(store.getState().reconnects).toBe(0);
  });

  it('reports an error when no ECU answers discovery', async () => {
    const noData = new Map(replies);
    noData.set('0100', 'NO DATA\r\r');
    const store = createLiveSession(async () => new ReplayLink(noData), GP5, {
      retryMs: 0,
      now: countingClock(),
    });

    await store.getState().start();

    expect(store.getState().status).toBe('error');
    expect(store.getState().lastEvent).toEqual({ code: 'no-ecu' });
  });

  it('ignores start while a session is running', async () => {
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      return new ReplayLink(replies);
    };
    const store = createLiveSession(connect, GP5, { retryMs: 0, now: countingClock() });

    const run = store.getState().start();
    const again = store.getState().start();
    await waitFor(() => store.getState().status === 'live');
    expect(calls).toBe(1);
    store.getState().stop();
    await Promise.all([run, again]);
  });

  it('cancels an active BLE scan immediately when stop is called', async () => {
    let aborted = false;
    const connect = async (signal?: AbortSignal): Promise<ClosableLink> =>
      new Promise<ClosableLink>((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => {
            aborted = true;
            reject(new LinkLost({ code: 'closed' }));
          },
          { once: true },
        );
      });
    const store = createLiveSession(connect, GP5, { retryMs: 0, now: countingClock() });

    const run = store.getState().start();
    await waitFor(() => store.getState().status === 'connecting');
    store.getState().stop();
    await run;

    expect(aborted).toBe(true);
    expect(store.getState().status).toBe('stopped');
    expect(store.getState().lastEvent).toBeNull();
  });

  it('resolves the active profile on each start when given a profile loader', async () => {
    const genericTable = new Map<string, string>([
      ...['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATSP0', 'ATAT1'].map(
        (cmd: string): [string, string] => [cmd, 'OK\r\r'],
      ),
      ['0100', '7E806410088180000\r\r'],
      ['010C0D', 'NO DATA\r\r'],
      ['010C1', 'NO DATA\r\r'],
      ['010C', '7E804410C1AF8\r\r'],
      ['010D', '7E803410D28\r\r'],
      ['0105', '7E803410561\r\r'],
    ]);
    let active: VehicleProfile = GENERIC;
    const links: ReplayLink[] = [];
    const store = createLiveSession(
      async (): Promise<ClosableLink> => {
        const link = new ReplayLink(active.id === 'generic' ? genericTable : replies);
        links.push(link);
        return link;
      },
      async (): Promise<VehicleProfile> => active,
      { retryMs: 0, now: countingClock() },
    );

    const first = store.getState().start();
    await waitFor(() => store.getState().status === 'live');
    store.getState().stop();
    await first;

    expect(links[0]?.sent).toContain('ATSP0');
    expect(links[0]?.sent).not.toContain('ATSP7');
    expect(links[0]?.sent).not.toContain('ATSHDB33F1');

    active = GP5;
    const second = store.getState().start();
    await waitFor(() => store.getState().status === 'live');
    store.getState().stop();
    await second;

    expect(links[1]?.sent).toContain('ATSP7');
    expect(links[1]?.sent).toContain('ATSHDB33F1');
  });
});

describe('trip recording', () => {
  /** The `trips` row as the database stores it. */
  interface TripRow {
    id: string;
    started_at: string;
    ended_at: string | null;
    supported: string | null;
    diagnostics: string | null;
  }

  const rawLines = async (db: SqlDb): Promise<string[]> =>
    (await db.getAllAsync<{ line: string }>('SELECT line FROM raw_log ORDER BY seq')).map(
      (r: { line: string }): string => r.line,
    );

  const tripRows = async (db: SqlDb): Promise<TripRow[]> => db.getAllAsync<TripRow>('SELECT * FROM trips');

  it('records one trip across a link drop', async () => {
    const db = openNodeDb();
    await migrate(db);
    const first = new ReplayLink(replies, beforeProbe + 20);
    const second = new ReplayLink(replies);
    const links = [first, second];
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      const link = links[calls];
      calls += 1;
      if (link === undefined) throw new Error('no more links');
      return link;
    };
    const store = createLiveSession(connect, GP5, {
      retryMs: 0,
      now: countingClock(),
      trips: async () => db,
      newId: () => 'trip-1',
    });

    const run = store.getState().start();
    await waitFor(() => store.getState().reconnects === 1 && store.getState().status === 'live');
    await waitFor(() => second.sent.length > 10);
    store.getState().stop();
    await run;

    const trips = await tripRows(db);
    expect(trips).toHaveLength(1);
    expect(trips[0]?.id).toBe('trip-1');
    expect(trips[0]?.ended_at).not.toBeNull();
    expect((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM readings'))?.n ?? 0).toBeGreaterThan(0);
    const lines = await rawLines(db);
    // The screen gets the code to word in its own language; the log keeps the English line.
    expect(store.getState().lastEvent).toEqual(STALL);
    expect(RU.fault(STALL)).toBe('нет ответа на 010C за 5 с');
    expect(
      lines.filter((line: string): boolean => / !! link lost: no reply to 010C within 5 s$/.test(line)),
    ).toHaveLength(1);
    expect(
      lines.filter((line: string): boolean => / !! probe multi-pid ok, response-count ok$/.test(line)).length,
    ).toBeGreaterThanOrEqual(2);
    expect(store.getState().tripId).toBeNull();
  });

  it('keeps one trip when the link drops while diagnostics are read', async () => {
    const db = openNodeDb();
    await migrate(db);
    const first = new ReplayLink(replies, log.exchanges.findIndex((e) => e.command === '03') + 1);
    const second = new ReplayLink(replies);
    const links = [first, second];
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      const link = links[calls];
      calls += 1;
      if (link === undefined) throw new Error('no more links');
      return link;
    };
    let ids = 0;
    const store = createLiveSession(connect, GP5, {
      retryMs: 0,
      now: countingClock(),
      trips: async () => db,
      newId: () => `trip-${(ids += 1)}`,
    });

    const run = store.getState().start();
    await waitFor(() => store.getState().reconnects === 1 && second.sent.length > beforeProbe + 10);
    store.getState().stop();
    await run;

    const trips = await tripRows(db);
    expect(trips.map((t) => t.id)).toEqual(['trip-1']);
    expect(trips[0]?.ended_at).not.toBeNull();
    expect(trips[0]?.diagnostics).not.toBeNull();
    expect((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM readings'))?.n ?? 0).toBeGreaterThan(0);
    expect((await rawLines(db)).filter((line: string): boolean => / !! link lost: /.test(line))).toHaveLength(1);
  });

  it('records the session start like the logger', async () => {
    const db = openNodeDb();
    await migrate(db);
    const link = new ReplayLink(replies);
    const store = createLiveSession(async () => link, GP5, {
      retryMs: 0,
      now: countingClock(),
      trips: async () => db,
      newId: () => 'trip-1',
    });

    const run = store.getState().start();
    await waitFor(() => store.getState().tripId === 'trip-1' && link.sent.length > beforeProbe + 10);
    store.getState().stop();
    await run;

    const commands = (await rawLines(db))
      .map((line: string): string[] => line.split(' '))
      .filter((parts: string[]): boolean => parts[1] === '>>')
      .map((parts: string[]): string => parts.slice(2).join(' '));
    expect(commands.slice(0, beforeProbe)).toEqual(log.exchanges.slice(0, beforeProbe).map((e) => e.command));

    const trips = await tripRows(db);
    expect(trips).toHaveLength(1);
    const [trip] = trips;
    if (trip === undefined) throw new Error('the trip row is missing');
    expect(trip.started_at).toBe(new Date(1000).toISOString());
    if (trip.supported === null) throw new Error('supported is null');
    expect(JSON.parse(trip.supported)).toEqual(supportedJson);
    expect(trip.diagnostics).toBe(JSON.stringify(await readDiagnostics(new ReplayLink(replies), supported)));
  });

  it('ends the trip when no reading arrives for tripIdleMs', async () => {
    const db = openNodeDb();
    await migrate(db);
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      if (calls === 1) return new ReplayLink(replies, beforeProbe + 20);
      throw new LinkLost('connect failed: no device');
    };
    const store = createLiveSession(connect, GP5, {
      retryMs: 0,
      now: Date.now,
      tripIdleMs: 50,
      trips: async () => db,
      newId: () => 'trip-1',
    });

    await store.getState().start();

    expect(store.getState().status).toBe('stopped');
    expect(store.getState().lastEvent).toEqual({ code: 'trip-idle', seconds: 0 });
    const trips = await tripRows(db);
    expect(trips).toHaveLength(1);
    expect(trips[0]?.ended_at).not.toBeNull();
  });

  it('ends an idle trip at its last reading, not when the idle check runs', async () => {
    const db = openNodeDb();
    await migrate(db);
    // The phone was locked after parking: timers stopped, and the idle check ran ten minutes late.
    let skewMs = 0;
    let calls = 0;
    const connect = async (): Promise<ClosableLink> => {
      calls += 1;
      if (calls === 1) return new ReplayLink(replies, beforeProbe + 20);
      skewMs = 600_000;
      throw new LinkLost('connect failed: no device');
    };
    const store = createLiveSession(connect, GP5, {
      retryMs: 0,
      now: (): number => Date.now() + skewMs,
      tripIdleMs: 50,
      trips: async () => db,
      newId: () => 'trip-1',
    });

    await store.getState().start();

    const [trip] = await tripRows(db);
    const last = await db.getFirstAsync<{ t: number }>('SELECT max(t) AS t FROM readings');
    if (trip?.ended_at == null || last === null) throw new Error('no ended trip with readings');
    expect(Math.abs(Date.parse(trip.ended_at) - last.t * 1000)).toBeLessThan(1000);
  });

  it('opens no trip when no ECU answers discovery', async () => {
    const db = openNodeDb();
    await migrate(db);
    const noData = new Map(replies);
    noData.set('0100', 'NO DATA\r\r');
    const store = createLiveSession(async () => new ReplayLink(noData), GP5, {
      retryMs: 0,
      now: countingClock(),
      trips: async () => db,
      newId: () => 'trip-1',
    });

    await store.getState().start();

    expect(store.getState().status).toBe('error');
    expect((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM trips'))?.n).toBe(0);
  });

  it('opens no trip when Disconnect is pressed before discovery ends', async () => {
    const db = openNodeDb();
    await migrate(db);
    const link = new ReplayLink(replies);
    const store = createLiveSession(
      async () => ({
        send: async (cmd: string): Promise<string> => {
          if (cmd === '0100') store.getState().stop();
          return link.send(cmd);
        },
        close: link.close,
      }),
      GP5,
      { retryMs: 0, now: countingClock(), trips: async () => db, newId: () => 'trip-1' },
    );

    await store.getState().start();

    expect(store.getState().status).toBe('stopped');
    expect((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM trips'))?.n).toBe(0);
    expect(link.sent).not.toContain('0101');
  });
});
