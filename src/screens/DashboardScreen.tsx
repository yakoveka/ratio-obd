import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, type LayoutChangeEvent } from 'react-native';
import { useLiveSession } from '../hooks/useLiveSession';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile } from '../hooks/useVehicleProfile';
import { selectDashboard, type DashboardView } from '../hooks/dashboard';
import type { LiveStatus } from '../hooks/liveSession';
import { LIVE_SCALE, type FanPoint } from '../core/analysis/gearFan';
import { convertSpeed, convertTemp, speedUnit, tempUnit } from '../core/i18n/units';
import { GearFan } from '../components/GearFan';
import { gearText } from '../components/gearText';
import { GlossarySheet } from '../components/GlossarySheet';
import { Screen, text } from '../components/ui';
import { M } from '../i18n';
import { COLORS, FONTS, GUTTER } from '../theme';

/** Dots behind the car: about 5 s at the store's 4 updates per second. */
const TRAIL_LENGTH = 20;

/** What the status line says while the values are stale; `null` when the session is live. */
const statusText = (status: LiveStatus): string | null => {
  return status === 'live' ? null : M.dashboard.status[status];
};

const gearColor = (view: DashboardView): string => {
  if (view.stale || view.gear === null) return COLORS.muted;
  return view.gear === 'EV' ? COLORS.electric : COLORS.engine;
};

/** The line under the gear and rpm. */
const engineText = (engineOn: boolean | null): string => {
  if (engineOn === null) return M.dashboard.noData;
  return engineOn ? M.dashboard.engineRunning : M.dashboard.engineOff;
};

interface ReadingProps {
  label: string;
  value: string | null;
  unit: string;
  stale: boolean;
  onPress: () => void;
}

const Reading = ({ label, value, unit, stale, onPress }: ReadingProps): React.JSX.Element => (
  <Pressable style={styles.reading} onPress={onPress}>
    <Text style={text.muted}>{label}</Text>
    {value === null ? (
      <Text style={styles.missing}>{M.dashboard.notRead}</Text>
    ) : (
      <Text style={[styles.readingValue, stale && styles.dim]}>{`${value} ${M.unit(unit)}`}</Text>
    )}
  </Pressable>
);

const DashboardScreen = (): React.JSX.Element => {
  const s = useLiveSession();
  const { profile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const [glossary, setGlossary] = useState<string | null>(null);
  const [plot, setPlot] = useState({ width: 0, height: 0 });
  const [trail, setTrail] = useState<FanPoint[]>([]);
  const view = selectDashboard(s, profile);
  const { speed, rpm, stale } = view;
  const status = statusText(s.status);
  const now: FanPoint | null = speed === null || rpm === null ? null : { speed, rpm };

  // `ecus` is replaced on every store update, so the trail is spaced in time, not by change of value.
  useEffect((): void => {
    if (stale || speed === null || rpm === null) setTrail([]);
    else setTrail((old): FanPoint[] => [...old.slice(1 - TRAIL_LENGTH), { speed, rpm }]);
  }, [s.ecus, stale, speed, rpm]);

  return (
    <Screen>
      {status !== null && <Text style={text.muted}>{status}</Text>}

      <Pressable
        style={styles.plot}
        accessibilityLabel={M.dashboard.chart}
        onPress={(): void => setGlossary('gear')}
        onLayout={({ nativeEvent }: LayoutChangeEvent): void =>
          setPlot({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
        }
      >
        {plot.width > 0 && (
          <GearFan
            profile={profile}
            scale={LIVE_SCALE}
            width={plot.width}
            height={plot.height}
            labels
            active={stale ? null : view.gear}
            dot={stale ? null : now}
            trail={trail}
          />
        )}
      </Pressable>

      <View style={styles.now}>
        <Pressable style={styles.speedColumn} onPress={(): void => setGlossary('speed')}>
          <Text style={[styles.speed, stale && styles.dim]} numberOfLines={1} adjustsFontSizeToFit>
            {speed === null ? '—' : Math.round(convertSpeed(speed, units))}
          </Text>
          <Text style={text.muted}>{M.unit(speedUnit(units))}</Text>
        </Pressable>
        <View style={styles.gearColumn}>
          <Pressable onPress={(): void => setGlossary('gear')}>
            <Text style={[styles.gear, { color: gearColor(view) }]} numberOfLines={1} adjustsFontSizeToFit>
              {gearText(view.gear)}
            </Text>
          </Pressable>
          <Pressable onPress={(): void => setGlossary('rpm')}>
            <Text style={[styles.rpm, stale && styles.dim]}>
              {`${rpm === null ? '—' : M.num.grouped(Math.round(rpm))} ${M.unit('rpm')}`}
            </Text>
          </Pressable>
          <Pressable onPress={(): void => setGlossary('engine_on')}>
            <Text style={text.muted}>{engineText(view.engineOn)}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.readings}>
        <Reading
          label={M.dashboard.coolant}
          value={view.coolant === null ? null : `${Math.round(convertTemp(view.coolant, units))}`}
          unit={tempUnit(units)}
          stale={stale}
          onPress={(): void => setGlossary('coolant_temp')}
        />
        <Reading
          label={M.dashboard.battery}
          value={view.battery === null ? null : `${Math.round(view.battery)}`}
          unit="%"
          stale={stale}
          onPress={(): void => setGlossary('battery_charge')}
        />
        <Reading
          label={M.dashboard.voltage}
          value={view.voltage === null ? null : M.num.fixed(view.voltage, 1)}
          unit="V"
          stale={stale}
          onPress={(): void => setGlossary('module_voltage')}
        />
      </View>
      <GlossarySheet name={glossary} onClose={(): void => setGlossary(null)} />
    </Screen>
  );
};

const styles = StyleSheet.create({
  // The rays may use the gutter: only the text below needs to line up with it.
  plot: { flex: 1, marginHorizontal: 12 - GUTTER, marginBottom: 8 },
  now: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  speedColumn: { flex: 1, marginRight: 16 },
  speed: {
    fontFamily: FONTS.semibold,
    fontSize: 128,
    // Saira's own line box is 1.57 em: a shorter one cuts the digits, so negative margins take up the slack instead.
    lineHeight: 201,
    marginTop: -46,
    marginBottom: -46,
    letterSpacing: -4,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
  },
  // The limit keeps room for the speed next to a long gear text, which shrinks to fit.
  gearColumn: { alignItems: 'flex-end', maxWidth: '55%' },
  gear: { fontFamily: FONTS.semibold, fontSize: 44, lineHeight: 52 },
  rpm: {
    fontFamily: FONTS.medium,
    fontSize: 22,
    lineHeight: 32,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
  },
  dim: { color: COLORS.muted },
  readings: { flexDirection: 'row', marginTop: 24, marginBottom: 24 },
  reading: { flex: 1 },
  readingValue: {
    fontFamily: FONTS.semibold,
    fontSize: 28,
    lineHeight: 36,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
  },
  missing: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 36, color: COLORS.muted },
});

export default DashboardScreen;
