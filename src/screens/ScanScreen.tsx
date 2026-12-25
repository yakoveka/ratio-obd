import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import type { ScanLine, ScanSection } from '../core/report/scanReport';
import { scanSections } from '../core/report/scanReport';
import { useAdapter } from '../hooks/useAdapter';
import { useLiveSession } from '../hooks/useLiveSession';
import { useScan } from '../hooks/useScan';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile } from '../hooks/useVehicleProfile';
import { AdapterPickerSheet } from '../components/AdapterPickerSheet';
import { Button, Screen, text } from '../components/ui';
import { M } from '../i18n';
import type { SavedAdapter } from '../services/storage/Settings';
import { COLORS, FONTS } from '../theme';

const ScanScreen = (): React.JSX.Element => {
  const scan = useScan();
  const live = useLiveSession();
  const { profile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const { adapter, select: selectAdapter } = useAdapter();
  const [pickerOpen, setPickerOpen] = useState(false);
  const liveBusy = live.status === 'connecting' || live.status === 'live' || live.status === 'reconnecting';
  const scanning = scan.status === 'scanning';
  const sections = useMemo(
    (): ScanSection[] => (scan.result === null ? [] : scanSections(scan.result, profile, M, units)),
    [scan.result, profile, units],
  );
  const readAt = sections[0]?.lines[0]?.value ?? '';

  const handleSelectAdapter = (picked: SavedAdapter): void => {
    setPickerOpen(false);
    void selectAdapter(picked).then((): void => {
      void scan.run();
    });
  };

  return (
    <Screen>
      <ScrollView>
        <Text style={text.title}>{M.scanScreen.title}</Text>
        <Text style={text.muted}>{M.scanScreen.intro}</Text>
        <Button
          title={scanning ? M.scanScreen.scanning : M.scanScreen.run}
          disabled={scanning || liveBusy}
          onPress={(): void => {
            if (adapter === null) setPickerOpen(true);
            else void scan.run();
          }}
        />
        {liveBusy && <Text style={styles.hint}>{M.scanScreen.busy}</Text>}
        {scan.error !== null && <Text style={text.error}>{M.fault(scan.error)}</Text>}
        {scan.shareError !== null && <Text style={text.error}>{scan.shareError}</Text>}
        {scan.result !== null && (
          <>
            {sections.map(
              (section: ScanSection): React.JSX.Element => (
                <View key={section.title} style={styles.section}>
                  <Text style={text.heading}>{section.title}</Text>
                  {section.note !== null && <Text style={styles.note}>{section.note}</Text>}
                  {section.lines.map(
                    (line: ScanLine, i: number): React.JSX.Element => (
                      <View key={`${line.label}-${i}`} style={styles.line}>
                        <Text style={text.muted}>{line.label}</Text>
                        <Text style={text.value}>{line.value}</Text>
                        {line.note !== null && <Text style={styles.note}>{line.note}</Text>}
                      </View>
                    ),
                  )}
                </View>
              ),
            )}
            <Button title={M.scanScreen.share} onPress={scan.share} />
            <Text style={styles.footer}>{M.scanScreen.footer(readAt)}</Text>
          </>
        )}
      </ScrollView>
      <AdapterPickerSheet
        visible={pickerOpen}
        selectedId={adapter?.id ?? null}
        onSelect={handleSelectAdapter}
        onClose={(): void => setPickerOpen(false)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  hint: { ...StyleSheet.flatten(text.muted), marginTop: 8 },
  section: { marginTop: 28 },
  line: { marginTop: 8 },
  note: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
  footer: { ...StyleSheet.flatten(text.muted), marginTop: 16, marginBottom: 20 },
});

export default ScanScreen;
