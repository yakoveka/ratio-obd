import type { InferredGear } from '../core/analysis/gear';
import { M } from '../i18n';

/** "4th", "Electric" or "No gear". */
export const gearText = (gear: InferredGear): string => {
  if (gear === null) return M.gear.none;
  return gear === 'EV' ? M.gear.electric : M.gear.ordinal(gear);
};
