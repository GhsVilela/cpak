import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpak-sqlite-games-'));
process.env.CPAK_STORAGE = 'sqlite';
process.env.SQLITE_PATH = path.join(tempDir, 'cpak.sqlite');

const { Game } = await import('../../../src/models/game.js');
const { Achievement } = await import('../../../src/models/achievement.js');
const { closeSqliteDatabase } = await import('../../../src/db/sqlite/connection.js');

describe('SQLite Game and Achievement models', () => {
  beforeAll(async () => {
    await closeSqliteDatabase();
  });

  afterAll(async () => {
    await closeSqliteDatabase();
    delete process.env.CPAK_STORAGE;
    delete process.env.SQLITE_PATH;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates and updates a game through the Mongoose surface', async () => {
    const game = await Game.create({
      platform: 'steam',
      profileId: 'profile-1',
      gameId: '10',
      title: 'Counter-Strike',
      achievementsTotal: 10,
      achievementsUnlocked: 5,
      completionPercent: 50,
      lastPlayed: new Date('2026-01-02T03:04:05.000Z'),
    });

    const found = await Game.findById(game._id);
    expect(found.title).toBe('Counter-Strike');
    expect(found.lastPlayed).toBeInstanceOf(Date);

    found.title = 'Counter-Strike 2';
    await found.save();

    const listed = await Game.find({ platform: 'steam' }).lean();
    expect(listed).toHaveLength(1);
    expect(listed[0].title).toBe('Counter-Strike 2');
  });

  it('supports indexed bulk upserts', async () => {
    const result = await Game.bulkWrite([
      {
        updateOne: {
          filter: { platform: 'steam', profileId: 'profile-1', gameId: '10' },
          update: { $set: { achievementsUnlocked: 8, completionPercent: 80 } },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { platform: 'steam', profileId: 'profile-1', gameId: '20' },
          update: { $set: { title: 'Team Fortress 2', achievementsTotal: 4, achievementsUnlocked: 1, completionPercent: 25 } },
          upsert: true,
        },
      },
    ]);

    expect(result.upsertedCount).toBe(1);
    expect(result.modifiedCount).toBe(1);
    const games = await Game.find({ profileId: 'profile-1' }).sort({ gameId: 1 }).lean();
    expect(games.map((game: any) => game.gameId)).toEqual(['10', '20']);
  });

  it('supports $setOnInsert upserts', async () => {
    const created = await Game.findOneAndUpdate(
      { platform: 'xbox', profileId: 'profile-2', gameId: 'title-1' },
      {
        $setOnInsert: {
          title: 'Halo',
          achievementsTotal: 20,
          achievementsUnlocked: 0,
          completionPercent: 0,
          lastSyncedAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );

    expect(created.title).toBe('Halo');

    const updated = await Game.findOneAndUpdate(
      { platform: 'xbox', profileId: 'profile-2', gameId: 'title-1' },
      { $set: { achievementsUnlocked: 3, completionPercent: 15 } },
      { upsert: true, new: true },
    );
    expect(updated._id).toBe(created._id);
    expect(updated.achievementsUnlocked).toBe(3);
  });

  it('supports collation, sort, skip, limit and projections', async () => {
    await Game.create({
      platform: 'playstation',
      profileId: 'profile-3',
      gameId: 'ps-1',
      title: 'zeta',
      achievementsTotal: 1,
      achievementsUnlocked: 1,
      completionPercent: 100,
    });
    await Game.create({
      platform: 'playstation',
      profileId: 'profile-3',
      gameId: 'ps-2',
      title: 'Alpha',
      achievementsTotal: 1,
      achievementsUnlocked: 0,
      completionPercent: 0,
    });

    const games = await Game.find({ platform: 'playstation' })
      .collation({ locale: 'en', strength: 2 })
      .sort({ title: 1 })
      .skip(0)
      .limit(1)
      .select('_id title')
      .lean();

    expect(games).toHaveLength(1);
    expect(games[0].title).toBe('Alpha');
    expect(games[0].completionPercent).toBeUndefined();
  });

  it('runs aggregation pipelines', async () => {
    const result = await Game.aggregate([
      { $match: { platform: 'steam', profileId: 'profile-1' } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          unlocked: { $sum: { $ifNull: ['$achievementsUnlocked', 0] } },
        },
      },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].total).toBe(2);
    expect(result[0].unlocked).toBe(9);
  });

  it('bulk upserts achievements and reads them back', async () => {
    const gameId = (await Game.findOne({ platform: 'steam', profileId: 'profile-1', gameId: '10' }))._id;

    const result = await Achievement.bulkWrite([
      {
        updateOne: {
          filter: { profileId: 'profile-1', gameId, achievementId: 'ach-1' },
          update: {
            $set: {
              platform: 'steam',
              name: 'First',
              unlockedAt: new Date('2026-01-01T00:00:00.000Z'),
              groupId: '0',
              availability: 'active',
            },
          },
          upsert: true,
        },
      },
      {
        updateOne: {
          filter: { profileId: 'profile-1', gameId, achievementId: 'ach-2' },
          update: {
            $set: {
              platform: 'steam',
              name: 'Second',
              groupId: '0',
              availability: 'active',
            },
          },
          upsert: true,
        },
      },
    ]);

    expect(result.upsertedCount).toBe(2);

    const achievements = await Achievement.find({ gameId }).sort({ achievementId: 1 }).lean();
    expect(achievements).toHaveLength(2);
    expect(achievements[0].unlockedAt).toBeInstanceOf(Date);

    const distinctGames = await Achievement.distinct('gameId', { profileId: 'profile-1' });
    expect(distinctGames).toEqual([gameId]);
  });

  it('updates and deletes achievements in bulk', async () => {
    await Achievement.updateMany(
      { profileId: 'profile-1', achievementId: 'ach-1' },
      { $set: { availability: 'archived' } },
    );

    const archived = await Achievement.findOne({ profileId: 'profile-1', achievementId: 'ach-1' }).lean();
    expect(archived.availability).toBe('archived');

    const deleted = await Achievement.deleteMany({ profileId: 'profile-1', achievementId: 'ach-2' });
    expect(deleted.deletedCount).toBe(1);
    expect(await Achievement.countDocuments({ profileId: 'profile-1' })).toBe(1);
  });

  it('yields to the event loop while processing a large bulkWrite', async () => {
    const operations = Array.from({ length: 250 }, (_, index) => ({
      updateOne: {
        filter: { platform: 'steam', profileId: 'profile-bulk', gameId: `bulk-${index}` },
        update: {
          $set: {
            title: `Bulk Game ${index}`,
            achievementsTotal: 1,
            achievementsUnlocked: 0,
            completionPercent: 0,
          },
        },
        upsert: true,
      },
    }));

    let eventLoopTurned = false;
    setImmediate(() => {
      eventLoopTurned = true;
    });

    await Game.bulkWrite(operations);

    expect(eventLoopTurned).toBe(true);
    const count = await Game.countDocuments({ profileId: 'profile-bulk' });
    expect(count).toBe(250);
  });

  it('aggregates achievement completion groups', async () => {
    await Achievement.updateMany(
      { profileId: 'profile-1', achievementId: 'ach-1' },
      { $set: { availability: 'active' } },
    );

    const result = await Achievement.aggregate([
      {
        $match: {
          profileId: 'profile-1',
          groupId: '0',
          availability: { $nin: ['archived', 'removed'] },
        },
      },
      {
        $group: {
          _id: '$gameId',
          total: { $sum: 1 },
          unlocked: { $sum: { $cond: [{ $ifNull: ['$unlockedAt', false] }, 1, 0] } },
        },
      },
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].total).toBe(1);
    expect(result[0].unlocked).toBe(1);
  });
});
