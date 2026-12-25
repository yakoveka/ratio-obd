import React from 'react';
import { Modal, Pressable, ScrollView, Text, View, StyleSheet } from 'react-native';
import { glossaryEntry } from '../core/obd/glossary';
import type { GlossaryBasis, GlossaryLine } from '../core/obd/glossary';
import { useUnitSystem } from '../hooks/useUnitSystem';
import { useVehicleProfile } from '../hooks/useVehicleProfile';
import { M } from '../i18n';
import { COLORS, FONTS, GUTTER } from '../theme';
import { Button, text } from './ui';

export interface GlossarySheetProps {
  /** Value name to explain; `null` keeps the sheet closed. */
  name: string | null;
  onClose: () => void;
}

const BADGE_COLOR: Readonly<Record<GlossaryBasis, string>> = {
  measured: COLORS.electric,
  textbook: COLORS.muted,
  hypothesis: COLORS.watch,
};

/** Bottom sheet with the plain-words glossary entry for one value. */
export const GlossarySheet = ({ name, onClose }: GlossarySheetProps): React.JSX.Element => {
  const { profile } = useVehicleProfile();
  const { units } = useUnitSystem();
  const entry = name === null ? null : glossaryEntry(name, profile, M, units);

  return (
    <Modal visible={name !== null} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* A sibling, not a parent: taps on the sheet must not bubble up and close it. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <ScrollView>
            <Text style={text.title}>{entry === null ? name : entry.label}</Text>
            {name !== null && <Text style={text.muted}>{name}</Text>}
            {entry === null ? (
              <Text style={styles.what}>{M.glossarySheet.missing}</Text>
            ) : (
              <>
                <Text style={styles.what}>{entry.what}</Text>
                <Text style={styles.heading}>{M.glossarySheet.normal}</Text>
                {entry.lines.length === 0 ? (
                  <Text style={text.body}>{M.glossarySheet.noRange}</Text>
                ) : (
                  entry.lines.map(
                    (line: GlossaryLine, index: number): React.JSX.Element => (
                      <View key={index} style={styles.lineBlock}>
                        <Text style={[styles.badge, { color: BADGE_COLOR[line.basis] }]}>{M.basis[line.basis]}</Text>
                        <Text style={text.body}>{line.text}</Text>
                        {line.source !== null && <Text style={styles.source}>{line.source}</Text>}
                      </View>
                    ),
                  )
                )}
                {entry.outside !== null && (
                  <>
                    <Text style={styles.heading}>{M.glossarySheet.outside}</Text>
                    <Text style={text.body}>{entry.outside}</Text>
                  </>
                )}
              </>
            )}
          </ScrollView>
          <Button title={M.glossarySheet.close} onPress={onClose} />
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
  what: { ...StyleSheet.flatten(text.body), marginTop: 12 },
  heading: { ...StyleSheet.flatten(text.heading), marginTop: 24 },
  lineBlock: { marginTop: 12 },
  badge: { fontFamily: FONTS.semibold, fontSize: 14, lineHeight: 20 },
  source: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
});
