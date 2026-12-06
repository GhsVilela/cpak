import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-profiles-'));
process.env.CPAK_PROFILE_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');
process.env.ENCRYPTION_KEY = 'test-profile-encryption-key';

const { Profile } = await import('../../../src/models/profile.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');

describe('SQLite Profile model', () => {
  beforeAll(async () => {
    await closeSqliteDatabase();
  });

  afterAll(async () => {
    await closeSqliteDatabase();
    delete process.env.CPAK_PROFILE_STORAGE;
    delete process.env.SQLITE_PATH;
    delete process.env.ENCRYPTION_KEY;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates and retrieves a profile', async () => {
    const profile = new Profile({
      platform: 'steam',
      profileId: '76561198000000001',
      displayName: 'Test User',
    });
    await profile.save();

    expect(profile._id).toMatch(/^[a-f0-9]{24}$/);
    const found = await Profile.findById(profile._id);
    expect(found?.displayName).toBe('Test User');
    expect(found?.platform).toBe('steam');
  });

  it('encrypts credentials at rest and decrypts on demand', async () => {
    const profile = new Profile({
      platform: 'xbox',
      profileId: 'xuid-1',
      displayName: 'Xbox User',
      credentials: {
        refreshToken: 'refresh-secret',
        accessToken: 'access-secret',
        tokenType: 'xbox',
      },
    });
    await profile.save();

    const found = await Profile.findById(profile._id);
    expect(found?.credentials.refreshToken).toMatch(/^encrypted:/);
    expect(found?.getDecryptedCredentials().refreshToken).toBe('refresh-secret');
    expect(found?.getDecryptedCredentials().accessToken).toBe('access-secret');
  });

  it('hides credentials from public JSON', async () => {
    const profile = new Profile({
      platform: 'playstation',
      profileId: 'psn-1',
      displayName: 'PSN User',
      credentials: { refreshToken: 'secret', tokenType: 'psn' },
    });
    await profile.save();

    const json = profile.toJSON() as any;
    expect(json.credentials).toEqual({
      configured: true,
      steamApiKeyConfigured: false,
      refreshTokenConfigured: true,
      tokenType: 'psn',
      expiresAt: undefined,
      refreshTokenExpiresAt: undefined,
      scopes: undefined,
    });
  });

  it('finds profiles by platform and profile id', async () => {
    await new Profile({
      platform: 'steam',
      profileId: 'steam-lookup',
      displayName: 'Lookup',
    }).save();

    const found = await Profile.findOne({ platform: 'steam', profileId: 'steam-lookup' });
    expect(found?.displayName).toBe('Lookup');
    expect(await Profile.findOne({ platform: 'steam', profileId: 'missing' })).toBeNull();
  });

  it('updates by id and preserves timestamps', async () => {
    const profile = new Profile({
      platform: 'steam',
      profileId: 'update-me',
      displayName: 'Before',
    });
    await profile.save();
    const createdAt = (await Profile.findById(profile._id))!.createdAt;

    const updated = await Profile.findByIdAndUpdate(profile._id, { displayName: 'After' });
    expect(updated?.displayName).toBe('After');
    expect(updated?.createdAt).toEqual(createdAt);
  });

  it('upserts with findOneAndUpdate', async () => {
    const created = await Profile.findOneAndUpdate(
      { platform: 'xbox', profileId: 'upsert-me' },
      { platform: 'xbox', profileId: 'upsert-me', displayName: 'Upserted', credentials: {} },
      { upsert: true, new: true },
    );
    expect(created?.displayName).toBe('Upserted');

    const updated = await Profile.findOneAndUpdate(
      { platform: 'xbox', profileId: 'upsert-me' },
      { displayName: 'Upserted Again' },
      { upsert: true, new: true },
    );
    expect(updated?._id).toBe(created?._id);
    expect(updated?.displayName).toBe('Upserted Again');
  });

  it('updateMany supports $ne filters', async () => {
    const first = await new Profile({
      platform: 'playstation',
      profileId: 'default-1',
      displayName: 'One',
      isDefault: true,
    }).save();
    const second = await new Profile({
      platform: 'playstation',
      profileId: 'default-2',
      displayName: 'Two',
      isDefault: true,
    }).save();

    await Profile.updateMany(
      { platform: 'playstation', _id: { $ne: second._id } },
      { $set: { isDefault: false } },
    );

    expect((await Profile.findById(first._id))?.isDefault).toBe(false);
    expect((await Profile.findById(second._id))?.isDefault).toBe(true);
  });

  it('bulk upserts profiles', async () => {
    const result = await Profile.bulkWrite([
      {
        updateOne: {
          filter: { platform: 'steam', profileId: 'bulk-1' },
          update: { $set: { platform: 'steam', profileId: 'bulk-1', displayName: 'Bulk' } },
          upsert: true,
        },
      },
    ]);

    expect(result.upsertedCount).toBe(1);
    const found = await Profile.findOne({ platform: 'steam', profileId: 'bulk-1' });
    expect(found?.displayName).toBe('Bulk');
  });

  it('omits credentials from lean projections', async () => {
    await new Profile({
      platform: 'steam',
      profileId: 'lean-1',
      displayName: 'Lean',
      credentials: { steamApiKey: 'api-key' },
    }).save();

    const profiles = await Profile.find({ profileId: 'lean-1' }).select('-credentials').lean();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).not.toHaveProperty('credentials');
  });

  it('deletes a profile', async () => {
    const profile = await new Profile({
      platform: 'steam',
      profileId: 'delete-me',
      displayName: 'Delete',
    }).save();

    const deleted = await Profile.findByIdAndDelete(profile._id);
    expect(deleted?._id).toBe(profile._id);
    expect(await Profile.findById(profile._id)).toBeNull();
  });
});
