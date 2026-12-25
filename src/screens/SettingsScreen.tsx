import React, { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import appConfig from '../../app.json';
import { AdapterPickerSheet } from '../components/AdapterPickerSheet';
import { Screen, text } from '../components/ui';
import { VehicleProfilePickerSheet } from '../components/VehicleProfilePickerSheet';
import type { UnitSystem } from '../core/i18n/units';
import { useAdapter } from '../hooks/useAdapter';
import { useDemoData } from '../hooks/useDemoData';
import { useTripStorage } from '../hooks/useTripStorage';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile, useVehicleProfileBusy } from '../hooks/useVehicleProfile';
import { M } from '../i18n';
import type { SavedAdapter } from '../services/storage/Settings';
import { COLORS, FONTS } from '../theme';

/** Public privacy policy page hosted for store listings (APP-36). */
export const PRIVACY_POLICY_URL = 'https://yakoveka.github.io/ratio-obd/privacy';

interface UnitOptionProps {
  label: string;
  detail: string;
  selected: boolean;
  onPress: () => void;
}

const UnitOption = ({ label, detail, selected, onPress }: UnitOptionProps): React.JSX.Element => (
  <Pressable
    accessibilityRole="radio"
    accessibilityState={{ selected }}
    onPress={onPress}
    style={({ pressed }) => [styles.segment, selected && styles.segmentSelected, pressed && styles.pressed]}
  >
    <Text style={styles.segmentLabel} numberOfLines={1}>
      {label}
    </Text>
    <Text style={styles.segmentDetail} numberOfLines={1}>
      {detail}
    </Text>
  </Pressable>
);

const SettingsScreen = (): React.JSX.Element => {
  const { profile, select: selectProfile } = useVehicleProfile();
  const busy = useVehicleProfileBusy();
  const { adapter, select: selectAdapter, clear: clearAdapter } = useAdapter();
  const { units, select: selectUnits } = useUnitSystem();
  const { stats, deleting, error: storageError, refresh: refreshStorage, clearAll } = useTripStorage();
  const demo = useDemoData();
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [adapterPickerOpen, setAdapterPickerOpen] = useState(false);
  const [linkError, setLinkError] = useState(false);

  useFocusEffect(
    useCallback((): void => {
      refreshStorage();
      demo.refresh();
    }, [refreshStorage, demo.refresh]),
  );

  const isGeneric = profile.ecus.length === 0 && profile.gears.length === 0;
  const canDeleteAll = !busy && !deleting && stats !== null && stats.trips > 0;

  const handleLoadDemo = (): void => {
    void demo.loadDemo().then((ok: boolean): void => {
      if (ok) refreshStorage();
    });
  };

  const handleClearDemo = (): void => {
    void demo.clearDemo().then((ok: boolean): void => {
      if (ok) refreshStorage();
    });
  };

  const handleSelectProfile = (profileId: string): void => {
    setProfilePickerOpen(false);
    void selectProfile(profileId);
  };

  const handleSelectAdapter = (picked: SavedAdapter): void => {
    setAdapterPickerOpen(false);
    void selectAdapter(picked);
  };

  const handleSelectUnits = (next: UnitSystem): void => {
    void selectUnits(next);
  };

  const handleOpenSystemSettings = (): void => {
    setLinkError(false);
    void Linking.openSettings().catch((): void => setLinkError(true));
  };

  const handleOpenPrivacyPolicy = (): void => {
    setLinkError(false);
    void Linking.openURL(PRIVACY_POLICY_URL).catch((): void => setLinkError(true));
  };

  const handleDeleteAllTrips = (): void => {
    if (!canDeleteAll || stats === null) return;
    Alert.alert(M.settings.storage.deleteAllTitle, M.settings.storage.deleteAllConfirm(stats.trips), [
      { text: M.settings.storage.cancel, style: 'cancel' },
      {
        text: M.settings.storage.deleteAllAction,
        style: 'destructive',
        onPress: (): void => {
          void clearAll().then((ok: boolean): void => {
            if (ok) demo.refresh();
          });
        },
      },
    ]);
  };

  return (
    <Screen>
      <Text style={text.title}>{M.settings.title}</Text>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>{M.settings.sections.vehicle}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Text style={text.body}>{profile.name}</Text>
              <Text style={isGeneric ? text.muted : styles.badge}>
                {isGeneric ? M.vehiclePicker.genericBadge : M.vehiclePicker.tunedBadge}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={(): void => setProfilePickerOpen(true)}
              style={[styles.actionButton, busy && styles.disabled]}
            >
              <Text style={styles.actionText}>{M.settings.vehicle.change}</Text>
            </Pressable>
          </View>
          {busy && <Text style={styles.busyHint}>{M.settings.vehicle.busyHint}</Text>}
        </View>

        <Text style={styles.sectionTitle}>{M.settings.sections.adapter}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Text style={adapter === null ? text.muted : text.body} numberOfLines={2}>
                {adapter === null ? M.settings.adapter.none : adapter.name}
              </Text>
            </View>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={(): void => setAdapterPickerOpen(true)}
                style={[styles.actionButton, busy && styles.disabled]}
              >
                <Text style={styles.actionText}>
                  {adapter === null ? M.settings.adapter.choose : M.settings.adapter.change}
                </Text>
              </Pressable>
              {adapter !== null && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={(): void => void clearAdapter()}
                  style={[styles.actionButton, busy && styles.disabled]}
                >
                  <Text style={styles.forgetText}>{M.settings.adapter.forget}</Text>
                </Pressable>
              )}
            </View>
          </View>
          {busy && <Text style={styles.busyHint}>{M.settings.adapter.busyHint}</Text>}
        </View>

        <Text style={styles.sectionTitle}>{M.settings.sections.display}</Text>
        <View style={styles.card}>
          <Text style={styles.blockLabel}>{M.settings.units.label}</Text>
          <View style={styles.segments} accessibilityRole="radiogroup">
            <UnitOption
              label={M.settings.units.metric}
              detail={M.settings.units.metricDetail}
              selected={units === 'metric'}
              onPress={(): void => handleSelectUnits('metric')}
            />
            <UnitOption
              label={M.settings.units.imperial}
              detail={M.settings.units.imperialDetail}
              selected={units === 'imperial'}
              onPress={(): void => handleSelectUnits('imperial')}
            />
          </View>
          <Text style={styles.note}>{M.settings.units.note}</Text>

          <View style={styles.divider} />

          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Text style={styles.blockLabel}>{M.settings.language.label}</Text>
              <Text style={text.body}>{M.settings.language.current}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenSystemSettings}
              style={styles.actionButton}
            >
              <Text style={styles.actionText}>{M.settings.language.openSystem}</Text>
            </Pressable>
          </View>
          <Text style={styles.note}>{M.settings.language.note}</Text>
        </View>

        <Text style={styles.sectionTitle}>{M.settings.sections.storage}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Text style={stats === null || stats.trips === 0 ? text.muted : text.body}>
                {stats === null
                  ? M.settings.storage.loading
                  : stats.trips === 0
                    ? M.settings.storage.empty
                    : M.settings.storage.summary(stats.trips, stats.approxBytes)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canDeleteAll }}
              disabled={!canDeleteAll}
              onPress={handleDeleteAllTrips}
              style={[styles.actionButton, !canDeleteAll && styles.disabled]}
            >
              <Text style={styles.forgetText}>{M.settings.storage.deleteAll}</Text>
            </Pressable>
          </View>
          {busy && <Text style={styles.busyHint}>{M.settings.storage.busyHint}</Text>}
          {storageError !== null && <Text style={text.error}>{storageError}</Text>}
        </View>

        <Text style={styles.sectionTitle}>{M.settings.sections.demo}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Text style={text.body}>
                {demo.hasDemo ? M.demo.settingsLoaded : M.demo.settingsDescription}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: demo.busy }}
              disabled={demo.busy}
              onPress={demo.hasDemo ? handleClearDemo : handleLoadDemo}
              style={[styles.actionButton, demo.busy && styles.disabled]}
            >
              <Text style={demo.hasDemo ? styles.forgetText : styles.actionText}>
                {demo.hasDemo ? M.demo.clearButton : M.demo.loadButton}
              </Text>
            </Pressable>
          </View>
          {busy && <Text style={styles.busyHint}>{M.demo.busyHint}</Text>}
          {demo.error !== null && <Text style={text.error}>{demo.error}</Text>}
        </View>

        <Text style={styles.sectionTitle}>{M.settings.sections.about}</Text>
        <View style={styles.card}>
          <Text style={text.heading}>{M.settings.about.version(appConfig.expo.version)}</Text>

          <Text style={styles.aboutSubheading}>{M.settings.about.readOnlyTitle}</Text>
          <Text style={styles.aboutBody}>{M.settings.about.readOnlyBody}</Text>

          <Text style={styles.aboutSubheading}>{M.settings.about.privacyTitle}</Text>
          <Text style={styles.aboutBody}>{M.settings.about.privacyBody}</Text>

          <Pressable
            accessibilityRole="link"
            onPress={handleOpenPrivacyPolicy}
            style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
          >
            <Text style={styles.actionText}>{M.settings.about.privacyLink}</Text>
          </Pressable>
          {linkError && <Text style={text.error}>{M.settings.about.linkFailed}</Text>}
        </View>
      </ScrollView>

      <VehicleProfilePickerSheet
        visible={profilePickerOpen}
        selectedId={profile.id}
        busy={busy}
        onSelect={handleSelectProfile}
        onClose={(): void => setProfilePickerOpen(false)}
      />
      <AdapterPickerSheet
        visible={adapterPickerOpen}
        selectedId={adapter?.id ?? null}
        onSelect={handleSelectAdapter}
        onClose={(): void => setAdapterPickerOpen(false)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1, marginTop: 12 },
  content: { paddingBottom: 32 },
  sectionTitle: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    marginTop: 20,
    marginBottom: 8,
  },
  card: {
    backgroundColor: COLORS.raised,
    borderRadius: 18,
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowMain: { flex: 1, gap: 2 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
  },
  actionButton: { paddingVertical: 6 },
  actionText: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.electric },
  forgetText: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.error },
  badge: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.electric },
  busyHint: { fontFamily: FONTS.medium, fontSize: 13, lineHeight: 19, color: COLORS.watch, marginTop: 10 },
  blockLabel: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.muted },
  segments: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.ground,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentSelected: { borderColor: COLORS.electric },
  segmentLabel: { fontFamily: FONTS.semibold, fontSize: 15, lineHeight: 21, color: COLORS.text },
  segmentDetail: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
  note: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 8 },
  divider: { height: 1, backgroundColor: COLORS.ground, marginVertical: 14 },
  aboutSubheading: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.text,
    marginTop: 14,
  },
  aboutBody: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 20, color: COLORS.muted, marginTop: 4 },
  linkRow: { marginTop: 14, paddingVertical: 4, alignSelf: 'flex-start' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});

export default SettingsScreen;
