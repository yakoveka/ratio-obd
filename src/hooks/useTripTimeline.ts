import { useEffect, useState } from 'react';
import type { TripTimeline } from '../core/analysis/timeline';
import type { SqlDb } from '../services/storage/Database';
import { loadTimeline } from '../services/storage/timeline';
import { getTripDb } from './useLiveSession';
import { useVehicleProfile } from './useVehicleProfile';

/** An opened trip's timeline: `timeline` is `null` while loading and for a trip with too few readings. */
export interface TripTimelineState {
  loading: boolean;
  timeline: TripTimeline | null;
  error: string | null;
}

/** Reads the timeline of one ended trip from storage. */
export const useTripTimeline = (tripId: string): TripTimelineState => {
  const { profile } = useVehicleProfile();
  const [state, setState] = useState<TripTimelineState>({ loading: true, timeline: null, error: null });
  useEffect((): (() => void) => {
    let current = true;
    setState({ loading: true, timeline: null, error: null });
    getTripDb()
      .then((db: SqlDb): Promise<TripTimeline | null> => loadTimeline(db, tripId, profile))
      .then((timeline: TripTimeline | null): void => {
        if (current) setState({ loading: false, timeline, error: null });
      })
      .catch((e: unknown): void => {
        if (current) setState({ loading: false, timeline: null, error: String(e) });
      });
    return (): void => {
      current = false;
    };
  }, [tripId, profile]);
  return state;
};
