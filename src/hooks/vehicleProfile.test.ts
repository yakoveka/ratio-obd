/**
 * Vehicle profile store against real SQLite (`node:sqlite`): fresh-install default, persistence across restarts,
 * unknown-id fallback, busy guard, and cached trip analysis invalidation on switch.
 */

import { openNodeDb } from '../../test/nodeSqlite';
import { GENERIC } from '../core/vehicles/generic';
import { GP5 } from '../core/vehicles/gp5';
import { createTrip, endTrip, migrate, type SqlDb } from '../services/storage/Database';
import { listTrips } from '../services/storage/Export';
import { setSetting } from '../services/storage/Settings';
import { fillSummaries } from '../services/storage/summaries';
import { createVehicleProfileStore } from './vehicleProfile';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('createVehicleProfileStore', () => {
  it('defaults to Generic OBD-II on a fresh database', async () => {
    const db = await openDb();
    const store = createVehicleProfileStore(async () => db);

    expect(store.getState().profile).toBe(GENERIC);
    expect(await store.getState().load()).toBe(GENERIC);
    expect(store.getState().loaded).toBe(true);
    expect(store.getState().profile).toBe(GENERIC);
  });

  it('persists a selected profile and reloads it in a fresh store', async () => {
    const db = await openDb();
    const first = createVehicleProfileStore(async () => db);

    expect(await first.getState().select('gp5')).toBe(true);
    expect(first.getState().profile).toBe(GP5);

    const second = createVehicleProfileStore(async () => db);
    expect(await second.getState().load()).toBe(GP5);
    expect(second.getState().profile).toBe(GP5);
  });

  it('falls back to Generic OBD-II when the stored id is unknown', async () => {
    const db = await openDb();
    await setSetting(db, 'vehicle_profile', 'retired-model');
    const store = createVehicleProfileStore(async () => db);

    expect(await store.getState().load()).toBe(GENERIC);
    expect(store.getState().profile).toBe(GENERIC);
  });

  it('rejects unknown profile ids without mutating state', async () => {
    const db = await openDb();
    const store = createVehicleProfileStore(async () => db);
    await store.getState().load();

    expect(await store.getState().select('no-such-car')).toBe(false);
    expect(store.getState().profile).toBe(GENERIC);
  });

  it('blocks switching while busy and allows it once idle', async () => {
    const db = await openDb();
    let busy = true;
    const store = createVehicleProfileStore(async () => db, { isBusy: () => busy });
    await store.getState().load();

    expect(await store.getState().select('gp5')).toBe(false);
    expect(store.getState().profile).toBe(GENERIC);

    busy = false;
    expect(await store.getState().select('gp5')).toBe(true);
    expect(store.getState().profile).toBe(GP5);
  });

  it('clears cached trip summaries and prints when switching profiles', async () => {
    const db = await openDb();
    await createTrip(db, 'trip-1', '2026-11-17T09:00:00.000Z');
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)',
      ['trip-1', 0, '0E', '0C', 'rpm', 1000, 'rpm', 'trip-1', 1, '0E', '0D', 'speed', 30, 'km/h'],
    );
    await endTrip(db, 'trip-1', '2026-11-17T09:05:00.000Z');
    await fillSummaries(db, GENERIC);
    expect((await listTrips(db))[0]?.summary).not.toBeNull();

    const store = createVehicleProfileStore(async () => db);
    await store.getState().load();
    await store.getState().select('gp5');

    const [trip] = await listTrips(db);
    expect(trip?.summary).toBeNull();
    expect(trip?.print).toBeNull();
  });
});
