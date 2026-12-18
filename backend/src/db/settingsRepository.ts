import { SettingCategory } from '../models/settingCategory.js';
import { config } from '../utils/config.js';
import type { RawSettingRecord, SettingRecord } from './sqlite/settingsRepository.js';

export interface SettingsRepository {
  get(key: string): Promise<SettingRecord | null>;
  getAll(category?: SettingCategory): Promise<SettingRecord[]>;
  set(key: string, value: string, category: SettingCategory, isSecret: boolean): Promise<void>;
  delete(key: string): Promise<boolean>;
  exportRaw(): Promise<RawSettingRecord[]>;
  replaceAll(records: RawSettingRecord[]): Promise<void>;
}

class MongoSettingsRepository implements SettingsRepository {
  private async settingModel() {
    return (await import('../models/setting.js')).Setting;
  }

  async get(key: string): Promise<SettingRecord | null> {
    const Setting = await this.settingModel();
    const setting = await Setting.findOne({ key });
    if (!setting) return null;

    return {
      key: setting.key,
      value: setting.getDecryptedValue(),
      category: setting.category,
      isSecret: setting.isSecret,
      updatedAt: setting.updatedAt,
    };
  }

  async getAll(category?: SettingCategory): Promise<SettingRecord[]> {
    const Setting = await this.settingModel();
    const settings = category ? await Setting.find({ category }) : await Setting.find();
    return settings.map((setting) => ({
      key: setting.key,
      value: setting.getDecryptedValue(),
      category: setting.category,
      isSecret: setting.isSecret,
      updatedAt: setting.updatedAt,
    }));
  }

  async set(key: string, value: string, category: SettingCategory, isSecret: boolean): Promise<void> {
    const Setting = await this.settingModel();
    const storedValue = isSecret ? Setting.encryptValue(value) : value;
    await Setting.findOneAndUpdate(
      { key },
      { value: storedValue, category, isSecret },
      { upsert: true, new: true },
    );
  }

  async delete(key: string): Promise<boolean> {
    const Setting = await this.settingModel();
    const result = await Setting.deleteOne({ key });
    return result.deletedCount > 0;
  }

  async exportRaw(): Promise<RawSettingRecord[]> {
    const Setting = await this.settingModel();
    return Setting.find().lean() as unknown as Promise<RawSettingRecord[]>;
  }

  async replaceAll(records: RawSettingRecord[]): Promise<void> {
    const Setting = await this.settingModel();
    await Setting.deleteMany({});
    if (records.length > 0) {
      await Setting.insertMany(records as any[]);
    }
  }
}

const mongoSettingsRepository = new MongoSettingsRepository();

async function getSqliteSettingsRepository(): Promise<SettingsRepository> {
  // Resolve the shared database on every call so closing and reopening the
  // connection (tests, shutdown) cannot leave a stale repository behind.
  const [{ getSqliteDatabase }, { SqliteSettingsRepository }] = await Promise.all([
    import('./sqlite/connection.js'),
    import('./sqlite/settingsRepository.js'),
  ]);
  return new SqliteSettingsRepository(await getSqliteDatabase());
}

/**
 * Settings storage is the first slice of the SQLite migration. Repositories
 * are loaded lazily so SQLite/desktop startup never evaluates Mongoose or the
 * sql.js fallback until the selected storage path actually needs them.
 */
export async function getSettingsRepository(): Promise<SettingsRepository> {
  if (config.CPAK_SETTINGS_STORAGE === 'sqlite' || config.CPAK_STORAGE === 'sqlite') {
    return getSqliteSettingsRepository();
  }
  return mongoSettingsRepository;
}
