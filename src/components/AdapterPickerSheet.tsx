import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Fault } from '../core/obd/fault';
import { getBleManager } from '../hooks/useLiveSession';
import { M } from '../i18n';
import type { DiscoveredAdapter, SavedAdapter } from '../services/ble/adapters';
import { scanAdapters } from '../services/ble/Transport';
import { COLORS, FONTS, GUTTER } from '../theme';
import { Button, text } from './ui';

export interface AdapterPickerSheetProps {
  visible: boolean;
  selectedId: string | null;
  onSelect: (adapter: SavedAdapter) => void;
  onClose: () => void;
}

/** Bottom sheet that scans for nearby BLE peripherals and lets the user pick an OBD-II adapter. */
export const AdapterPickerSheet = ({
  visible,
  selectedId,
  onSelect,
  onClose,
}: AdapterPickerSheetProps): React.JSX.Element => {
  const [devices, setDevices] = useState<DiscoveredAdapter[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<Fault | null>(null);
  const [scanNonce, setScanNonce] = useState(0);

  useEffect((): (() => void) | undefined => {
    if (!visible) return undefined;
    const controller = new AbortController();
    setDevices([]);
    setError(null);
    setScanning(true);
    scanAdapters(
      getBleManager(),
      (list: DiscoveredAdapter[]): void => {
        if (!controller.signal.aborted) setDevices(list);
      },
      (fault: Fault): void => {
        if (!controller.signal.aborted) setError(fault);
      },
      controller.signal,
    ).finally((): void => {
      if (!controller.signal.aborted) setScanning(false);
    });
    return (): void => {
      controller.abort();
    };
  }, [visible, scanNonce]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* A sibling, not a parent: taps on the sheet must not bubble up and close it. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <Text style={text.title}>{M.adapterPicker.title}</Text>
          <View style={styles.statusRow}>
            <Text style={[text.muted, styles.statusText]}>
              {scanning ? M.adapterPicker.scanning : M.adapterPicker.scanDone}
            </Text>
            {!scanning && (
              <Pressable
                accessibilityRole="button"
                onPress={(): void => setScanNonce((n: number): number => n + 1)}
              >
                <Text style={styles.rescan}>{M.adapterPicker.scanAgain}</Text>
              </Pressable>
            )}
          </View>
          {error !== null && <Text style={text.error}>{M.fault(error)}</Text>}
          <ScrollView style={styles.list}>
            {devices.length === 0 && !scanning && error === null ? (
              <Text style={text.muted}>{M.adapterPicker.empty}</Text>
            ) : (
              devices.map((device: DiscoveredAdapter): React.JSX.Element => {
                const selected = device.id === selectedId;
                return (
                  <Pressable
                    key={device.id}
                    accessibilityRole="button"
                    onPress={(): void => onSelect({ id: device.id, name: device.name })}
                    style={({ pressed }) => [
                      styles.item,
                      selected && styles.itemSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.itemMain}>
                      <Text style={text.body}>{device.name}</Text>
                      {device.likelyObd && (
                        <Text style={styles.badge}>{M.adapterPicker.obdBadge}</Text>
                      )}
                    </View>
                    {device.rssi !== null && (
                      <Text style={text.muted}>
                        {M.adapterPicker.signal(M.num.fixed(device.rssi, 0))}
                      </Text>
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          <Button title={M.adapterPicker.close} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.raised,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: GUTTER,
    paddingBottom: 36,
    maxHeight: '80%',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 8,
  },
  statusText: { flex: 1 },
  rescan: { fontFamily: FONTS.semibold, fontSize: 15, color: COLORS.electric },
  list: { marginTop: 16 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: COLORS.ground,
    marginBottom: 10,
  },
  itemSelected: { borderWidth: 1, borderColor: COLORS.electric },
  itemMain: { flex: 1, gap: 2 },
  badge: { fontFamily: FONTS.semibold, fontSize: 13, color: COLORS.electric },
  pressed: { opacity: 0.8 },
});
