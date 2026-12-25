/**
 * Session start: ELM init per vehicle profile, supported-PID discovery, ECU preference and the probes.
 *
 * Port of `INIT_COMMANDS`, `init_elm`, `discover_supported`, `probe` and the start-up order of `run` from
 * `tools/obd-logger/src/obd_logger/session.py`: init, discovery once, optional hook, probes, then polling.
 * The logger's GP5 constants (`ATSP7`, `ATSHDB33F1`, ECU order 0E → 05) come from the {@link VehicleProfile} here.
 */

import { ElmError, parseMode01, parseReply, splitMode01 } from '../elm/parser';
import type { VehicleProfile } from '../vehicles/generic';
import { FaultError, type Fault } from './fault';
import { PID_SIZES, parseSupported } from './pids';

/** The transport seen by core: send one command (no terminator), get the raw reply up to the `>` prompt. Mirrors `session.py` `Link`. */
export interface Link {
  send: (cmd: string) => Promise<string>;
}

/** The ELM init sequence for `profile`, ending with its broadcast header when it has one. */
export const initCommands = (profile: VehicleProfile): string[] => {
  const commands = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', `ATSP${profile.protocol}`, 'ATAT1'];
  if (profile.broadcastHeader !== null) commands.push(profile.broadcastHeader);
  return commands;
};

/**
 * Walks the `0100`/`0120`/… chain while any ECU reports the next range; returns supported PIDs per ECU that answered
 * (`'?'` for a headerless reply). Needs no profile. Raises `ElmError` on dongle/bus errors, like the logger.
 */
export const discoverSupported = async (link: Link): Promise<Map<string, Set<number>>> => {
  const supported = new Map<string, Set<number>>();
  for (let base = 0x00; base <= 0xe0; base += 0x20) {
    const command = `01${base.toString(16).toUpperCase().padStart(2, '0')}`;
    const answers = parseMode01(await link.send(command), base);
    if (answers.length === 0) break;
    for (const answer of answers) {
      const ecu = answer.ecu ?? '?';
      const pids = supported.get(ecu) ?? new Set<number>();
      for (const pid of parseSupported(base, answer.data)) pids.add(pid);
      supported.set(ecu, pids);
    }
    if (![...supported.values()].some((pids: Set<number>): boolean => pids.has(base + 0x20))) break;
  }
  return supported;
};

/**
 * ECUs that answered, most preferred first: the profile's ECUs in profile order, then the rest by number of
 * supported PIDs (descending), ties by address.
 */
export const preferredEcus = (
  supported: ReadonlyMap<string, ReadonlySet<number>>,
  profile: VehicleProfile,
): string[] => {
  const listed = profile.ecus.map((e): string => e.address).filter((address: string): boolean => supported.has(address));
  const rest = [...supported.keys()]
    .filter((address: string): boolean => !listed.includes(address))
    .sort(
      (a: string, b: string): number =>
        (supported.get(b)?.size ?? 0) - (supported.get(a)?.size ?? 0) || a.localeCompare(b),
    );
  return [...listed, ...rest];
};

/** What the probes found on one ECU. */
export interface ProbeResult {
  /** `010C0D` returned RPM and speed in one reply. */
  multiOk: boolean;
  /** `010C1` (response-count suffix) was answered. */
  countOk: boolean;
}

/**
 * Probes `ecu` for a two-PID request and a response-count suffix. Port of `session.py` `probe`. Sends the ECU's
 * physical header first when the profile lists one; otherwise stays on the current (functional) header and only
 * `ecu`'s answer counts. A dongle or bus error fails that probe; a failed header command throws.
 */
export const probe = async (link: Link, ecu: string, profile: VehicleProfile): Promise<ProbeResult> => {
  const header = profile.ecus.find((e): boolean => e.address === ecu)?.header ?? null;
  if (header !== null) await link.send(header);
  let multiOk = false;
  try {
    const payload = parseReply(await link.send('010C0D'), 1).get(ecu);
    const pids = payload === undefined ? [] : splitMode01(payload, PID_SIZES).map((p): number => p.pid);
    multiOk = pids.includes(0x0c) && pids.includes(0x0d);
  } catch (e: unknown) {
    if (!(e instanceof ElmError)) throw e;
  }
  let countOk = false;
  try {
    countOk = parseMode01(await link.send('010C1'), 0x0c).some((a): boolean => a.ecu === ecu);
  } catch (e: unknown) {
    if (!(e instanceof ElmError)) throw e;
  }
  return { multiOk, countOk };
};

/** The raw-log note the logger writes after the probes, without the timestamp and `!!`. */
export const probeNote = ({ multiOk, countOk }: ProbeResult): string =>
  `probe multi-pid ${multiOk ? 'ok' : 'failed'}, response-count ${countOk ? 'ok' : 'failed'}`;

/** A started session: what was discovered and probed. */
export interface SessionStart extends ProbeResult {
  supported: Map<string, Set<number>>;
  /** The probed ECU (most preferred), or `null` when no ECU answered discovery. */
  ecu: string | null;
}

/**
 * Starts a session on a fresh link, as `session.py` `run` does before polling: ELM init (with the profile's
 * broadcast header), supported-PID discovery only when `known` is `null` (a reconnect keeps the first discovery),
 * then `onDiscovered` (e.g. diagnostics) on that first discovery only, then the probes on the most preferred ECU.
 * With no ECU both probes count as failed. Leaves the link on the probed ECU's physical header when it has one.
 */
export const startSession = async (
  link: Link,
  profile: VehicleProfile,
  known: Map<string, Set<number>> | null,
  onDiscovered: ((link: Link, supported: Map<string, Set<number>>) => Promise<void>) | null = null,
): Promise<SessionStart> => {
  for (const cmd of initCommands(profile)) await link.send(cmd);
  let supported = known;
  if (supported === null) {
    supported = await discoverSupported(link);
    if (onDiscovered !== null) await onDiscovered(link, supported);
  }
  const ecu = preferredEcus(supported, profile)[0] ?? null;
  const result = ecu === null ? { multiOk: false, countOk: false } : await probe(link, ecu, profile);
  return { supported, ecu, ...result };
};

/** The link stopped answering or disconnected; the session should reconnect. Mirrors `session.py` `LinkLost`. */
export class LinkLost extends FaultError {
  /** @param reason - The fault, or the text of an error the app has no code for. */
  constructor(reason: Fault | string) {
    super(typeof reason === 'string' ? { code: 'unknown', detail: reason } : reason);
    this.name = 'LinkLost';
  }
}

/** A link that can be closed; what a connector opens. */
export interface ClosableLink extends Link {
  close: () => Promise<void>;
}

/** Options for {@link runWithReconnect}. */
export interface ReconnectOptions {
  /** Pause between a lost link and the next connect, ms. The logger uses 3 s. */
  retryMs?: number;
  /** Aborting ends the loop at the next connect or during the pause; the running session must watch it itself. */
  signal?: AbortSignal;
  /** Called with each {@link LinkLost} before the pause (e.g. to write `!! link lost` to the raw log). */
  onLinkLost?: (error: LinkLost) => void;
}

const pause = (ms: number, signal: AbortSignal | undefined): Promise<void> =>
  new Promise<void>((resolve: () => void): void => {
    const done = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, signal?.aborted === true ? 0 : ms);
    signal?.addEventListener('abort', done);
  });

/**
 * Opens a link and runs `session` on it; on {@link LinkLost} waits `retryMs` and does it again, until `session`
 * returns or `signal` aborts. Port of the retry loop in `session.py` `run`: a failure of the very first connect is
 * rethrown (nothing to resume); later losses are retried forever. State that must survive a reconnect (the supported
 * PID set, the trip) lives in the caller's closure. Other errors close the link and propagate.
 */
export const runWithReconnect = async (
  connect: (signal?: AbortSignal) => Promise<ClosableLink>,
  session: (link: Link) => Promise<void>,
  { retryMs = 3000, signal, onLinkLost }: ReconnectOptions = {},
): Promise<void> => {
  let connectedOnce = false;
  // A function, not an inline check: TypeScript would keep the loop condition's narrowing across `await connect()`.
  const aborted = (): boolean => signal?.aborted === true;
  while (!aborted()) {
    let link: ClosableLink | null = null;
    try {
      link = await connect(signal);
      if (aborted()) return;
      connectedOnce = true;
      await session(link);
      return;
    } catch (e: unknown) {
      if (aborted()) return;
      if (!(e instanceof LinkLost) || !connectedOnce) throw e;
      onLinkLost?.(e);
    } finally {
      await link?.close();
    }
    await pause(retryMs, signal);
  }
};
