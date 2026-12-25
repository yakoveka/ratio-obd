import React from 'react';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import DashboardScreen from './screens/DashboardScreen';
import TripHistoryScreen from './screens/TripHistoryScreen';
import HealthScreen from './screens/HealthScreen';
import ScanScreen from './screens/ScanScreen';
import SettingsScreen from './screens/SettingsScreen';
import ConnectScreen from './screens/ConnectScreen';
import { TabBar } from './components/TabBar';
import { M } from './i18n';
import { COLORS } from './theme';

type RootTabParamList = {
  Connect: undefined;
  Dashboard: undefined;
  TripHistory: undefined;
  Health: undefined;
  Scan: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.ground,
    card: COLORS.ground,
    border: COLORS.raised,
    text: COLORS.text,
    primary: COLORS.engine,
  },
};

const App = (): React.JSX.Element => {
  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style="light" />
      <Tab.Navigator
        screenOptions={{ headerShown: false }}
        tabBar={(props: BottomTabBarProps): React.JSX.Element => <TabBar {...props} />}
      >
        <Tab.Screen
          name="Connect"
          component={ConnectScreen}
          options={{ title: M.tabs.connect }}
        />
        <Tab.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{ title: M.tabs.dashboard }}
        />
        <Tab.Screen
          name="TripHistory"
          component={TripHistoryScreen}
          options={{ title: M.tabs.trips }}
        />
        <Tab.Screen
          name="Health"
          component={HealthScreen}
          options={{ title: M.tabs.health }}
        />
        <Tab.Screen
          name="Scan"
          component={ScanScreen}
          options={{ title: M.tabs.scan }}
        />
        <Tab.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: M.tabs.settings }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
};

export default App;
