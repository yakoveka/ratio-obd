import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Messages } from '../../core/i18n/en';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../../core/i18n/units';
import type { ScanResult } from '../../core/obd/scan';
import { scanHtml } from '../../core/report/scanReport';
import type { VehicleProfile } from '../../core/vehicles/generic';
import { folderName } from '../storage/Export';

/** Writes the scan as one HTML file to the cache and opens the share sheet. */
export const shareScan = async (
  result: ScanResult,
  profile: VehicleProfile,
  m: Messages,
  units: UnitSystem = DEFAULT_UNIT_SYSTEM,
): Promise<void> => {
  const dir = new Directory(Paths.cache, 'scans');
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, `scan-${folderName(result.readAt)}.html`);
  if (file.exists) file.delete();
  file.create();
  await file.write(scanHtml(result, profile, m, units));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/html',
    UTI: 'public.html',
    dialogTitle: m.scanScreen.shareDialog,
  });
};
