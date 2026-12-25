import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useAdapter } from '../hooks/useAdapter';
import { useLiveSession } from '../hooks/useLiveSession';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile, useVehicleProfileBusy } from '../hooks/useVehicleProfile';
import type { LiveSessionState } from '../hooks/liveSession';
import { convertReading, type UnitSystem } from '../core/i18n/units';
import { glossaryText } from '../core/obd/glossary';
import { M } from '../i18n';
import { AdapterPickerSheet } from '../components/AdapterPickerSheet';
import { GlossarySheet } from '../components/GlossarySheet';
import { VehicleProfilePickerSheet } from '../components/VehicleProfilePickerSheet';
import { Button, Screen, text } from '../components/ui';
import type { SavedAdapter } from '../services/storage/Settings';
import { COLORS, FONTS } from '../theme';

interface StatusLine {
  text: string;
  color: string;
}

const statusLine = (s: LiveSessionState): StatusLine => {
  switch (s.status) {
    case 'connecting':
      return { text: M.connect.status.connecting, color: COLORS.text };
    case 'live':
      return { text: M.connect.status.live, color: COLORS.text };
    case 'reconnecting':
      return { text: M.connect.status.reconnecting(s.reconnects), color: COLORS.watch };
    case 'stopped':
      return { text: M.connect.status.stopped, color: COLORS.text };
    case 'error':
      return { text: M.connect.status.error, color: COLORS.error };
    case 'idle':
      return { text: M.connect.status.idle, color: COLORS.text };
  }
};

const glossaryLabel = (name: string): string => glossaryText(name, M)?.label ?? name;

/** Units whose values are whole numbers: no decimals. */
const WHOLE_UNITS: ReadonlySet<string> = new Set(['bitmask', 'km', 'mi', 's']);

const formatValue = (value: number, unit: string, units: UnitSystem): string => {
  const converted = convertReading(value, unit, units);
  return `${M.num.fixed(converted.value, WHOLE_UNITS.has(converted.unit) ? 0 : 2)} ${M.unit(converted.unit)}`;
};

const ConnectScreen = (): React.JSX.Element => {
  const s = useLiveSession();
  const { adapter, select: selectAdapter } = useAdapter();
  const { profile, select: selectProfile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const profileBusy = useVehicleProfileBusy();
  const [glossary, setGlossary] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [connectAfterPick, setConnectAfterPick] = useState(false);
  const running = s.status === 'connecting' || s.status === 'live' || s.status === 'reconnecting';
  useEffect((): (() => void) | undefined => {
    if (!running) return undefined;
    activateKeepAwakeAsync('session').catch((): undefined => undefined);
    return (): void => {
      deactivateKeepAwake('session').catch((): undefined => undefined);
    };
  }, [running]);
  const status = statusLine(s);
  const anyValues = s.ecus.some((ecu): boolean => ecu.values.length > 0);

  const openPicker = (shouldConnect: boolean): void => {
    setConnectAfterPick(shouldConnect);
    setPickerOpen(true);
  };

  const handleSelectAdapter = (picked: SavedAdapter): void => {
    setPickerOpen(false);
    const shouldConnect = connectAfterPick;
    setConnectAfterPick(false);
    void selectAdapter(picked).then((): void => {
      if (shouldConnect) void s.start();
    });
  };

  const handleSelectProfile = (profileId: string): void => {
    setProfilePickerOpen(false);
    void selectProfile(profileId);
  };

  return (
    <Screen>
      <Text style={[text.title, { color: status.color }]}>{status.text}</Text>
      <View style={styles.adapterRow}>
        <Text style={[text.muted, styles.adapterName]} numberOfLines={1}>
          {adapter === null ? M.connect.noAdapter : M.connect.adapter(adapter.name)}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={running}
          onPress={(): void => openPicker(false)}
          style={running ? styles.disabled : undefined}
        >
          <Text style={styles.changeAdapter}>
            {adapter === null ? M.connect.chooseAdapter : M.connect.changeAdapter}
          </Text>
        </Pressable>
      </View>
      <View style={styles.adapterRow}>
        <Text style={[text.muted, styles.adapterName]} numberOfLines={1}>
          {M.connect.vehicle(profile.name)}
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={profileBusy}
          onPress={(): void => setProfilePickerOpen(true)}
          style={profileBusy ? styles.disabled : undefined}
        >
          <Text style={styles.changeAdapter}>{M.connect.changeVehicle}</Text>
        </Pressable>
      </View>
      {s.tripId !== null && <Text style={styles.recording}>{M.connect.recording}</Text>}
      {s.lastEvent !== null && (
        <Text style={text.muted}>
          {s.status === 'live' ? M.connect.reconnects(s.reconnects, M.fault(s.lastEvent)) : M.fault(s.lastEvent)}
        </Text>
      )}
      {s.liveAfterMs !== null && (
        <Text style={text.muted}>{M.connect.firstValue(M.num.fixed(s.liveAfterMs / 1000, 1))}</Text>
      )}
      {s.rpmHz !== null && s.maxGapS !== null && (
        <Text style={text.muted}>{M.connect.rate(M.num.fixed(s.rpmHz, 1), M.num.fixed(s.maxGapS, 2))}</Text>
      )}
      <Button
        title={running ? M.connect.disconnect : M.connect.connect}
        onPress={(): void => {
          if (running) s.stop();
          else if (adapter === null) openPicker(true);
          else void s.start();
        }}
      />
      <ScrollView style={styles.list}>
        {s.ecus.map((ecu) => (
          <View key={ecu.ecu} style={styles.section}>
            <Text style={text.heading}>{M.report.ecu(ecu.ecu)}</Text>
            <Text style={styles.count}>{M.connect.supported(ecu.supported)}</Text>
            {ecu.values.length === 0 ? (
              // Each PID is polled from one ECU only; an ECU whose PIDs another ECU also has gets no values.
              <Text style={text.muted}>{anyValues ? M.connect.readAbove : '—'}</Text>
            ) : (
              ecu.values.map((v) => (
                <Pressable key={v.pid} style={styles.row} onPress={(): void => setGlossary(v.name)}>
                  <Text style={[text.body, styles.name]}>{glossaryLabel(v.name)}</Text>
                  <Text style={text.value}>{formatValue(v.value, v.unit, units)}</Text>
                </Pressable>
              ))
            )}
          </View>
        ))}
      </ScrollView>
      <GlossarySheet name={glossary} onClose={(): void => setGlossary(null)} />
      <AdapterPickerSheet
        visible={pickerOpen}
        selectedId={adapter?.id ?? null}
        onSelect={handleSelectAdapter}
        onClose={(): void => {
          setPickerOpen(false);
          setConnectAfterPick(false);
        }}
      />
      <VehicleProfilePickerSheet
        visible={profilePickerOpen}
        selectedId={profile.id}
        busy={profileBusy}
        onSelect={handleSelectProfile}
        onClose={(): void => setProfilePickerOpen(false)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  adapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 6,
  },
  adapterName: { flex: 1 },
  changeAdapter: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.electric },
  disabled: { opacity: 0.4 },
  recording: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 23, color: COLORS.electric },
  list: { flex: 1, marginTop: 20 },
  section: { marginBottom: 24 },
  count: { ...StyleSheet.flatten(text.muted), marginBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 6 },
  name: { flex: 1 },
});

export default ConnectScreen;
