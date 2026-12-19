import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-stack-'));
process.env.CPAK_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');

const { buildServer } = await import('../../../src/api/server.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');
const { Game } = await import('../../../src/models/game.js');
const { Achievement } = await import('../../../src/models/achievement.js');
const { SyncOperation } = await import('../../../src/models/syncOperation.js');
const { SyncRun } = await import('../../../src/models/syncRun.js');

describe('SQLite storage across games, achievements and sync routes', () => {
  let app: FastifyInstance;
  let profileId: string;
  let gameId: string;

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

    const profile = await app.inject({
      method: 'POST',
      url: '/api/profiles',
      payload: { platform: 'steam', profileId: 'steam-1', displayName: 'Steam User' },
    });
    profileId = profile.json()._id;

    gameId = (await Game.create({
      platform: 'steam',
      profileId,
      gameId: '100',
      title: 'Portal',
      achievementsTotal: 2,
      achievementsUnlocked: 1,
      completionPercent: 50,
      lastSyncedAt: new Date(),
    }))._id;

    await Achievement.bulkWrite([
      {
        updateOne: {
          filter: { profileId, gameId, achievementId: 'a1' },
          update: {
            $set: {
              platform: 'steam',
              name: 'First',
              groupId: '0',
              availability: 'active',
              unlockedAt: new Date(),
              globalPercent: 5,
            },
          },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { profileId, gameId, achievementId: 'a2' },
          update: {
            $set: {
              platform: 'steam',
              name: 'Second',
              groupId: '0',
              availability: 'active',
              globalPercent: 50,
            },
          },
          upsert: true,
        },
      },
    ]);
  });

  afterAll(async () => {
    await app.close();
    await closeSqliteDatabase();
    delete process.env.CPAK_STORAGE;
    delete process.env.SQLITE_PATH;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('lists games with stats and base-group completion', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/games?platform=steam&profileId=${profileId}`,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].title).toBe('Portal');
    expect(body.data[0].baseGameAchievementsTotal).toBe(2);
    expect(body.data[0].baseGameAchievementsUnlocked).toBe(1);
    expect(body.pagination.rareAchievementsTotal).toBe(1);
  });

  it('supports search and pagination', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/games?platform=steam&profileId=${profileId}&search=port&limit=10&offset=0`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toHaveLength(1);
  });

  it('returns a game and its achievements', async () => {
    const gameResponse = await app.inject({ method: 'GET', url: `/api/games/${gameId}` });
    expect(gameResponse.statusCode).toBe(200);
    expect(gameResponse.json().title).toBe('Portal');

    const achievementResponse = await app.inject({
      method: 'GET',
      url: `/api/achievements?gameId=${gameId}&profileId=${profileId}`,
    });
    expect(achievementResponse.statusCode).toBe(200);
    expect(achievementResponse.json()).toHaveLength(2);
    expect(achievementResponse.json()[0].name).toBe('First');
  });

  it('updates a custom game title', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/games/${gameId}`,
      payload: { customTitle: 'Portal: Still Alive' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().customTitle).toBe('Portal: Still Alive');
  });

  it('exports and re-imports SQLite data', async () => {
    const exported = await app.inject({ method: 'GET', url: '/api/export' });
    expect(exported.statusCode).toBe(200);
    const data = exported.json();
    expect(data.profiles).toHaveLength(1);
    expect(data.games).toHaveLength(1);
    expect(data.achievements).toHaveLength(2);

    const imported = await app.inject({
      method: 'POST',
      url: '/api/import',
      payload: data,
    });
    expect(imported.statusCode).toBe(200);
    expect(imported.json().imported.profiles).toBe(1);
    expect(imported.json().imported.games).toBe(1);
    expect(imported.json().imported.achievements).toBe(2);
  });

  it('reports active sync operations and populates sync runs', async () => {
    const operation = await SyncOperation.create({
      profileId,
      platform: 'steam',
      status: 'running',
      startedAt: new Date(),
      phase: 'achievements',
      progress: 42,
      message: 'Saving achievements...',
      phaseTotal: 10,
      phaseCompleted: 4,
      totalGames: 1,
      gamesProcessed: 0,
      imagesCompleted: 0,
      gamesFailed: 0,
      totalAchievements: 2,
      achievementsSynced: 1,
      iconDownloadsPending: 0,
      iconDownloadsCompleted: 0,
      iconDownloadsFailed: 0,
      syncErrors: [],
      adaptiveParams: { batchSize: 10, concurrency: 2, delay: 0 },
    });

    const status = await app.inject({ method: 'GET', url: `/api/sync/status?profileId=${profileId}` });
    expect(status.statusCode).toBe(200);
    expect(status.json().current.operationId).toBe(operation._id);
    expect(status.json().current.progress).toBe(42);

    const allStatus = await app.inject({ method: 'GET', url: '/api/sync/status' });
    expect(allStatus.statusCode).toBe(200);
    expect(allStatus.json().activeSyncs).toHaveLength(1);
    expect(allStatus.json().activeSyncs[0].profileId.displayName).toBe('Steam User');

    await SyncRun.create({
      profileId,
      platform: 'steam',
      startedAt: new Date(Date.now() - 1000),
      completedAt: new Date(),
      status: 'success',
    });

    const runs = await app.inject({ method: 'GET', url: `/api/sync/runs?profileId=${profileId}` });
    expect(runs.statusCode).toBe(200);
    expect(runs.json()).toHaveLength(1);
    expect(runs.json()[0].profileId.displayName).toBe('Steam User');
  });

  it('returns a profile summary and omits summary work when includeStats=false', async () => {
    const summaryRes = await app.inject({
      method: 'GET',
      url: `/api/games/summary?platform=steam&profileId=${profileId}`,
    });
    expect(summaryRes.statusCode).toBe(200);
    expect(summaryRes.json()).toMatchObject({
      platform: 'steam',
      profileId,
      totalGames: 1,
      totalAchievementsUnlocked: 1,
      completedGamesTotal: 0,
      completedGroupsTotal: 0,
      completedTotal: 0,
      averageCompletionPercent: 50,
      rareAchievementsTotal: 1,
    });

    const listRes = await app.inject({
      method: 'GET',
      url: `/api/games?platform=steam&profileId=${profileId}&includeStats=false`,
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json();
    expect(listBody.data[0]).toMatchObject({
      baseGameAchievementsTotal: 2,
      baseGameAchievementsUnlocked: 1,
    });
    expect(listBody.pagination.total).toBe(1);
    expect(listBody.pagination).not.toHaveProperty('rareAchievementsTotal');
    expect(listBody.pagination).not.toHaveProperty('averageCompletionPercent');
  });
});
