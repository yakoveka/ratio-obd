/**
 * Persisted app settings stored in the SQLite `settings` table (`key` -> JSON/text `value`).
 *
 * Values are validated with Zod on read so corrupted or outdated rows fail safely back to `null`.
 */

import { z } from 'zod';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../../core/i18n/units';
import type { SqlDb } from './Database';

/** A BLE OBD-II adapter chosen by the user and persisted across launches. */
export const SavedAdapterSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});

export type SavedAdapter = z.infer<typeof SavedAdapterSchema>;

const ADAPTER_KEY = 'ble_adapter';
const VEHICLE_PROFILE_KEY = 'vehicle_profile';
const UNIT_SYSTEM_KEY = 'unit_system';

const ProfileIdSchema = z.string().min(1);

/** Preferred display unit system persisted across launches. */
export const UnitSystemSchema: z.ZodType<UnitSystem> = z.enum(['metric', 'imperial']);

/** Reads one raw setting value, or `null` when absent. */
export const getSetting = async (db: SqlDb, key: string): Promise<string | null> => {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row?.value ?? null;
};

/** Inserts or replaces one raw setting value. */
export const setSetting = async (db: SqlDb, key: string, value: string): Promise<void> => {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
};

/** Deletes one setting key; no-op when absent. */
export const deleteSetting = async (db: SqlDb, key: string): Promise<void> => {
  await db.runAsync('DELETE FROM settings WHERE key = ?', [key]);
};

/** Loads the saved BLE adapter, or `null` when none is saved or the stored JSON is invalid. */
export const loadSavedAdapter = async (db: SqlDb): Promise<SavedAdapter | null> => {
  const raw = await getSetting(db, ADAPTER_KEY);
  if (raw === null) return null;
  try {
    const parsed = SavedAdapterSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

/** Persists the user's selected BLE adapter. */
export const saveAdapter = async (db: SqlDb, adapter: SavedAdapter): Promise<void> => {
  const valid = SavedAdapterSchema.parse(adapter);
  await setSetting(db, ADAPTER_KEY, JSON.stringify(valid));
};

/** Clears the saved BLE adapter. */
export const clearSavedAdapter = async (db: SqlDb): Promise<void> => {
  await deleteSetting(db, ADAPTER_KEY);
};

/** Loads the saved vehicle profile id, or `null` when none is saved or the stored value is empty. */
export const loadSavedVehicleProfileId = async (db: SqlDb): Promise<string | null> => {
  const raw = await getSetting(db, VEHICLE_PROFILE_KEY);
  if (raw === null) return null;
  const parsed = ProfileIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

/** Persists the user's selected vehicle profile id. */
export const saveVehicleProfileId = async (db: SqlDb, profileId: string): Promise<void> => {
  const valid = ProfileIdSchema.parse(profileId);
  await setSetting(db, VEHICLE_PROFILE_KEY, valid);
};

/** Loads the saved display unit system, defaulting to `'metric'` when absent or invalid. */
export const loadUnitSystem = async (db: SqlDb): Promise<UnitSystem> => {
  const raw = await getSetting(db, UNIT_SYSTEM_KEY);
  if (raw === null) return DEFAULT_UNIT_SYSTEM;
  const parsed = UnitSystemSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_UNIT_SYSTEM;
};

/** Persists the user's preferred display unit system. */
export const saveUnitSystem = async (db: SqlDb, units: UnitSystem): Promise<void> => {
  const valid = UnitSystemSchema.parse(units);
  await setSetting(db, UNIT_SYSTEM_KEY, valid);
};
