/**
 * Unit system store against real SQLite (`node:sqlite`): initial load, selection, and in-flight load race safety.
 */

import { openNodeDb } from '../../test/nodeSqlite';
import { migrate, type SqlDb } from '../services/storage/Database';
import { loadUnitSystem, saveUnitSystem } from '../services/storage/Settings';
import { createUnitSystemStore } from './unitSystem';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('createUnitSystemStore', () => {
  it('loads the saved unit system from SQLite', async () => {
    const db = await openDb();
    await saveUnitSystem(db, 'imperial');
    const store = createUnitSystemStore(() => Promise.resolve(db));
    expect(store.getState().units).toBe('metric');
    expect(store.getState().loaded).toBe(false);
    expect(await store.getState().load()).toBe('imperial');
    expect(store.getState().units).toBe('imperial');
    expect(store.getState().loaded).toBe(true);
  });

  it('persists unit changes to SQLite', async () => {
    const db = await openDb();
    const store = createUnitSystemStore(() => Promise.resolve(db));
    await store.getState().select('imperial');
    expect(store.getState().units).toBe('imperial');
    expect(await loadUnitSystem(db)).toBe('imperial');
    await store.getState().select('metric');
    expect(store.getState().units).toBe('metric');
    expect(await loadUnitSystem(db)).toBe('metric');
  });

  it('keeps a selection made while the initial load is in flight', async () => {
    const db = await openDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = createUnitSystemStore(async () => {
      await gate;
      return db;
    });
    const loadPromise = store.getState().load();
    const selectPromise = store.getState().select('imperial');
    release();
    await Promise.all([loadPromise, selectPromise]);
    expect(store.getState().units).toBe('imperial');
  });
});
