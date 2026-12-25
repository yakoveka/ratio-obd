import { openDatabaseAsync } from 'expo-sqlite';
import { migrate, type SqlDb } from './Database';

/** Opens the app's trip database (`trips.db`) and brings its schema up to date. */
export const openTripDb = async (): Promise<SqlDb> => {
  const db = await openDatabaseAsync('trips.db');
  await migrate(db);
  return db;
};
