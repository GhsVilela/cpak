import { config } from '../../utils/config.js';
import { SqliteDatabase } from './database.js';

let databasePromise: Promise<SqliteDatabase> | null = null;

/**
 * One sql.js database per process. All repositories share this handle so a
 * write in one domain is visible to every other domain.
 */
export function getSqliteDatabase(): Promise<SqliteDatabase> {
  if (!databasePromise) {
    databasePromise = SqliteDatabase.open(config.SQLITE_PATH);
  }
  return databasePromise;
}

/** Reset the shared handle. Intended for tests. */
export async function closeSqliteDatabase(): Promise<void> {
  if (!databasePromise) return;
  const database = await databasePromise;
  databasePromise = null;
  database.close();
}
