import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-summary-'));
process.env.CPAK_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');

const { buildServer } = await import('../../../src/api/server.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');
const { Profile } = await import('../../../src/models/profile.js');
const { Game } = await import('../../../src/models/game.js');
const { Achievement } = await import('../../../src/models/achievement.js');

describe('SQLite profile summaries', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    await closeSqliteDatabase();
    app = await buildServer({
      skipDB: true,
      skipMigrations: true,
      skipScheduler: true,
      skipInit: true,
      logger: { level: 'error' },
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closeSqliteDatabase();
    delete process.env.CPAK_STORAGE;
    delete process.env.SQLITE_PATH;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('computes Steam summaries in one pass over cached documents', async () => {
    const profile = await new Profile({
      platform: 'steam',
      profileId: 'steam-sqlite-summary',
      displayName: 'Steam Summary',
      credentials: {},
    }).save();
    const game1 = await Game.create({
      platform: 'steam',
      profileId: profile._id,
      gameId: 'ss1',
      title: 'Complete',
      achievementsTotal: 2,
      achievementsUnlocked: 2,
      completionPercent: 100,
      lastSyncedAt: new Date(),
    });
    const game2 = await Game.create({
      platform: 'steam',
      profileId: profile._id,
      gameId: 'ss2',
      title: 'Partial',
      achievementsTotal: 2,
      achievementsUnlocked: 1,
      completionPercent: 50,
      lastSyncedAt: new Date(),
    });
    for (const achievement of [
      { platform: 'steam', profileId: profile._id, gameId: game1._id, achievementId: 'a1', name: 'Rare 1', groupId: '0', unlockedAt: new Date(), globalPercent: 4 },
      { platform: 'steam', profileId: profile._id, gameId: game1._id, achievementId: 'a2', name: 'Common 1', groupId: '0', unlockedAt: new Date(), globalPercent: 25 },
      { platform: 'steam', profileId: profile._id, gameId: game2._id, achievementId: 'a3', name: 'Rare Locked', groupId: '0', globalPercent: 2 },
      { platform: 'steam', profileId: profile._id, gameId: game2._id, achievementId: 'a4', name: 'DLC Complete', groupId: '1', unlockedAt: new Date(), globalPercent: 50 },
      { platform: 'steam', profileId: profile._id, gameId: game2._id, achievementId: 'a5', name: 'Archived Rare', groupId: '1', unlockedAt: new Date(), globalPercent: 1, availability: 'archived' },
    ]) {
      await Achievement.create(achievement);
    }

    const res = await app.inject({
      method: 'GET',
      url: `/api/games/summary?platform=steam&profileId=${profile._id}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      totalGames: 2,
      totalAchievementsUnlocked: 3,
      completedGamesTotal: 1,
      completedGroupsTotal: 2,
      completedTotal: 2,
      averageCompletionPercent: 75,
      rareAchievementsTotal: 1,
    });
  });

  it('computes device-filtered Xbox summaries and PlayStation trophy summaries', async () => {
    const xbox = await new Profile({
      platform: 'xbox',
      profileId: 'xbox-sqlite-summary',
      displayName: 'Xbox Summary',
      credentials: {},
      xboxAchievementSummary: { mythicsUnlocked: 3 },
    }).save();
    await Game.create({
      platform: 'xbox',
      profileId: xbox._id,
      gameId: 'xs1',
      title: 'Series',
      achievementsTotal: 10,
      achievementsUnlocked: 6,
      completionPercent: 60,
      currentGamerscore: 600,
      maxGamerscore: 1000,
      devices: ['XboxSeries'],
      lastSyncedAt: new Date(),
    });
    await Game.create({
      platform: 'xbox',
      profileId: xbox._id,
      gameId: 'xs2',
      title: '360',
      achievementsTotal: 10,
      achievementsUnlocked: 2,
      completionPercent: 20,
      currentGamerscore: 100,
      maxGamerscore: 1000,
      devices: ['Xbox360'],
      lastSyncedAt: new Date(),
    });

    const allXbox = await app.inject({
      method: 'GET',
      url: `/api/games/summary?platform=xbox&profileId=${xbox._id}`,
    });
    expect(allXbox.json()).toMatchObject({
      totalGames: 2,
      totalCurrentGamerscore: 700,
      totalMaxGamerscore: 2000,
      totalAchievementsUnlocked: 8,
      mythicAchievementsUnlocked: 3,
    });
    const x360 = await app.inject({
      method: 'GET',
      url: `/api/games/summary?platform=xbox&profileId=${xbox._id}&device=Xbox360`,
    });
    expect(x360.json()).toMatchObject({
      totalGames: 1,
      totalCurrentGamerscore: 100,
      totalAchievementsUnlocked: 2,
    });

    const ps = await new Profile({
      platform: 'playstation',
      profileId: 'ps-sqlite-summary',
      displayName: 'PS Summary',
      credentials: {},
    }).save();
    await Game.create({
      platform: 'playstation',
      profileId: ps._id,
      gameId: 'pss1',
      title: 'Trophies',
      achievementsTotal: 10,
      achievementsUnlocked: 5,
      completionPercent: 50,
      trophyBronze: 4,
      trophySilver: 2,
      trophyGold: 1,
      trophyPlatinum: 1,
      lastSyncedAt: new Date(),
    });
    const psRes = await app.inject({
      method: 'GET',
      url: `/api/games/summary?platform=playstation&profileId=${ps._id}`,
    });
    expect(psRes.json().trophySummary).toEqual({
      totalBronze: 4,
      totalSilver: 2,
      totalGold: 1,
      totalPlatinum: 1,
    });
  });
});
