/**
 * Adapter store against real SQLite (`node:sqlite`): initial load, selection persistence across restarts, and clear.
 */

import { openNodeDb } from '../../test/nodeSqlite';
import { migrate, type SqlDb } from '../services/storage/Database';
import { createAdapterStore } from './adapter';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('createAdapterStore', () => {
  it('loads null on a fresh database', async () => {
    const db = await openDb();
    const store = createAdapterStore(async () => db);

    expect(await store.getState().load()).toBeNull();
    expect(store.getState().loaded).toBe(true);
    expect(store.getState().adapter).toBeNull();
  });

  it('persists a selected adapter and reloads it in a fresh store', async () => {
    const db = await openDb();
    const first = createAdapterStore(async () => db);
    await first.getState().select({ id: 'ble-42', name: 'OBDLink CX' });
    expect(first.getState().adapter).toEqual({ id: 'ble-42', name: 'OBDLink CX' });

    const second = createAdapterStore(async () => db);
    expect(await second.getState().load()).toEqual({ id: 'ble-42', name: 'OBDLink CX' });
    expect(second.getState().adapter).toEqual({ id: 'ble-42', name: 'OBDLink CX' });
  });

  it('clears the saved adapter in memory and SQLite', async () => {
    const db = await openDb();
    const store = createAdapterStore(async () => db);
    await store.getState().select({ id: 'ble-1', name: 'Veepeak' });
    await store.getState().clear();
    expect(store.getState().adapter).toBeNull();

    const reloaded = createAdapterStore(async () => db);
    expect(await reloaded.getState().load()).toBeNull();
  });
});
