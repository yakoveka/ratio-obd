/**
 * `format_report` from `analysis.py`, verbatim, with its `_pct`/`_rng` helpers and the old `reference` line.
 *
 * This exists only to compare a TypeScript {@link TripSummary} against the Python `report` text in the golden fixtures;
 * the app formats its own summary. The reference line reproduces `GEAR_RATIOS`, which is known to be wrong (see
 * `GEAR_RATIOS.md`) — it is here because the Python report prints it.
 */

import type { TripSummary } from '../src/core/analysis/summary';

/** RPM per km/h per unit of total ratio; only the reference line uses it. */
const RPM_PER_KMH_PER_RATIO = 41.79;

/** The ratios the unsourced `GEAR_RATIOS.md` table quotes, first gear first; only the reference line uses them. */
const GEAR_RATIOS: readonly number[] = [3.615, 2.055, 1.347, 0.976, 0.804, 0.673, 0.556];

/** Python's `f"{x:.{digits}f}"`: `toFixed`, except exact binary ties round half to even. */
export const pyFixed = (x: number, digits: number): string => {
  const floor = Math.floor(Math.abs(x) * 10 ** digits);
  // A `digits`-decimal tie is x = odd / 2^(digits + 1); this catches only real ties (not 0.0005, a hair above one).
  const halves = Math.abs(x) * 2 ** (digits + 1);
  const tie = Number.isInteger(halves) && halves % 2 === 1;
  if (tie && floor % 2 === 0) return (x < 0 ? '-' : '') + (floor / 10 ** digits).toFixed(digits);
  return x.toFixed(digits);
};

/** Python's `f"{x}"` for a float or `None`: `None`, a float with one decimal when integral (`58` → `58.0`), else `str`. */
export const pyStr = (x: number | null): string => {
  if (x === null) return 'None';
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
};

/** `_pct`: `n/a` or the share as whole percent. */
const percent = (x: number | null): string => (x === null ? 'n/a' : `${pyFixed(x * 100, 0)}%`);

/** `_rng`: `n/a` or `lo..hi` with two decimals and the unit. */
const range = (lo: number | null, hi: number | null, unit: string): string =>
  lo === null || hi === null ? 'n/a' : `${pyFixed(lo, 2)}..${pyFixed(hi, 2)}${unit}`;

/** The Python `report` for one summary: the same 13 lines, in the same order. */
export const formatReport = (s: TripSummary): string => {
  const warm =
    s.warmup
      .map(
        (p): string =>
          `${p.targetC} °C at ${pyFixed(p.atS / 60, 1)} min (engine ${pyFixed(p.engineS / 60, 1)} min)`,
      )
      .join(', ') || 'no target reached';
  const distance = s.distanceKm === null ? 'n/a' : `${pyFixed(s.distanceKm, 1)} km`;
  const pid31 = s.distancePid31Km === null ? 'n/a' : `${pyFixed(s.distancePid31Km, 0)} km`;
  const gears =
    s.gearPeaks
      .map(
        (p): string =>
          `${pyFixed(p.rpmPerKmh, 1)} ±${pyFixed(p.spread, 1)} rpm/(km/h), ratio ${pyFixed(
            p.rpmPerKmh / RPM_PER_KMH_PER_RATIO,
            3,
          )} (n=${p.n})`,
      )
      .join('; ') || 'none (no steady ≥15 km/h engine-on samples)';
  const reference = GEAR_RATIOS.map(
    (ratio: number, i: number): string => `${i + 1}: ${pyFixed(ratio * RPM_PER_KMH_PER_RATIO, 1)}`,
  ).join(', ');
  const rpmSamples =
    s.rpmHz !== null && s.rpmMaxGapS !== null
      ? `RPM samples     ${pyFixed(s.rpmHz, 1)} Hz, largest gap ${pyFixed(s.rpmMaxGapS, 1)} s`
      : 'RPM samples     n/a';
  const lines = [
    `duration        ${pyFixed(s.durationS / 60, 1)} min, RPM/speed polled at ${pyFixed(s.speedHz ?? 0, 1)} Hz`,
    rpmSamples,
    `distance        ${distance} integrated from speed (PID 31: ${pid31})`,
    `engine          on ${percent(s.engineOnFraction)} of the time, ${s.engineTransitions} start/stop transitions`,
    `EV while moving ${percent(s.evWhileMoving)}`,
    `coolant         ${pyStr(s.coolantStart)} -> ${pyStr(s.coolantEnd)} °C; ${warm}`,
    `HV charge (5B)  start ${pyStr(s.hvStart)}, range ${range(s.hvMin, s.hvMax, '%')}, end ${pyStr(s.hvEnd)}`,
    `LTFT            ${range(s.ltftMin, s.ltftMax, '%')}`,
    `STFT            ${range(s.stftMin, s.stftMax, '%')}`,
    `12V module      ${range(s.voltageMin, s.voltageMax, ' V')}`,
    `absolute load   max ${pyStr(s.absoluteLoadMax)}% (${s.absoluteLoadOutliers} implausible samples ignored)`,
    `gear peaks      ${gears}`,
    `reference       ${reference} rpm/(km/h) (GEAR_RATIOS.md, unsourced)`,
  ];
  return lines.join('\n');
};
