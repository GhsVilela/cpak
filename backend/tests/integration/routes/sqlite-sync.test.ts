import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-sync-'));
process.env.CPAK_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');
process.env.ENCRYPTION_KEY = 'test-sqlite-sync-key';

vi.mock('../../../src/services/adapters/steam.js', () => ({
  createSteamAdapter: vi.fn(async () => ({
    getPlayerSummary: vi.fn().mockResolvedValue({ personaname: 'SQLite Steam User' }),
    syncGamesAndAchievements: vi.fn().mockResolvedValue({
      games: [{
        appId: 440,
        name: 'Team Fortress 2',
        playtimeMinutes: 100,
        totalAchievements: 1,
        earnedAchievements: 1,
        ownershipSource: 'owned',
        achievementsFetchFailed: false,
      }],
      achievements: [{
        appId: 440,
        achievementId: 'TF_ACH',
        name: 'Test Achievement',
        description: '',
        unlocked: true,
        unlockTime: new Date('2020-01-01'),
        globalPercent: 5,
      }],
      adaptiveStats: null,
    }),
    downloadGameImages: vi.fn().mockResolvedValue(new Map()),
    downloadAchievementIcons: vi.fn().mockResolvedValue({
      iconMap: new Map(),
      completed: 0,
      failed: 0,
    }),
  })),
}));

vi.mock('../../../src/services/adapters/steamgriddb.js', () => ({
  createSteamGridDBAdapter: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../src/services/adapters/xbox.js', () => ({
  createXboxAdapter: vi.fn(),
}));

vi.mock('../../../src/services/adapters/playstation.js', () => ({
  createPlayStationAdapter: vi.fn(),
}));

const { Profile } = await import('../../../src/models/profile.js');
const { Game } = await import('../../../src/models/game.js');
const { Achievement } = await import('../../../src/models/achievement.js');
const { SyncOperation } = await import('../../../src/models/syncOperation.js');
const { syncService } = await import('../../../src/services/syncService.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');

describe('Steam sync with SQLite storage', () => {
  beforeAll(async () => {
    await closeSqliteDatabase();
  });

  afterAll(async () => {
    await closeSqliteDatabase();
    delete process.env.CPAK_STORAGE;
    delete process.env.SQLITE_PATH;
    delete process.env.ENCRYPTION_KEY;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('completes a sync with SQLite defaults instead of failing on missing syncErrors', async () => {
    const profile = new Profile({
      platform: 'steam',
      profileId: '76561198000000123',
      displayName: 'SQLite Steam User',
      credentials: { steamApiKey: 'test-api-key' },
    });
    await profile.save();

    await syncService.syncProfile(profile as any);

    const op = await SyncOperation.findOne({ profileId: profile._id });
    expect(op?.status).toBe('completed');
    expect(op?.progress).toBe(100);
    expect(op?.syncErrors).toEqual([]);

    const game = await Game.findOne({ profileId: profile._id, gameId: '440' });
    expect(game).toBeTruthy();
    expect(game?.title).toBe('Team Fortress 2');

    const achievement = await Achievement.findOne({
      profileId: profile._id,
      achievementId: 'TF_ACH',
    });
    expect(achievement).toBeTruthy();
  }, 15000);
});
