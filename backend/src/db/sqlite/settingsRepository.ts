import { SettingCategory } from '../../models/settingCategory.js';
import { encrypt, decrypt } from '../../utils/crypto.js';
import type { SqliteDatabase } from './database.js';

export interface SettingRecord {
  key: string;
  value: string;
  category: SettingCategory;
  isSecret: boolean;
  updatedAt?: Date;
}

export interface RawSettingRecord {
  key: string;
  value: string;
  category: SettingCategory;
  isSecret: boolean;
  updatedAt?: string | Date;
  [key: string]: unknown;
}

interface SettingRow {
  key: string;
  value: string;
  category: string;
  is_secret: number;
  updated_at: string;
}

function toRecord(row: SettingRow): SettingRecord {
  let value = row.value;
  if (row.is_secret) {
    value = decrypt(value);
  }

  return {
    key: row.key,
    value,
    category: row.category as SettingCategory,
    isSecret: Boolean(row.is_secret),
    updatedAt: new Date(row.updated_at),
  };
}

export class SqliteSettingsRepository {
  constructor(private readonly db: SqliteDatabase) {}

  async get(key: string): Promise<SettingRecord | null> {
    const row = this.db.get<SettingRow>('SELECT * FROM settings WHERE key = ?', [key]);
    return row ? toRecord(row as unknown as SettingRow) : null;
  }

  async getAll(category?: SettingCategory): Promise<SettingRecord[]> {
    const rows = category
      ? this.db.all<SettingRow>('SELECT * FROM settings WHERE category = ? ORDER BY key', [category])
      : this.db.all<SettingRow>('SELECT * FROM settings ORDER BY key');
    return rows.map((row) => toRecord(row as unknown as SettingRow));
  }

  async set(key: string, value: string, category: SettingCategory, isSecret: boolean): Promise<void> {
    const storedValue = isSecret ? encrypt(value) : value;
    const resolvedCategory = category || SettingCategory.SYNC;
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO settings (key, value, category, is_secret, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         category = excluded.category,
         is_secret = excluded.is_secret,
         updated_at = excluded.updated_at`,
      [key, storedValue, resolvedCategory, isSecret ? 1 : 0, now],
    );
    this.db.persist();
  }

  async delete(key: string): Promise<boolean> {
    const existing = await this.get(key);
    if (!existing) return false;
    this.db.run('DELETE FROM settings WHERE key = ?', [key]);
    this.db.persist();
    return true;
  }

  async exportRaw(): Promise<RawSettingRecord[]> {
    const rows = this.db.all<SettingRow>('SELECT * FROM settings ORDER BY key');
    return rows.map((row) => ({
      key: row.key,
      value: row.value,
      category: row.category as SettingCategory,
      isSecret: Boolean(row.is_secret),
      updatedAt: row.updated_at,
    }));
  }

  async replaceAll(records: RawSettingRecord[]): Promise<void> {
    this.db.transaction(() => {
      this.db.run('DELETE FROM settings');
      for (const record of records) {
        if (!record?.key || record.value === undefined) continue;
        this.db.run(
          `INSERT INTO settings (key, value, category, is_secret, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [
            record.key,
            record.value,
            record.category || SettingCategory.SYNC,
            record.isSecret ? 1 : 0,
            record.updatedAt ? new Date(record.updatedAt).toISOString() : new Date().toISOString(),
          ],
        );
      }
    });
    this.db.persist();
  }
}
