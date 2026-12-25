import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS } from '../theme';

/** Tabs as plain words; the open one is underlined in the engine colour. */
export const TabBar = ({ state, descriptors, navigation }: BottomTabBarProps): React.JSX.Element => {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {state.routes.map((route, index): React.JSX.Element => {
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={(): void => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
            }}
          >
            <View style={[styles.mark, focused && styles.markOn]}>
              <Text
                style={[styles.label, focused && styles.labelOn]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
              >
                {descriptors[route.key]?.options.title ?? route.name}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingHorizontal: 8, backgroundColor: COLORS.ground },
  tab: { flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  mark: { paddingVertical: 4, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  markOn: { borderBottomColor: COLORS.engine },
  label: { fontFamily: FONTS.medium, fontSize: 13, color: COLORS.muted },
  labelOn: { fontFamily: FONTS.semibold, color: COLORS.text },
});
