import { useCallback, useEffect, useState } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from '@react-navigation/native';
import { advance, type TripTimeline } from '../core/analysis/timeline';

/** How many times faster than the drive a replay runs. */
export const REPLAY_RATES = [10, 30, 60] as const;

export type ReplayRate = (typeof REPLAY_RATES)[number];

/** At most one step per this many ms: about 30 a second. */
const STEP_MS = 32;

/** Its own tag: the live session holds the screen awake under another one. */
const KEEP_AWAKE_TAG = 'replay';

export interface Replay {
  /** Seconds into the trip; `null` until the replay is first used. */
  atS: number | null;
  playing: boolean;
  rate: ReplayRate;
  /** Plays or pauses; at the end of the trip it starts over. */
  toggle: () => void;
  /** Pauses at a moment. */
  seek: (atS: number) => void;
  setRate: (rate: ReplayRate) => void;
}

/** Plays a trip's timeline against the clock. Leaving the tab pauses it. */
export const useReplay = (timeline: TripTimeline): Replay => {
  const [atS, setAtS] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<ReplayRate>(30);
  const focused = useIsFocused();
  const { durationS } = timeline;
  const ended = atS !== null && atS >= durationS;

  useEffect((): void => {
    if (ended || !focused) setPlaying(false);
  }, [ended, focused]);

  useEffect((): (() => void) | undefined => {
    if (!playing) return undefined;
    let last: number | null = null;
    let frame = requestAnimationFrame(function step(now: number): void {
      const from = last ?? now;
      if (last === null) last = now;
      if (now - from >= STEP_MS) {
        last = now;
        setAtS((at): number => advance(timeline, at ?? 0, now - from, rate));
      }
      frame = requestAnimationFrame(step);
    });
    return (): void => cancelAnimationFrame(frame);
  }, [playing, rate, timeline]);

  useEffect((): (() => void) | undefined => {
    if (!playing) return undefined;
    // Failing to hold the screen awake only lets it dim, so a rejection is dropped.
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch((): void => undefined);
    return (): void => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch((): void => undefined);
    };
  }, [playing]);

  const toggle = useCallback((): void => {
    if (!playing) setAtS((at): number => (at === null || at >= durationS ? 0 : at));
    setPlaying(!playing);
  }, [playing, durationS]);

  const seek = useCallback(
    (to: number): void => {
      setPlaying(false);
      setAtS(Math.min(Math.max(to, 0), durationS));
    },
    [durationS],
  );

  return { atS, playing, rate, toggle, seek, setRate };
};
