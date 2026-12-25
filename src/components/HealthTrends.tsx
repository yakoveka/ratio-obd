import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLD_START_MAX_C, LTFT_OIL_HYPOTHESIS_PCT, LTFT_USUAL_PCT } from '../core/analysis/health';
import { axisTicks, type TrendPoint } from '../core/analysis/trends';
import { formatTemp, type UnitSystem } from '../core/i18n/units';
import type { VehicleProfile } from '../core/vehicles/generic';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { M } from '../i18n';
import { COLORS, FONTS } from '../theme';
import { TrendChart, type TrendMark } from './TrendChart';
import { tripDate } from './tripDate';
import { text } from './ui';

export interface HealthTrendsProps {
  /** One point per ended trip, oldest first. */
  trends: readonly TrendPoint[];
  profile: VehicleProfile;
  width: number;
  /** Tells the page when a chart is being dragged. */
  onDragging: (active: boolean) => void;
}

/** One decimal with a real minus sign. */
const signed = (value: number): string => M.num.fixed(value, 1).replace('-', '−');

const minutes = (seconds: number): string => M.num.fixed(seconds / 60, 1);

const ltftText = ({ ltft }: TrendPoint): string => {
  if (ltft === null) return M.trends.ltft.notRead;
  return ltft.min === ltft.max ? `${signed(ltft.min)}%` : M.trends.ltft.range(signed(ltft.min), signed(ltft.max));
};

const warmupText = ({ warmup }: TrendPoint, targetC: number, units: UnitSystem): string => {
  if (warmup === null) return M.trends.warmup.notCold;
  const start = formatTemp(warmup.startC, units, M);
  return warmup.engineS === null
    ? M.trends.warmup.never(formatTemp(targetC, units, M), start)
    : M.trends.warmup.took(minutes(warmup.engineS), start);
};

interface StepButtonProps {
  title: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}

const StepButton = ({ title, accessibilityLabel, disabled, onPress }: StepButtonProps): React.JSX.Element => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={[styles.step, disabled && styles.disabled]}
  >
    <Text style={styles.stepText}>{title}</Text>
  </Pressable>
);

/** Fuel trim, misfires and warm-up over all ended trips. One trip is selected in all three charts. */
export const HealthTrends = ({ trends, profile, width, onDragging }: HealthTrendsProps): React.JSX.Element | null => {
  const { units } = useUnitSystem();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const first = trends[0];
  const last = trends[trends.length - 1];
  if (first === undefined || last === undefined) return null;

  const found = trends.findIndex((p: TrendPoint): boolean => p.tripId === selectedId);
  const index = found < 0 ? trends.length - 1 : found;
  const point = trends[index] ?? last;
  const step = (by: number): void => setSelectedId(trends[index + by]?.tripId ?? point.tripId);

  const ltft: TrendMark[] = [];
  const misfires: TrendMark[] = [];
  const warmups: TrendMark[] = [];
  for (const p of trends) {
    const at = { tripId: p.tripId, atMs: Date.parse(p.startedAt) };
    if (p.ltft !== null) ltft.push({ ...at, low: p.ltft.min, high: p.ltft.max });
    if (p.misfires !== null) misfires.push({ ...at, low: Math.min(...p.misfires), high: Math.max(...p.misfires) });
    if (p.warmup !== null) {
      const value = (p.warmup.engineS ?? 0) / 60;
      warmups.push({ ...at, low: value, high: value, hollow: p.warmup.engineS === null });
    }
  }
  const highest = (marks: readonly TrendMark[]): number => Math.max(0, ...marks.map((m): number => m.high));
  // ±10% always shows; a trip beyond it widens the axis to the next 10.
  const trimLimit =
    Math.ceil(Math.max(LTFT_USUAL_PCT, ...ltft.map((m): number => Math.max(-m.low, m.high))) / LTFT_USUAL_PCT) * LTFT_USUAL_PCT;
  const warmup = profile.health.warmup;
  const shared = {
    fromMs: Date.parse(first.startedAt),
    toMs: Date.parse(last.startedAt),
    width,
    selected: { tripId: point.tripId, atMs: Date.parse(point.startedAt) },
    onSelect: setSelectedId,
    onStep: step,
    onDragging,
  };

  return (
    <View style={styles.trends}>
      <Text style={text.heading}>{M.trends.title}</Text>
      <View style={styles.picker}>
        <Text style={[text.muted, styles.date]}>{tripDate(point.startedAt)}</Text>
        <StepButton
          title={M.trends.older}
          accessibilityLabel={M.trends.olderTrip}
          disabled={index === 0}
          onPress={(): void => step(-1)}
        />
        <StepButton
          title={M.trends.newer}
          accessibilityLabel={M.trends.newerTrip}
          disabled={index === trends.length - 1}
          onPress={(): void => step(1)}
        />
      </View>
      <TrendChart
        {...shared}
        title={M.trends.ltft.title}
        valueText={ltftText(point)}
        note={M.trends.ltft.note}
        marks={ltft}
        ticks={[-trimLimit, 0, trimLimit]}
        unit="%"
        reference={{ value: LTFT_OIL_HYPOTHESIS_PCT, label: M.trends.ltft.oil(-LTFT_OIL_HYPOTHESIS_PCT) }}
      />
      <TrendChart
        {...shared}
        title={M.trends.misfires.title}
        valueText={
          point.misfires === null ? M.trends.misfires.notRead : M.trends.misfires.byCylinder(point.misfires.join(' / '))
        }
        note={M.trends.misfires.note}
        marks={misfires}
        ticks={axisTicks(highest(misfires))}
        unit=""
      />
      {warmup !== null && (
        <TrendChart
          {...shared}
          title={M.trends.warmup.title(formatTemp(warmup.targetC, units, M))}
          valueText={warmupText(point, warmup.targetC, units)}
          note={M.trends.warmup.note(formatTemp(COLD_START_MAX_C, units, M), formatTemp(warmup.targetC, units, M))}
          marks={warmups}
          ticks={axisTicks(Math.max(highest(warmups), warmup.engineS / 60))}
          unit=""
          reference={{
            value: warmup.engineS / 60,
            label: M.trends.warmup.baseline(minutes(warmup.engineS), formatTemp(warmup.startC, units, M)),
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  trends: { marginTop: 20, marginBottom: 28 },
  picker: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  date: { flex: 1 },
  step: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: COLORS.raised, justifyContent: 'center' },
  stepText: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.text },
  disabled: { opacity: 0.4 },
});
