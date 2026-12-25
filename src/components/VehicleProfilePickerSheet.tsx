import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { VehicleProfile } from '../core/vehicles/generic';
import { VEHICLE_PROFILES } from '../core/vehicles/registry';
import { M } from '../i18n';
import { COLORS, FONTS, GUTTER } from '../theme';
import { Button, text } from './ui';

export interface VehicleProfilePickerSheetProps {
  visible: boolean;
  selectedId: string;
  busy?: boolean;
  onSelect: (profileId: string) => void;
  onClose: () => void;
}

/** Bottom sheet listing all registered vehicle profiles so the user can switch the active car. */
export const VehicleProfilePickerSheet = ({
  visible,
  selectedId,
  busy = false,
  onSelect,
  onClose,
}: VehicleProfilePickerSheetProps): React.JSX.Element => {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* A sibling, not a parent: taps on the sheet must not bubble up and close it. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <Text style={text.title}>{M.vehiclePicker.title}</Text>
          <Text style={[text.muted, styles.subtitle]}>{M.vehiclePicker.subtitle}</Text>
          {busy && <Text style={styles.busyHint}>{M.vehiclePicker.busyHint}</Text>}
          <ScrollView style={styles.list}>
            {VEHICLE_PROFILES.map((profile: VehicleProfile): React.JSX.Element => {
              const selected = profile.id === selectedId;
              const isGeneric = profile.ecus.length === 0 && profile.gears.length === 0;
              return (
                <Pressable
                  key={profile.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={(): void => onSelect(profile.id)}
                  style={({ pressed }) => [
                    styles.item,
                    selected && styles.itemSelected,
                    busy && styles.disabled,
                    pressed && !busy && styles.pressed,
                  ]}
                >
                  <View style={styles.itemMain}>
                    <Text style={text.body}>{profile.name}</Text>
                    <Text style={isGeneric ? text.muted : styles.badge}>
                      {isGeneric ? M.vehiclePicker.genericBadge : M.vehiclePicker.tunedBadge}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <Button title={M.vehiclePicker.close} onPress={onClose} />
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
  subtitle: { marginTop: 8 },
  busyHint: { fontFamily: FONTS.medium, fontSize: 14, lineHeight: 20, color: COLORS.watch, marginTop: 8 },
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
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
});
