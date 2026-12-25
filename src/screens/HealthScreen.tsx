import React, { useCallback, useState } from 'react';
import { Pressable, View, Text, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { HealthCheck, HealthStatus } from '../core/analysis/health';
import { useDemoData } from '../hooks/useDemoData';
import { useHealth } from '../hooks/useHealth';
import { useTrends } from '../hooks/useTrends';
import { useVehicleProfile } from '../hooks/useVehicleProfile';
import { HealthTrends } from '../components/HealthTrends';
import { tripDate } from '../components/tripDate';
import { Button, Screen, text } from '../components/ui';
import { M } from '../i18n';
import { COLORS, FONTS, GUTTER } from '../theme';

/** Colour of a mark and its word. Unknown stays grey: it says the trip could not tell, not that something is wrong. */
const STATUS_COLOR: Readonly<Record<HealthStatus, string>> = {
  green: COLORS.electric,
  watch: COLORS.watch,
  unknown: COLORS.muted,
};

/** Each status has its own shape, so it reads without colour. */
const Mark = ({ status }: { status: HealthStatus }): React.JSX.Element => (
  <Svg width={16} height={16} accessible={false}>
    {status === 'green' && <Circle cx={8} cy={8} r={6} fill={STATUS_COLOR.green} />}
    {status === 'watch' && <Path d="M8 1.5L15 14.5H1Z" fill={STATUS_COLOR.watch} />}
    {status === 'unknown' && (
      <Circle cx={8} cy={8} r={5.25} fill="none" stroke={STATUS_COLOR.unknown} strokeWidth={1.75} />
    )}
  </Svg>
);

const HealthScreen = (): React.JSX.Element => {
  const { profile } = useVehicleProfile();
  const { health, error, refresh } = useHealth();
  const { trends, error: trendsError, refresh: refreshTrends } = useTrends();
  const demo = useDemoData();
  const [dragging, setDragging] = useState(false);
  const chartWidth = useWindowDimensions().width - 2 * GUTTER;
  useFocusEffect(
    useCallback((): void => {
      refresh();
      refreshTrends();
      demo.refresh();
    }, [refresh, refreshTrends, demo.refresh]),
  );

  const handleLoadDemo = (): void => {
    void demo.loadDemo().then((ok: boolean): void => {
      if (ok) {
        refresh();
        refreshTrends();
      }
    });
  };

  const handleClearDemo = (): void => {
    void demo.clearDemo().then((ok: boolean): void => {
      if (ok) {
        refresh();
        refreshTrends();
      }
    });
  };

  return (
    <Screen>
      <Text style={text.title}>{M.healthScreen.title}</Text>
      {error !== null && <Text style={text.error}>{error}</Text>}
      {demo.error !== null && <Text style={text.error}>{demo.error}</Text>}
      {health === null && error === null && (
        <View style={styles.emptyBox}>
          <Text style={text.muted}>{M.healthScreen.empty}</Text>
          <Button title={M.demo.tryButton} disabled={demo.busy} onPress={handleLoadDemo} />
        </View>
      )}
      {health !== null && (
        <>
          {health.isDemo && (
            <View style={styles.demoBanner}>
              <Text style={styles.demoBannerText}>{M.demo.banner}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={demo.busy}
                onPress={handleClearDemo}
                style={[styles.demoClear, demo.busy && styles.disabled]}
              >
                <Text style={styles.demoClearText}>{M.demo.clearShort}</Text>
              </Pressable>
            </View>
          )}
          <Text style={text.muted}>{M.healthScreen.lastTrip(tripDate(health.startedAt))}</Text>
          <ScrollView scrollEnabled={!dragging}>
            {health.checks.map(
              (check: HealthCheck): React.JSX.Element => (
                <View key={check.id} style={styles.row}>
                  <View style={styles.mark}>
                    <Mark status={check.status} />
                  </View>
                  <View style={styles.check}>
                    <View style={styles.heading}>
                      <Text style={styles.label}>{check.label}</Text>
                      <Text style={[styles.status, { color: STATUS_COLOR[check.status] }]}>
                        {M.healthScreen.status[check.status]}
                      </Text>
                    </View>
                    <Text style={text.body}>{check.line}</Text>
                    <Text style={styles.source}>
                      {check.source === '' ? M.basis[check.basis] : `${M.basis[check.basis]}: ${check.source}`}
                    </Text>
                  </View>
                </View>
              ),
            )}
            <Text style={styles.footer}>{M.healthScreen.footer}</Text>
            {trendsError !== null && <Text style={text.error}>{trendsError}</Text>}
            {trends !== null && <HealthTrends trends={trends} profile={profile} width={chartWidth} onDragging={setDragging} />}
          </ScrollView>
        </>
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginTop: 20 },
  mark: { width: 28, paddingTop: 5 },
  check: { flex: 1 },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  label: { flex: 1, fontFamily: FONTS.semibold, fontSize: 17, lineHeight: 25, color: COLORS.text },
  status: { fontFamily: FONTS.semibold, fontSize: 15 },
  source: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
  footer: { ...StyleSheet.flatten(text.muted), marginTop: 28, marginBottom: 20 },
  emptyBox: { marginTop: 8, gap: 12 },
  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: COLORS.raised,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 12,
    marginBottom: 8,
  },
  demoBannerText: { flex: 1, fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.watch },
  demoClear: { paddingVertical: 4, paddingHorizontal: 8 },
  demoClearText: { fontFamily: FONTS.semibold, fontSize: 14, color: COLORS.error },
  disabled: { opacity: 0.4 },
});

export default HealthScreen;
