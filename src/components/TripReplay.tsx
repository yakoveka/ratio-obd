import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { inferGear, type InferredGear } from '../core/analysis/gear';
import { PRINT_SCALE, type FanPoint } from '../core/analysis/gearFan';
import { momentAt, type Moment, type TripTimeline } from '../core/analysis/timeline';
import { convertSpeed, formatTemp, speedUnit, type UnitSystem } from '../core/i18n/units';
import type { VehicleProfile } from '../core/vehicles/generic';
import { REPLAY_RATES, useReplay } from '../hooks/useReplay';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { M } from '../i18n';
import { COLORS, FONTS } from '../theme';
import { GearFan } from './GearFan';
import { gearText } from './gearText';
import { TripCharts } from './TripCharts';
import { text } from './ui';

export interface TripReplayProps {
  profile: VehicleProfile;
  timeline: TripTimeline;
  print: readonly FanPoint[];
  width: number;
  fanHeight: number;
}

/** Dots behind the car, and how much replay time (not drive time) lies between two of them. */
const TRAIL_LENGTH = 16;
const TRAIL_STEP_S = 0.1;

const pointOf = ({ speed, rpm }: Moment): FanPoint | null => (speed === null || rpm === null ? null : { speed, rpm });

/** "4:07" into the trip. */
const clock = (atS: number): string =>
  `${Math.floor(atS / 60)}:${String(Math.floor(atS % 60)).padStart(2, '0')}`;

const gearColor = (gear: InferredGear): string => {
  if (gear === null) return COLORS.muted;
  return gear === 'EV' ? COLORS.electric : COLORS.engine;
};

/** The second line of the readout: what does not show on the fan. */
const conditions = ({ speed, rpm, coolant, voltage }: Moment, units: UnitSystem): string =>
  [
    ...(speed === null && rpm === null ? [M.replay.nothingRead] : []),
    ...(coolant === null ? [] : [M.replay.coolant(formatTemp(coolant, units, M))]),
    ...(voltage === null ? [] : [M.replay.voltage(M.num.fixed(voltage, 1))]),
  ].join(', ');

/** A trip on the gear fan with its charts over time. Playing or dragging moves the same dot the Dashboard shows. */
export const TripReplay = ({ profile, timeline, print, width, fanHeight }: TripReplayProps): React.JSX.Element => {
  const { units } = useUnitSystem();
  const { atS, playing, rate, toggle, seek, setRate } = useReplay(timeline);
  const now = atS === null ? null : momentAt(timeline, atS);
  const gear = now === null ? null : inferGear(now.rpm, now.speed, profile);

  const trail = useMemo((): FanPoint[] => {
    if (atS === null) return [];
    const points: FanPoint[] = [];
    for (let i = TRAIL_LENGTH; i > 0; i -= 1) {
      const at = atS - i * TRAIL_STEP_S * rate;
      const point = at < 0 ? null : pointOf(momentAt(timeline, at));
      if (point !== null) points.push(point);
    }
    return points;
  }, [atS, rate, timeline]);

  return (
    <>
      <GearFan
        profile={profile}
        scale={PRINT_SCALE}
        width={width}
        height={fanHeight}
        labels
        active={gear}
        dot={now === null ? null : pointOf(now)}
        trail={trail}
        print={print}
      />
      <View style={styles.readout}>
        {now === null || atS === null ? (
          <Text style={text.muted}>{M.replay.hint}</Text>
        ) : (
          <>
            <View style={styles.values}>
              <Text style={[styles.value, styles.speed]}>
                {now.speed === null ? '—' : Math.round(convertSpeed(now.speed, units))} {M.unit(speedUnit(units))}
              </Text>
              <Text
                style={[styles.value, styles.gear, { color: gearColor(gear) }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {gearText(gear)}
              </Text>
              <Text style={[styles.value, styles.rpm]}>
                {now.rpm === null ? '—' : M.num.grouped(Math.round(now.rpm))} {M.unit('rpm')}
              </Text>
            </View>
            <Text style={[text.muted, styles.tabular]}>{[clock(atS), conditions(now, units)].filter(Boolean).join('  ')}</Text>
          </>
        )}
      </View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          onPress={toggle}
          style={({ pressed }) => [styles.play, pressed && styles.pressed]}
        >
          <Text style={styles.playText}>{playing ? M.replay.pause : M.replay.play}</Text>
        </Pressable>
        {REPLAY_RATES.map(
          (option): React.JSX.Element => (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={M.replay.rate(option)}
              accessibilityState={{ selected: option === rate }}
              onPress={(): void => setRate(option)}
              style={styles.rate}
            >
              <Text style={[styles.rateText, option === rate && styles.rateOn]}>{`${option}×`}</Text>
            </Pressable>
          ),
        )}
      </View>
      <TripCharts timeline={timeline} width={width} atS={atS} onSeek={seek} />
    </>
  );
};

const styles = StyleSheet.create({
  readout: { height: 58, marginTop: 4, justifyContent: 'center' },
  values: { flexDirection: 'row' },
  value: { fontFamily: FONTS.semibold, fontSize: 21, lineHeight: 32, fontVariant: ['tabular-nums'], color: COLORS.text },
  speed: { flex: 1 },
  gear: { flex: 1, textAlign: 'center' },
  rpm: { flex: 1, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 16 },
  play: {
    width: 112,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 'auto',
    backgroundColor: COLORS.text,
  },
  pressed: { opacity: 0.8 },
  playText: { fontFamily: FONTS.semibold, fontSize: 16, color: COLORS.ground },
  rate: { minWidth: 52, height: 44, alignItems: 'center', justifyContent: 'center' },
  rateText: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.muted },
  rateOn: { fontFamily: FONTS.semibold, color: COLORS.text, textDecorationLine: 'underline' },
});
