import React, { useCallback, useState } from 'react';
import { Alert, View, Text, Pressable, FlatList, StyleSheet, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useStore } from 'zustand';
import { PRINT_SCALE, type FanPoint } from '../core/analysis/gearFan';
import type { GearPeak } from '../core/analysis/summary';
import { formatDistance, formatTemp, type UnitSystem } from '../core/i18n/units';
import type { VehicleProfile } from '../core/vehicles/generic';
import { getLiveSessionStore } from '../hooks/useLiveSession';
import { useDemoData } from '../hooks/useDemoData';
import { useTrips } from '../hooks/useTrips';
import { useTripTimeline } from '../hooks/useTripTimeline';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile } from '../hooks/useVehicleProfile';
import type { TripListItem } from '../services/storage/Export';
import { GearFan } from '../components/GearFan';
import { TripReplay } from '../components/TripReplay';
import { tripDate } from '../components/tripDate';
import { Button, Screen, text } from '../components/ui';
import { M } from '../i18n';
import { COLORS, FONTS, GUTTER } from '../theme';

const PANEL_PADDING = 16;
const LARGE_PRINT_RATIO = 0.72;

const duration = (trip: TripListItem): string =>
  trip.endedAt === null
    ? M.trips.recording
    : M.trips.minutes(Math.round((Date.parse(trip.endedAt) - Date.parse(trip.startedAt)) / 60000));

/** The row's headline: the distance, or the duration when there is none. */
const headline = (trip: TripListItem, units: UnitSystem): string => {
  const km = trip.summary?.distanceKm ?? null;
  return km === null ? duration(trip) : formatDistance(km, units, M, 1);
};

/** The row's last line: what the summary knows when it has the numbers, else the raw reading count. */
const subtitle = (trip: TripListItem): string => {
  const summary = trip.summary;
  if (summary !== null && summary.distanceKm !== null && summary.engineOnFraction !== null) {
    return M.trips.subtitle(duration(trip), Math.round(summary.engineOnFraction * 100));
  }
  return M.trips.readings(trip.readings);
};

/** What an opened row shows: the summary's lines, or why there is none. */
const detailLines = (trip: TripListItem, units: UnitSystem): string[] => {
  const summary = trip.summary;
  if (summary === null) return [trip.readings === 0 ? M.trips.noReadings : M.trips.noSummary];
  const lines: string[] = [];
  if (summary.evWhileMoving !== null) lines.push(M.trips.electric(Math.round(summary.evWhileMoving * 100)));
  lines.push(M.trips.engineTransitions(summary.engineTransitions));
  if (summary.warmup.length === 0) lines.push(M.trips.neverWarm(formatTemp(60, units, M)));
  for (const point of summary.warmup) {
    const engine = M.num.fixed(point.engineS / 60, 1);
    const clock = M.num.fixed(point.atS / 60, 1);
    lines.push(M.trips.warmup(formatTemp(point.targetC, units, M), engine, clock));
  }
  lines.push(
    summary.gearPeaks.length === 0
      ? M.trips.noGearPeaks
      : M.trips.gearPeaks(summary.gearPeaks.map((p: GearPeak): string => M.num.fixed(p.rpmPerKmh, 1))),
  );
  if (summary.distancePid31Km !== null) {
    lines.push(M.trips.distanceCounter(formatDistance(summary.distancePid31Km, units, M, 0)));
  }
  lines.push(M.trips.readings(trip.readings));
  return lines;
};

/** A trip with no print stored yet. One array, so the fan keeps its drawing between frames. */
const NO_PRINT: readonly FanPoint[] = [];

interface OpenTripProps {
  trip: TripListItem;
  profile: VehicleProfile;
  width: number;
}

/** An opened trip's fan, replay and charts; the fan alone until its readings are loaded. */
const OpenTrip = ({ trip, profile, width }: OpenTripProps): React.JSX.Element => {
  const { loading, timeline, error } = useTripTimeline(trip.id);
  const print = trip.print ?? NO_PRINT;
  const fanHeight = width * LARGE_PRINT_RATIO;
  if (timeline !== null) {
    return <TripReplay profile={profile} timeline={timeline} print={print} width={width} fanHeight={fanHeight} />;
  }
  return (
    <>
      <GearFan profile={profile} scale={PRINT_SCALE} width={width} height={fanHeight} labels print={print} />
      {error !== null && <Text style={text.error}>{error}</Text>}
      {error === null && <Text style={text.muted}>{loading ? M.trips.loadingReplay : M.trips.tooShort}</Text>}
    </>
  );
};

const TripHistoryScreen = (): React.JSX.Element => {
  const { profile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const { trips, error, refresh, share, remove } = useTrips();
  const demo = useDemoData();
  const activeTripId = useStore(getLiveSessionStore(), (s): string | null => s.tripId);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const printWidth = useWindowDimensions().width - 2 * GUTTER;
  useFocusEffect(
    useCallback((): void => {
      refresh();
      demo.refresh();
    }, [refresh, demo.refresh]),
  );

  const hasDemoTrips = trips?.some((t: TripListItem): boolean => t.isDemo) ?? false;

  const handleLoadDemo = (): void => {
    void demo.loadDemo().then((ok: boolean): void => {
      if (ok) refresh();
    });
  };

  const handleClearDemo = (): void => {
    void demo.clearDemo().then((ok: boolean): void => {
      if (ok) {
        setExpandedId(null);
        refresh();
      }
    });
  };

  const confirmDelete = (trip: TripListItem): void => {
    Alert.alert(M.trips.deleteTitle, M.trips.deleteConfirm(tripDate(trip.startedAt)), [
      { text: M.trips.cancel, style: 'cancel' },
      {
        text: M.trips.deleteAction,
        style: 'destructive',
        onPress: (): void => {
          void remove(trip).then((deleted: boolean): void => {
            if (deleted) {
              setExpandedId((current: string | null): string | null => (current === trip.id ? null : current));
            }
          });
        },
      },
    ]);
  };

  const renderTrip = ({ item }: { item: TripListItem }): React.JSX.Element => {
    const open = expandedId === item.id;
    const isEnded = item.endedAt !== null && item.id !== activeTripId;
    return (
      <View style={[styles.trip, open && styles.open]}>
        <Pressable
          style={styles.row}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={(): void => setExpandedId(open ? null : item.id)}
        >
          {!open && (
            <GearFan profile={profile} scale={PRINT_SCALE} width={84} height={72} print={item.print ?? []} />
          )}
          <View style={styles.details}>
            <View style={styles.headlineRow}>
              <Text style={styles.headline}>{headline(item, units)}</Text>
              {item.isDemo && <Text style={styles.sampleBadge}>{M.demo.badge}</Text>}
            </View>
            <Text style={text.muted}>{tripDate(item.startedAt)}</Text>
            <Text style={text.muted}>{subtitle(item)}</Text>
          </View>
        </Pressable>
        {open && (
          <>
            {isEnded && <OpenTrip trip={item} profile={profile} width={printWidth} />}
            {detailLines(item, units).map(
              (line: string): React.JSX.Element => (
                <Text key={line} style={text.body}>
                  {line}
                </Text>
              ),
            )}
            {isEnded && (
              <>
                <Button title={M.trips.share} onPress={(): void => share(item)} />
                <Pressable
                  accessibilityRole="button"
                  onPress={(): void => confirmDelete(item)}
                  style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
                >
                  <Text style={styles.deleteText}>{M.trips.delete}</Text>
                </Pressable>
              </>
            )}
          </>
        )}
      </View>
    );
  };

  return (
    <Screen>
      <Text style={text.title}>{M.trips.title}</Text>
      {hasDemoTrips && (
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
      {error !== null && <Text style={text.error}>{error}</Text>}
      {demo.error !== null && <Text style={text.error}>{demo.error}</Text>}
      <FlatList
        style={styles.list}
        data={trips ?? []}
        extraData={`${expandedId ?? ''}:${units}:${activeTripId ?? ''}`}
        keyExtractor={(trip: TripListItem): string => trip.id}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={text.muted}>{trips === null ? M.trips.loading : M.trips.empty}</Text>
            {trips !== null && (
              <Button title={M.demo.tryButton} disabled={demo.busy} onPress={handleLoadDemo} />
            )}
          </View>
        }
        renderItem={renderTrip}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  // The list reaches past the gutter so an open trip's panel can be wider than the text above it.
  list: { marginTop: 12, marginHorizontal: -PANEL_PADDING },
  trip: { paddingHorizontal: PANEL_PADDING, paddingVertical: 12 },
  open: { backgroundColor: COLORS.raised, borderRadius: 22, paddingVertical: PANEL_PADDING, marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  details: { flex: 1 },
  headlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headline: {
    fontFamily: FONTS.semibold,
    fontSize: 24,
    lineHeight: 30,
    fontVariant: ['tabular-nums'],
    color: COLORS.text,
  },
  sampleBadge: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.watch,
    borderWidth: 1,
    borderColor: COLORS.watch,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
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
  },
  demoBannerText: { flex: 1, fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.watch },
  demoClear: { paddingVertical: 4, paddingHorizontal: 8 },
  demoClearText: { fontFamily: FONTS.semibold, fontSize: 14, color: COLORS.error },
  emptyBox: { paddingHorizontal: PANEL_PADDING, gap: 12 },
  disabled: { opacity: 0.4 },
  deleteButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  deleteText: {
    fontFamily: FONTS.semibold,
    fontSize: 16,
    color: COLORS.error,
  },
  pressed: { opacity: 0.8 },
});

export default TripHistoryScreen;
