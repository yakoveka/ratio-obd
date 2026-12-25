/** The few pieces every screen shares: the page frame, its text styles and the button. */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, GUTTER } from '../theme';

export interface ScreenProps {
  children: React.ReactNode;
}

/** A page below the status bar, on the theme's ground. */
export const Screen = ({ children }: ScreenProps): React.JSX.Element => {
  const insets = useSafeAreaInsets();
  return <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>{children}</View>;
};

export interface ButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}

/** The one action of a screen. */
export const Button = ({ title, onPress, disabled = false }: ButtonProps): React.JSX.Element => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
  >
    <Text style={styles.buttonText}>{title}</Text>
  </Pressable>
);

/** Text styles shared by the screens. */
export const text = StyleSheet.create({
  title: { fontFamily: FONTS.semibold, fontSize: 30, lineHeight: 38, color: COLORS.text },
  heading: { fontFamily: FONTS.semibold, fontSize: 19, lineHeight: 26, color: COLORS.text },
  body: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 23, color: COLORS.text },
  value: {
    fontFamily: FONTS.semibold,
    fontSize: 16,
    lineHeight: 23,
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  muted: { fontFamily: FONTS.regular, fontSize: 15, lineHeight: 21, color: COLORS.muted },
  error: { fontFamily: FONTS.medium, fontSize: 15, lineHeight: 21, color: COLORS.error, marginTop: 8 },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.ground, paddingHorizontal: GUTTER },
  button: {
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: COLORS.text,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.4 },
  buttonText: { fontFamily: FONTS.semibold, fontSize: 17, color: COLORS.ground },
});
