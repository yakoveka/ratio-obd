import { useEffect } from 'react';
import { useStore } from 'zustand';
import type { UnitSystemState } from './unitSystem';
import { getUnitSystemStore } from './useLiveSession';

/** Loads and subscribes to the preferred display unit system (`metric` or `imperial`). */
export const useUnitSystem = (): UnitSystemState => {
  const state = useStore(getUnitSystemStore());
  useEffect((): void => {
    if (!state.loaded) void state.load().catch((): undefined => undefined);
  }, [state.loaded, state.load]);
  return state;
};
