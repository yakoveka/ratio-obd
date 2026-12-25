/**
 * Live session store: connect, discover, probe and poll off the screen, keeping the latest value of every PID per ECU.
 * With `trips` it records each Connect as one trip (APP-15).
 *
 * The session logic of the old BLE spike screen, ported into a vanilla Zustand store so screens only read state.
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import { readDiagnostics } from '../core/obd/diagnostics';
import { errorText, FaultError, toFault, type Fault } from '../core/obd/fault';
import { recordingLink, rawLine } from '../core/obd/rawLog';
import { poll, type Row } from '../core/obd/scheduler';
import { preferredEcus, probeNote, runWithReconnect, startSession } from '../core/obd/session';
import type { ClosableLink, Link, LinkLost } from '../core/obd/session';
import type { VehicleProfile } from '../core/vehicles/generic';
import {
  createTrip,
  endTrip,
  setTripInfo,
  TripRecorder,
  type SqlDb,
} from '../services/storage/Database';

/** Where the connection is. */
export type LiveStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'stopped' | 'error';

/** The latest value of one PID from one ECU. */
export interface LiveValue {
  pid: number;
  name: string;
  value: number;
  unit: string;
}

/** One ECU: how many PIDs it supports and its latest values, sorted by PID. */
export interface LiveEcu {
  ecu: string;
  supported: number;
  values: LiveValue[];
}

export interface LiveSessionState {
  status: LiveStatus;
  /** ECUs in `preferredEcus` order, filled at the first discovery; empty before. */
  ecus: LiveEcu[];
  /** Link losses since Connect. */
  reconnects: number;
  /** Last link-lost reason or error; `null` when none. */
  lastEvent: Fault | null;
  /** Milliseconds from Connect to the first value; `null` until then. */
  liveAfterMs: number | null;
  /** RPM samples per second over the last 10 s; `null` before two RPM samples. */
  rpmHz: number | null;
  /** Largest gap between RPM samples since the link came up, seconds; `null` before two samples. */
  maxGapS: number | null;
  /** The open trip; `null` when not recording. */
  tripId: string | null;
  /** Connects and polls until {@link stop}. Never rejects: failures land in `status`/`lastEvent`. No-op while running. */
  start: () => Promise<void>;
  /** Aborts the running session; `status` becomes `stopped` once the loop ends. */
  stop: () => void;
}

export interface LiveSessionOptions {
  /** Pause before a reconnect, ms (default 3000, as the logger). */
  retryMs?: number;
  /** Millisecond clock for `liveAfterMs` and render throttling (default `Date.now`). */
  now?: () => number;
  /** The trip database; without it nothing is recorded. */
  trips?: () => Promise<SqlDb>;
  /** New trip id (a UUID on the phone). */
  newId?: () => string;
  /** A trip ends after this long with no reading, ms (default {@link TRIP_IDLE_MS}). */
  tripIdleMs?: number;
}

/** A trip ends after this long with no reading (link lost, or car off with the dongle awake). */
export const TRIP_IDLE_MS = 180_000;
const IDLE_CHECK_MS = 10_000;

/** Minimum gap between store flushes; the poll loop reports rows about 30×/s. */
export const RENDER_MS = 250;
const RATE_WINDOW_S = 10;

/** A fixed profile or a loader that resolves the currently active profile when a session starts. */
export type ProfileSource = VehicleProfile | (() => VehicleProfile | Promise<VehicleProfile>);

/**
 * A live session reading `profile` over links from `connect`, as a vanilla store.
 *
 * One store per app; {@link LiveSessionState.start} is the only way in.
 */
export const createLiveSession = (
  connect: (signal?: AbortSignal) => Promise<ClosableLink>,
  profile: ProfileSource,
  {
    retryMs = 3000,
    now = Date.now,
    trips,
    newId = (): string => {
      throw new Error('newId missing');
    },
    tripIdleMs = TRIP_IDLE_MS,
  }: LiveSessionOptions = {},
): StoreApi<LiveSessionState> =>
  createStore<LiveSessionState>()((set, get) => {
    let controller: AbortController | null = null;

    const start = async (): Promise<void> => {
      const { status } = get();
      if (status === 'connecting' || status === 'live' || status === 'reconnecting') return;

      const abort = new AbortController();
      const { signal } = abort;
      controller = abort;
      const startedAt = now();
      let supported: Map<string, Set<number>> | null = null;
      let connectedBefore = false;
      /** Latest value per ECU and PID; survives reconnects. */
      const latest = new Map<string, Map<number, LiveValue>>();
      let rows = 0;
      let lastFlush = 0;
      let rpmTimes: number[] = [];
      let rpmCount = 0;
      let rpmFirst = 0;
      let rpmLast = 0;
      let rpmMaxGap = 0;
      let db: SqlDb | null = null;
      let tripId: string | null = null;
      let recorder: TripRecorder | null = null;
      const pending: string[] = [];
      let lastActivity = now();
      let idleEnded = false;
      // A passed probe holds for the whole Connect: a probe right after ignition on gets NO DATA from an ECU still
      // waking up, and polling one PID per request would halve the RPM rate for the rest of the trip.
      let multiOk = false;
      let countOk = false;

      const onLine = (line: string): void => {
        if (recorder !== null) recorder.addRawLine(line);
        else pending.push(line);
      };

      const rpmHz = (): number | null => {
        if (rpmCount < 2) return null;
        const window = Math.min(RATE_WINDOW_S, rpmLast - rpmFirst);
        return window > 0 ? rpmTimes.length / window : 0;
      };

      /** Pushes the latest values in the store's ECU order, appending ECUs that answered but are not listed. */
      const flush = (): void => {
        lastFlush = now();
        const order = get().ecus.map((e): string => e.ecu);
        for (const ecu of latest.keys()) if (!order.includes(ecu)) order.push(ecu);
        set({
          ecus: order.map((ecu): LiveEcu => {
            const values = latest.get(ecu);
            return {
              ecu,
              supported: supported?.get(ecu)?.size ?? 0,
              values:
                values === undefined ? [] : [...values.values()].sort((a, b): number => a.pid - b.pid),
            };
          }),
          rpmHz: rpmHz(),
          maxGapS: rpmCount < 2 ? null : rpmMaxGap,
        });
      };

      const onRow = (row: Row): void => {
        lastActivity = now();
        recorder?.addRow(row);
        let values = latest.get(row.ecu);
        if (values === undefined) {
          values = new Map<number, LiveValue>();
          latest.set(row.ecu, values);
        }
        values.set(row.pid, { pid: row.pid, name: row.name, value: row.value, unit: row.unit });
        if (row.pid === 0x0c) {
          if (rpmCount === 0) rpmFirst = row.t;
          else rpmMaxGap = Math.max(rpmMaxGap, row.t - rpmLast);
          rpmLast = row.t;
          rpmCount += 1;
          rpmTimes.push(row.t);
          while ((rpmTimes[0] ?? row.t) < row.t - RATE_WINDOW_S) rpmTimes.shift();
        }
        rows += 1;
        if (rows === 1) set({ liveAfterMs: now() - startedAt });
        else if (now() - lastFlush < RENDER_MS) return;
        flush();
      };

      const discovered =
        trips === undefined
          ? null
          : async (l: Link, found: Map<string, Set<number>>): Promise<void> => {
              // Disconnect pressed during init or discovery: no trip, and no diagnostics round on a dying session.
              if (found.size === 0 || signal.aborted) return;
              // A link lost while diagnostics are read means discovery runs again: keep the trip already opened.
              if (db === null || tripId === null) {
                db = await trips();
                const id = newId();
                await createTrip(db, id, new Date(startedAt).toISOString());
                recorder = new TripRecorder(db, id, {
                  onError: (e: unknown): void => set({ lastEvent: { code: 'storage', detail: errorText(e) } }),
                });
                for (const line of pending.splice(0)) recorder.addRawLine(line);
                tripId = id;
                set({ tripId: id });
              }
              await setTripInfo(db, tripId, found, await readDiagnostics(l, found));
            };

      const session = async (link: Link, activeProfile: VehicleProfile): Promise<void> => {
        const firstDiscovery = supported === null;
        const rec = trips === undefined ? link : recordingLink(link, onLine);
        const started = await startSession(rec, activeProfile, supported, discovered);
        if (trips !== undefined) onLine(rawLine(Date.now() / 1000, '!!', probeNote(started)));
        if (firstDiscovery) {
          set({
            ecus: preferredEcus(started.supported, activeProfile).map(
              (ecu): LiveEcu => ({ ecu, supported: started.supported.get(ecu)?.size ?? 0, values: [] }),
            ),
          });
        }
        supported = started.supported;
        if (started.ecu === null) throw new FaultError({ code: 'no-ecu' });
        set({ status: 'live' });

        // The rate and the largest gap are per link, as in the logger: a reconnect starts both over.
        rpmTimes = [];
        rpmCount = 0;
        rpmFirst = 0;
        rpmLast = 0;
        rpmMaxGap = 0;

        multiOk ||= started.multiOk;
        countOk ||= started.countOk;
        await poll(rec, started.supported, activeProfile, onRow, { multiOk, countOk, signal });
      };

      set({
        status: 'connecting',
        ecus: [],
        reconnects: 0,
        lastEvent: null,
        liveAfterMs: null,
        rpmHz: null,
        maxGapS: null,
        tripId: null,
      });

      lastActivity = now();
      const idle = setInterval((): void => {
        if (now() - lastActivity < tripIdleMs) return;
        set({ lastEvent: { code: 'trip-idle', seconds: Math.round(tripIdleMs / 1000) } });
        idleEnded = true;
        abort.abort();
      }, Math.min(IDLE_CHECK_MS, tripIdleMs));

      const endRecording = async (): Promise<void> => {
        clearInterval(idle);
        if (recorder === null || db === null || tripId === null) return;
        await recorder.close();
        // An idle trip ends at its last reading: the idle check itself can run late (a locked phone stops timers).
        await endTrip(db, tripId, new Date(idleEnded ? lastActivity : now()).toISOString());
        recorder = null;
        set({ tripId: null });
      };

      try {
        const activeProfile = typeof profile === 'function' ? await profile() : profile;
        await runWithReconnect(
          async (connectSignal?: AbortSignal): Promise<ClosableLink> => {
            set({ status: connectedBefore ? 'reconnecting' : 'connecting' });
            const link = await connect(connectSignal);
            connectedBefore = true;
            return link;
          },
          (link: Link): Promise<void> => session(link, activeProfile),
          {
            retryMs,
            signal,
            onLinkLost: (e: LinkLost): void => {
              set((s) => ({ reconnects: s.reconnects + 1, lastEvent: e.fault, status: 'reconnecting' }));
              if (trips !== undefined) onLine(rawLine(Date.now() / 1000, '!!', `link lost: ${e.message}`));
            },
          },
        );
        flush();
        await endRecording();
        set({ status: 'stopped' });
      } catch (e: unknown) {
        await endRecording().catch((): undefined => undefined);
        set({ status: 'error', lastEvent: toFault(e) });
      } finally {
        if (controller === abort) controller = null;
      }
    };

    const stop = (): void => {
      controller?.abort();
    };

    return {
      status: 'idle',
      ecus: [],
      reconnects: 0,
      lastEvent: null,
      liveAfterMs: null,
      rpmHz: null,
      maxGapS: null,
      tripId: null,
      start,
      stop,
    };
  });
