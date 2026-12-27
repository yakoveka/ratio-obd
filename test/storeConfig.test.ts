import fs from 'node:fs';
import path from 'node:path';
import appConfig from '../app.json';
import pkg from '../package.json';

const ROOT = path.resolve(__dirname, '..');

describe('store release configuration (APP-36)', () => {
  it('syncs app version at 1.0.0 with explicit store build numbers', () => {
    expect(appConfig.expo.version).toBe('1.0.0');
    expect(pkg.version).toBe(appConfig.expo.version);
    expect(appConfig.expo.ios.buildNumber).toBe('1');
    expect(appConfig.expo.android.versionCode).toBe(1);
  });

  it('declares iOS export compliance as exempt', () => {
    expect(appConfig.expo.ios.infoPlist.ITSAppUsesNonExemptEncryption).toBe(false);
  });

  it('configures BLE plugin without iOS background modes and with Android neverForLocation', () => {
    const plugins: readonly unknown[] = appConfig.expo.plugins;
    const blePlugin = plugins.find(
      (entry): entry is [string, Record<string, unknown>] =>
        Array.isArray(entry) && entry[0] === 'react-native-ble-plx' && typeof entry[1] === 'object' && entry[1] !== null,
    );
    expect(blePlugin).toBeDefined();
    const props = blePlugin?.[1];
    expect(props?.['isBackgroundEnabled']).toBe(false);
    expect(props?.['neverForLocation']).toBe(true);
    expect(props?.['modes']).toBeUndefined();
  });

  it('points Settings privacy link to the hosted GitHub Pages privacy page', () => {
    const settingsSource = fs.readFileSync(
      path.join(ROOT, 'src/screens/SettingsScreen.tsx'),
      'utf8',
    );
    expect(settingsSource).toContain(
      "export const PRIVACY_POLICY_URL = 'https://yakoveka.github.io/ratio-obd/privacy';",
    );

    const privacyHtml = fs.readFileSync(path.join(ROOT, 'docs/privacy/index.html'), 'utf8');
    const supportHtml = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    expect(privacyHtml).not.toMatch(/<script/i);
    expect(supportHtml).not.toMatch(/<script/i);
    expect(privacyHtml).toContain('Ratio OBD');
    expect(privacyHtml).toContain('Политика конфиденциальности');
  });
});
