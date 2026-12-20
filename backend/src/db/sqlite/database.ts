import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import type { Database, SqlValue } from 'sql.js';
import type { StatementSync } from 'node:sqlite';
import { SCHEMA } from './schema.js';

const require = createRequire(import.meta.url);

let sqliteRuntime: Promise<import('sql.js').SqlJsStatic> | null = null;

async function loadSqliteRuntime() {
  if (!sqliteRuntime) {
    const initSqlJs = (await import('sql.js')).default;
    sqliteRuntime = initSqlJs({
      locateFile: (file) => path.join(path.dirname(require.resolve('sql.js')), file),
    });
  }
  return sqliteRuntime;
}

interface Driver {
  get(sql: string, params: SqlValue[]): Record<string, SqlValue> | null;
  all(sql: string, params: SqlValue[]): Record<string, SqlValue>[];
  run(sql: string, params: SqlValue[]): void;
  exec(sql: string): void;
  persist(): void;
  close(): void;
}

class SqlJsDriver implements Driver {
  constructor(
    private readonly db: Database,
    private readonly filePath: string,
  ) {}

  get(sql: string, params: SqlValue[]): Record<string, SqlValue> | null {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(params);
      if (!statement.step()) return null;
      return statement.getAsObject();
    } finally {
      statement.free();
    }
  }

  all(sql: string, params: SqlValue[]): Record<string, SqlValue>[] {
    const statement = this.db.prepare(sql);
    const rows: Record<string, SqlValue>[] = [];
    try {
      statement.bind(params);
      while (statement.step()) {
        rows.push(statement.getAsObject());
      }
      return rows;
    } finally {
      statement.free();
    }
  }

  run(sql: string, params: SqlValue[]): void {
    this.db.run(sql, params);
  }

  exec(sql: string): void {
    this.db.run(sql);
  }

  persist(): void {
    const data = this.db.export();
    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, Buffer.from(data));
    fs.renameSync(tempPath, this.filePath);
  }

  close(): void {
    this.db.close();
  }
}

class NativeDriver implements Driver {
  private readonly statements = new Map<string, StatementSync>();

  constructor(private readonly db: import('node:sqlite').DatabaseSync) {}

  private statement(sql: string): StatementSync {
    let prepared = this.statements.get(sql);
    if (!prepared) {
      prepared = this.db.prepare(sql);
      this.statements.set(sql, prepared);
    }
    return prepared;
  }

  get(sql: string, params: SqlValue[]): Record<string, SqlValue> | null {
    return (this.statement(sql).get(...(params as never[])) as unknown as Record<string, SqlValue> | undefined) ?? null;
  }

  all(sql: string, params: SqlValue[]): Record<string, SqlValue>[] {
    return this.statement(sql).all(...(params as never[])) as unknown as Record<string, SqlValue>[];
  }

  run(sql: string, params: SqlValue[]): void {
    this.statement(sql).run(...(params as never[]));
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  persist(): void {
    // The native driver writes incrementally.
  }

  close(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // Checkpointing is best-effort; closing still flushes the WAL.
    }
    this.statements.clear();
    this.db.close();
  }
}

async function openNative(filePath: string): Promise<Driver | null> {
  let DatabaseSync: typeof import('node:sqlite').DatabaseSync;
  try {
    ({ DatabaseSync } = await import('node:sqlite'));
  } catch {
    return null;
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec('PRAGMA journal_mode = WAL');
  // WAL + NORMAL is durable across app crashes (power-loss window is tiny) and
  // avoids a full fsync per write, which is critical during bulk syncs.
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA temp_store = MEMORY');
  return new NativeDriver(db);
}

async function openSqlJs(filePath: string): Promise<SqlJsDriver> {
  const SQL = await loadSqliteRuntime();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const db = fs.existsSync(filePath)
    ? new SQL.Database(fs.readFileSync(filePath))
    : new SQL.Database();

  db.run('PRAGMA foreign_keys = ON');
  return new SqlJsDriver(db, filePath);
}

export class SqliteDatabase {
  private persistTimer: NodeJS.Timeout | null = null;
  private transactionDepth = 0;
  private dirty = false;
  private lastMutationAt = 0;

  private constructor(
    private readonly driver: Driver,
    readonly filePath: string,
    readonly native: boolean,
  ) {}

  static async open(filePath: string): Promise<SqliteDatabase> {
    const nativeDriver = await openNative(filePath);
    const driver = nativeDriver ?? await openSqlJs(filePath);
    const instance = new SqliteDatabase(driver, filePath, Boolean(nativeDriver));

    driver.exec(SCHEMA);
    if (!instance.native) {
      driver.persist();
    }
    return instance;
  }

  private markMutation(): void {
    if (this.native) return;
    this.dirty = true;
    this.lastMutationAt = Date.now();
  }

  get<T extends object = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): T | null {
    return this.driver.get(sql, params) as unknown as T | null;
  }

  all<T extends object = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): T[] {
    return this.driver.all(sql, params) as unknown as T[];
  }

  run(sql: string, params: SqlValue[] = []): void {
    this.driver.run(sql, params);
    this.markMutation();
  }

  /**
   * Execute synchronous database work inside a transaction. Nested calls use
   * savepoints so repositories can compose transactional operations safely.
   */
  transaction<T>(work: () => T): T {
    const depth = this.transactionDepth;
    const savepoint = depth > 0 ? `cpak_sp_${depth}` : null;

    if (savepoint) {
      this.driver.exec(`SAVEPOINT ${savepoint}`);
    } else {
      this.driver.exec('BEGIN IMMEDIATE');
    }
    this.transactionDepth = depth + 1;

    try {
      const result = work();
      if (savepoint) {
        this.driver.exec(`RELEASE SAVEPOINT ${savepoint}`);
      } else {
        this.driver.exec('COMMIT');
      }
      this.markMutation();
      return result;
    } catch (error) {
      try {
        if (savepoint) {
          this.driver.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          this.driver.exec(`RELEASE SAVEPOINT ${savepoint}`);
        } else {
          this.driver.exec('ROLLBACK');
        }
      } catch {
        // Preserve the original error.
      }
      throw error;
    } finally {
      this.transactionDepth = depth;
    }
  }

  persist(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.driver.persist();
    this.dirty = false;
  }

  /**
   * Debounce sql.js exports during bulk syncs. The native driver is a no-op
   * because every statement is already durable.
   */
  schedulePersist(delayMs = 1000): void {
    if (this.native || !this.dirty || this.persistTimer) return;

    const arm = (): void => {
      const elapsed = Date.now() - this.lastMutationAt;
      const wait = Math.max(0, delayMs - elapsed);
      this.persistTimer = setTimeout(() => {
        this.persistTimer = null;
        if (!this.dirty) return;
        if (Date.now() - this.lastMutationAt < delayMs) {
          arm();
          return;
        }
        this.driver.persist();
        this.dirty = false;
      }, wait);
      this.persistTimer.unref?.();
    };

    arm();
  }

  close(): void {
    this.persist();
    this.driver.close();
  }
}
