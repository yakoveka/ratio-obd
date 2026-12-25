/**
 * Persisted settings against real SQLite (`node:sqlite`): key-value round-trips and Zod-validated adapter storage.
 */

import { openNodeDb } from '../../../test/nodeSqlite';
import { migrate, type SqlDb } from './Database';
import {
  clearSavedAdapter,
  deleteSetting,
  getSetting,
  loadSavedAdapter,
  loadSavedVehicleProfileId,
  loadUnitSystem,
  saveAdapter,
  saveUnitSystem,
  saveVehicleProfileId,
  setSetting,
} from './Settings';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('settings key-value helpers', () => {
  it('reads, updates and deletes a setting', async () => {
    const db = await openDb();
    expect(await getSetting(db, 'k')).toBeNull();
    await setSetting(db, 'k', 'one');
    expect(await getSetting(db, 'k')).toBe('one');
    await setSetting(db, 'k', 'two');
    expect(await getSetting(db, 'k')).toBe('two');
    await deleteSetting(db, 'k');
    expect(await getSetting(db, 'k')).toBeNull();
  });
});

describe('saved adapter persistence', () => {
  it('returns null when no adapter is saved', async () => {
    const db = await openDb();
    expect(await loadSavedAdapter(db)).toBeNull();
  });

  it('round-trips and overwrites the saved adapter', async () => {
    const db = await openDb();
    await saveAdapter(db, { id: 'dev-1', name: 'Veepeak' });
    expect(await loadSavedAdapter(db)).toEqual({ id: 'dev-1', name: 'Veepeak' });
    await saveAdapter(db, { id: 'dev-2', name: 'OBDLink CX' });
    expect(await loadSavedAdapter(db)).toEqual({ id: 'dev-2', name: 'OBDLink CX' });
    await clearSavedAdapter(db);
    expect(await loadSavedAdapter(db)).toBeNull();
  });

  it('returns null when stored adapter data is malformed', async () => {
    const db = await openDb();
    await setSetting(db, 'ble_adapter', 'not-json');
    expect(await loadSavedAdapter(db)).toBeNull();
    await setSetting(db, 'ble_adapter', JSON.stringify({ id: '', name: 'Bad' }));
    expect(await loadSavedAdapter(db)).toBeNull();
  });
});

describe('saved vehicle profile persistence', () => {
  it('returns null when no vehicle profile is saved', async () => {
    const db = await openDb();
    expect(await loadSavedVehicleProfileId(db)).toBeNull();
  });

  it('round-trips and overwrites the saved vehicle profile id', async () => {
    const db = await openDb();
    await saveVehicleProfileId(db, 'gp5');
    expect(await loadSavedVehicleProfileId(db)).toBe('gp5');
    await saveVehicleProfileId(db, 'generic');
    expect(await loadSavedVehicleProfileId(db)).toBe('generic');
  });

  it('returns null for an empty stored value and rejects saving an empty id', async () => {
    const db = await openDb();
    await setSetting(db, 'vehicle_profile', '');
    expect(await loadSavedVehicleProfileId(db)).toBeNull();
    await expect(saveVehicleProfileId(db, '')).rejects.toThrow();
  });
});

describe('unit system persistence', () => {
  it('defaults to metric when unset or invalid', async () => {
    const db = await openDb();
    expect(await loadUnitSystem(db)).toBe('metric');
    await setSetting(db, 'unit_system', 'furlongs');
    expect(await loadUnitSystem(db)).toBe('metric');
  });

  it('round-trips metric and imperial preferences', async () => {
    const db = await openDb();
    await saveUnitSystem(db, 'imperial');
    expect(await loadUnitSystem(db)).toBe('imperial');
    await saveUnitSystem(db, 'metric');
    expect(await loadUnitSystem(db)).toBe('metric');
  });
});
