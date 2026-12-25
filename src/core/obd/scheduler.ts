/**
 * Polling: the fast/medium/slow PID scheduler and the header-switching poll loop.
 *
 * Port of `target_ecu`, `class Scheduler` and `poll` from `tools/obd-logger/src/obd_logger/session.py`: the fast tier
 * every cycle, the rest round-robin, grouped into one Mode 01 request when the probes allow it and the PIDs share an
 * ECU. The logger's hard-coded ECU order (`"0E", "05"`) comes from the profile's {@link preferredEcus}.
 */

import { ElmError, parseReply } from '../elm/parser';
import type { VehicleProfile } from '../vehicles/generic';
import { decodeMode01, PIDS, type Reading } from './pids';
import { preferredEcus, type Link, type ProbeResult } from './session';

/** One request of a cycle: the PIDs to ask `ecu` for in one Mode 01 command. */
export interface PollRequest {
  ecu: string;
  pids: number[];
}

/** A decoded reading with the time its reply arrived (Unix epoch seconds, UTC). */
export interface Row extends Reading {
  t: number;
}

const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0');

const ascending = (a: number, b: number): number => a - b;

/**
 * The most preferred ECU that supports `pid`, or `null` when none does. A profile that lists ECUs polls only those:
 * an unlisted ECU has no physical header, so its request would go out on the previous ECU's header.
 */
export const targetEcu = (
  pid: number,
  supported: ReadonlyMap<string, ReadonlySet<number>>,
  profile: VehicleProfile,
): string | null =>
  preferredEcus(supported, profile)
    .filter((ecu: string): boolean => profile.ecus.length === 0 || profile.ecus.some((e): boolean => e.address === ecu))
    .find((ecu: string): boolean => supported.get(ecu)?.has(pid) === true) ?? null;

/** Fast PIDs every cycle (grouped into one request when possible), medium/slow ones round-robin. */
export class Scheduler {
  private readonly multiOk: boolean;
  private readonly targets: Map<number, string>;
  private readonly fast: number[];
  private readonly medium: number[];
  private readonly slow: number[];
  private nextMedium = 0;
  private nextSlow = 0;

  constructor(
    supported: ReadonlyMap<string, ReadonlySet<number>>,
    profile: VehicleProfile,
    multiOk: boolean,
  ) {
    this.multiOk = multiOk;
    const targets = new Map<number, string>();
    const wanted: number[] = [];
    for (const code of [...PIDS.keys()].sort(ascending)) {
      const ecu = targetEcu(code, supported, profile);
      if (ecu === null) continue;
      targets.set(code, ecu);
      wanted.push(code);
    }
    this.targets = targets;
    const tier = (period: number): number[] =>
      wanted.filter((code: number): boolean => PIDS.get(code)?.period === period);
    this.fast = tier(1);
    this.medium = tier(3);
    this.slow = tier(10);
  }

  /** Every PID this scheduler will poll, tier by tier. */
  get wanted(): number[] {
    return [...this.fast, ...this.medium, ...this.slow];
  }

  /** This cycle's requests: the fast tier first, then one medium and one slow PID. */
  nextCycle(): PollRequest[] {
    const requests: PollRequest[] = [];
    if (this.fast.length > 0) {
      const ecus = new Set(this.fast.map((code: number): string | undefined => this.targets.get(code)));
      const [only] = [...ecus];
      if (this.multiOk && ecus.size === 1 && only !== undefined) {
        requests.push({ ecu: only, pids: [...this.fast] });
      } else {
        for (const code of this.fast) requests.push(...this.request(code));
      }
    }
    if (this.medium.length > 0) {
      const code = this.medium[this.nextMedium % this.medium.length];
      this.nextMedium += 1;
      if (code !== undefined) requests.push(...this.request(code));
    }
    if (this.slow.length > 0) {
      const code = this.slow[this.nextSlow % this.slow.length];
      this.nextSlow += 1;
      if (code !== undefined) requests.push(...this.request(code));
    }
    return requests;
  }

  private request(code: number): PollRequest[] {
    const ecu = this.targets.get(code);
    return ecu === undefined ? [] : [{ ecu, pids: [code] }];
  }
}

/** Options for {@link poll}. */
export interface PollOptions extends ProbeResult {
  /** Aborting stops the loop before the next cycle. */
  signal?: AbortSignal;
  /** Stop after this many cycles; omitted = until aborted. */
  cycles?: number;
  /** Timestamp source, Unix epoch seconds. Defaults to `Date.now() / 1000`. */
  clock?: () => number;
}

/**
 * Polls the scheduler's tiers, switching physical headers only when the target ECU changes, and reports every decoded
 * value with one timestamp per reply. Port of `session.py` `poll`; `cycles` omitted runs until `signal` aborts.
 */
export const poll = async (
  link: Link,
  supported: ReadonlyMap<string, ReadonlySet<number>>,
  profile: VehicleProfile,
  onRow: (row: Row) => void,
  options: PollOptions,
): Promise<void> => {
  const { multiOk, countOk, signal, cycles, clock = (): number => Date.now() / 1000 } = options;
  const scheduler = new Scheduler(supported, profile, multiOk);
  let header: string | null = null;
  let done = 0;

  while (scheduler.wanted.length > 0 && signal?.aborted !== true && (cycles === undefined || done < cycles)) {
    const requests = scheduler
      .nextCycle()
      .sort((a: PollRequest, b: PollRequest): number => Number(a.ecu !== header) - Number(b.ecu !== header));
    for (const request of requests) {
      const headerCommand = profile.ecus.find((e): boolean => e.address === request.ecu)?.header ?? null;
      if (headerCommand !== null && request.ecu !== header) {
        try {
          await link.send(headerCommand);
        } catch (e: unknown) {
          if (e instanceof ElmError) continue;
          throw e;
        }
        header = request.ecu;
      }
      let reply: string;
      try {
        reply = await link.send(`01${request.pids.map(hex2).join('')}${countOk ? '1' : ''}`);
      } catch (e: unknown) {
        if (e instanceof ElmError) continue;
        throw e;
      }
      let payload: Uint8Array | undefined;
      try {
        payload = parseReply(reply, 1).get(request.ecu);
      } catch (e: unknown) {
        if (!(e instanceof ElmError)) throw e;
        continue;
      }
      if (payload === undefined) continue;
      const t = clock(); // one timestamp per reply, however many PIDs it carried
      for (const reading of decodeMode01(request.ecu, payload, request.pids)) onRow({ ...reading, t });
    }
    done += 1;
    // Yield to the event loop like the logger's `asyncio.sleep(0)`, so a fast-resolving link cannot starve the JS thread.
    await new Promise<void>((resolve: () => void): void => {
      setTimeout(resolve, 0);
    });
  }
};
