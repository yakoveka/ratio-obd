import React from 'react';
import { Text } from 'react-native';
import { Screen, text } from '../components/ui';
import { M } from '../i18n';

const SettingsScreen = (): React.JSX.Element => {
  return (
    <Screen>
      <Text style={text.title}>{M.settings.title}</Text>
      <Text style={text.muted}>{M.settings.placeholder}</Text>
    </Screen>
  );
};

export default SettingsScreen;
