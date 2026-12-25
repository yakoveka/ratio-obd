/**
 * The node:sqlite stand-in for expo-sqlite's async API, so storage can be tested against a real SQLite under Jest
 * (expo-sqlite itself cannot be imported at runtime there).
 */

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SqlDb } from '../src/services/storage/Database';

/** expo-sqlite accepts either one array of parameters or the parameters spread out; flatten to the array form. */
const paramsOf = (params: unknown[]): SQLInputValue[] =>
  (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as SQLInputValue[];

/** An in-memory SQLite that answers like a {@link SqlDb}. */
export const openNodeDb = (): SqlDb => {
  const db = new DatabaseSync(':memory:');
  const adapter = {
    execAsync: async (sql: string): Promise<void> => {
      db.exec(sql);
    },
    runAsync: async (sql: string, ...params: unknown[]): Promise<{ lastInsertRowId: number; changes: number }> => {
      const result = db.prepare(sql).run(...paramsOf(params));
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: Number(result.changes) };
    },
    getAllAsync: async (sql: string, ...params: unknown[]): Promise<unknown[]> =>
      db.prepare(sql).all(...paramsOf(params)),
    getFirstAsync: async (sql: string, ...params: unknown[]): Promise<unknown | null> =>
      db.prepare(sql).get(...paramsOf(params)) ?? null,
    withTransactionAsync: async (task: () => Promise<void>): Promise<void> => {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (e: unknown) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return adapter as unknown as SqlDb;
};
