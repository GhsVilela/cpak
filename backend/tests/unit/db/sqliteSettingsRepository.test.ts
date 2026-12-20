import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteDatabase } from '../../../src/db/sqlite/database.js';
import { SqliteSettingsRepository } from '../../../src/db/sqlite/settingsRepository.js';
import { SettingCategory } from '../../../src/models/setting.js';

describe('SqliteSettingsRepository', () => {
  let tempDir: string;
  let dbPath: string;
  let db: SqliteDatabase;
  let repository: SqliteSettingsRepository;
  const previousEncryptionKey = process.env.ENCRYPTION_KEY;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-settings-'));
    dbPath = path.join(tempDir, 'cpak.sqlite');
    db = await SqliteDatabase.open(dbPath);
    repository = new SqliteSettingsRepository(db);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (previousEncryptionKey === undefined) {
      delete process.env.ENCRYPTION_KEY;
    } else {
      process.env.ENCRYPTION_KEY = previousEncryptionKey;
    }
  });

  it('stores and retrieves a setting', async () => {
    await repository.set('scheduler_cron', '0 4 * * *', SettingCategory.SCHEDULER, false);

    const setting = await repository.get('scheduler_cron');
    expect(setting).toMatchObject({
      key: 'scheduler_cron',
      value: '0 4 * * *',
      category: SettingCategory.SCHEDULER,
      isSecret: false,
    });
  });

  it('persists settings across database reopen', async () => {
    await repository.set('scheduler_enabled', 'true', SettingCategory.SCHEDULER, false);

    const reopened = await SqliteDatabase.open(dbPath);
    const reopenedRepository = new SqliteSettingsRepository(reopened);
    const setting = await reopenedRepository.get('scheduler_enabled');
    expect(setting?.value).toBe('true');
    reopened.close();
  });

  it('updates an existing setting', async () => {
    await repository.set('scheduler_cron', '0 3 * * *', SettingCategory.SCHEDULER, false);
    await repository.set('scheduler_cron', '0 5 * * *', SettingCategory.SCHEDULER, false);

    const setting = await repository.get('scheduler_cron');
    expect(setting?.value).toBe('0 5 * * *');
  });

  it('deletes a setting and reports whether it existed', async () => {
    await repository.set('delete_me', 'value', SettingCategory.SYNC, false);

    expect(await repository.delete('delete_me')).toBe(true);
    expect(await repository.get('delete_me')).toBeNull();
    expect(await repository.delete('delete_me')).toBe(false);
  });

  it('encrypts secret values at rest and decrypts reads', async () => {
    process.env.ENCRYPTION_KEY = 'test-encryption-key';

    await repository.set('steamgrid_api_key', 'super-secret', SettingCategory.IMAGE_PROVIDER, true);

    const decrypted = await repository.get('steamgrid_api_key');
    expect(decrypted?.value).toBe('super-secret');

    const raw = await repository.exportRaw();
    const rawSecret = raw.find((setting) => setting.key === 'steamgrid_api_key');
    expect(rawSecret?.value).toMatch(/^encrypted:/);
    expect(rawSecret?.value).not.toContain('super-secret');
  });

  it('replaces all settings atomically', async () => {
    await repository.set('old_key', 'old', SettingCategory.SYNC, false);

    await repository.replaceAll([
      {
        key: 'new_key',
        value: 'new',
        category: SettingCategory.SYNC,
        isSecret: false,
      },
    ]);

    expect(await repository.get('old_key')).toBeNull();
    const setting = await repository.get('new_key');
    expect(setting?.value).toBe('new');
  });

  it('filters by category', async () => {
    await repository.set('sync_key', 'sync', SettingCategory.SYNC, false);
    await repository.set('scheduler_key', 'scheduler', SettingCategory.SCHEDULER, false);

    const settings = await repository.getAll(SettingCategory.SYNC);
    expect(settings.map((setting) => setting.key)).toEqual(['sync_key']);
  });
});
