import { SettingCategory } from '../models/settingCategory.js';
import { getSettingsRepository } from '../db/settingsRepository.js';
import { logger } from '../utils/logger.js';

// Setting defaults
const DEFAULTS: Record<string, string> = {
  scheduler_enabled: 'false',
  scheduler_cron: '0 3 * * *',
};

// Secret setting keys
const SECRET_KEYS = new Set([
  'steamgrid_api_key',
  'xbox_client_secret',
  'igdb_client_secret',
]);

/**
 * ConfigService - Manages application configuration with precedence:
 * 1. Database settings (highest priority)
 * 2. Default values (fallback for non-secret settings)
 *
 * Storage is behind a repository boundary so MongoDB and SQLite can coexist
 * while the rest of the data layer is migrated.
 */
export class ConfigService {
  async getSetting(key: string): Promise<string | undefined> {
    const repository = await getSettingsRepository();
    const setting = await repository.get(key);
    if (setting) {
      return setting.value;
    }

    return DEFAULTS[key];
  }

  async setSetting(
    key: string,
    value: string,
    category: SettingCategory,
  ): Promise<void> {
    const repository = await getSettingsRepository();
    await repository.set(key, value, category, SECRET_KEYS.has(key));
  }

  async deleteSetting(key: string): Promise<boolean> {
    const repository = await getSettingsRepository();
    return repository.delete(key);
  }

  async getSettingsByCategory(
    category: SettingCategory,
  ): Promise<Array<{ key: string; value: string; isSecret: boolean }>> {
    const repository = await getSettingsRepository();
    const settings = await repository.getAll(category);
    return settings.map((setting) => ({
      key: setting.key,
      value: setting.value,
      isSecret: setting.isSecret,
    }));
  }

  async getAllSettings(): Promise<Array<{
    key: string;
    value: string;
    category: string;
    isSecret: boolean;
  }>> {
    const repository = await getSettingsRepository();
    const settings = await repository.getAll();

    return settings.map((setting) => {
      const isSecret = SECRET_KEYS.has(setting.key) || setting.isSecret;
      return {
        key: setting.key,
        value: isSecret ? '' : setting.value,
        category: setting.category,
        isSecret,
      };
    });
  }

  async getSettingForDisplay(
    key: string,
  ): Promise<{ key: string; value?: string; isSecret: boolean } | null> {
    const repository = await getSettingsRepository();
    const setting = await repository.get(key);
    if (!setting) {
      return null;
    }

    const isSecret = SECRET_KEYS.has(key) || setting.isSecret;
    const result: { key: string; value?: string; isSecret: boolean } = {
      key: setting.key,
      isSecret,
    };

    if (!isSecret) {
      result.value = setting.value;
    }

    return result;
  }

  async initializeDefaults(): Promise<void> {
    const repository = await getSettingsRepository();

    for (const [key, value] of Object.entries(DEFAULTS)) {
      const existingSetting = await repository.get(key);
      if (!existingSetting) {
        const category = key.startsWith('scheduler_')
          ? SettingCategory.SCHEDULER
          : SettingCategory.SYNC;
        await this.setSetting(key, value, category);
        logger.info({ key, value }, '[ConfigService] Initialized setting with default value');
      }
    }

    logger.info('[ConfigService] Settings initialization complete');
  }
}

export const configService = new ConfigService();
