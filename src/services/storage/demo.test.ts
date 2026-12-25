import { EN } from '../../core/i18n/en';
import { GENERIC } from '../../core/vehicles/generic';
import { GP5 } from '../../core/vehicles/gp5';
import { openNodeDb } from '../../../test/nodeSqlite';
import { createTrip, endTrip, getTripStorageStats, migrate, type SqlDb } from './Database';
import { clearDemoTrips, countDemoTrips, loadDemoTrips } from './demo';
import { listTrips } from './Export';
import { latestTripHealth, loadTrends } from './health';
import { loadTimeline } from './timeline';

const FIXED_NOW = (): Date => new Date('2026-12-25T18:00:00.000Z');
const REAL_TRIP = 'real-trip-1';

const openDb = async (): Promise<SqlDb> => {
  const db = openNodeDb();
  await migrate(db);
  return db;
};

describe('demo trip storage', () => {
  it('loads 3 demo trips with summaries, prints, timelines, health, and trends, and is idempotent on reload', async () => {
    const db = await openDb();
    expect(await countDemoTrips(db)).toBe(0);

    const inserted = await loadDemoTrips(db, GP5, FIXED_NOW);
    expect(inserted).toBe(3);
    expect(await countDemoTrips(db)).toBe(3);

    // Reloading replaces cleanly without duplicating rows.
    await loadDemoTrips(db, GP5, FIXED_NOW);
    expect(await countDemoTrips(db)).toBe(3);

    const trips = await listTrips(db);
    expect(trips).toHaveLength(3);
    expect(trips.every((t): boolean => t.isDemo)).toBe(true);
    expect(trips.every((t): boolean => t.summary !== null && t.print !== null)).toBe(true);

    const newest = trips[0]!;
    const timeline = await loadTimeline(db, newest.id, GP5);
    expect(timeline).not.toBeNull();
    expect(timeline?.durationS).toBeGreaterThan(300);

    const health = await latestTripHealth(db, GP5, EN);
    expect(health?.isDemo).toBe(true);
    expect(health?.checks).toHaveLength(8);
    expect(health?.checks.every((c): boolean => c.status === 'green')).toBe(true);

    let trendCount = 0;
    await loadTrends(db, GP5, (points): void => {
      trendCount = points.length;
    });
    expect(trendCount).toBe(3);

    const stats = await getTripStorageStats(db);
    expect(stats.trips).toBe(3);
    expect(stats.demoTrips).toBe(3);
  });

  it('clears demo trips cleanly without affecting real recorded trips or settings', async () => {
    const db = await openDb();
    await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?)', ['unit_system', 'imperial']);
    await createTrip(db, REAL_TRIP, '2026-12-20T09:00:00.000Z');
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [REAL_TRIP, 1797757200, '7E8', '31', 'distance_since_clear', 500, 'km'],
    );
    await endTrip(db, REAL_TRIP, '2026-12-20T09:20:00.000Z');

    await loadDemoTrips(db, GENERIC, FIXED_NOW);
    const statsBefore = await getTripStorageStats(db);
    expect(statsBefore.trips).toBe(4);
    expect(statsBefore.demoTrips).toBe(3);

    const removed = await clearDemoTrips(db);
    expect(removed).toBe(3);
    expect(await countDemoTrips(db)).toBe(0);

    const remaining = await listTrips(db);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe(REAL_TRIP);
    expect(remaining[0]?.isDemo).toBe(false);
    expect(remaining[0]?.readings).toBe(1);

    const setting = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['unit_system']);
    expect(setting?.value).toBe('imperial');
  });

  it('isolates distance_since_clear baselines between demo trips and real trips', async () => {
    const db = await openDb();
    await loadDemoTrips(db, GENERIC, FIXED_NOW);

    // Add a newer real trip with a much lower distance_since_clear (500 km vs demo's 12340 km).
    await createTrip(db, REAL_TRIP, '2026-12-26T09:00:00.000Z');
    await db.runAsync(
      'INSERT INTO readings (trip_id, t, ecu, pid, name, value, unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [REAL_TRIP, 1798275600, '7E8', '31', 'distance_since_clear', 500, 'km'],
    );
    await endTrip(db, REAL_TRIP, '2026-12-26T09:20:00.000Z');

    const health = await latestTripHealth(db, GENERIC, EN);
    expect(health?.tripId).toBe(REAL_TRIP);
    expect(health?.isDemo).toBe(false);
    // Must not flag 'watch' against the demo trip's 12340 km: no prior real trip exists.
    const distance = health?.checks.find((c): boolean => c.id === 'distance');
    expect(distance?.status).toBe('unknown');
  });
});
