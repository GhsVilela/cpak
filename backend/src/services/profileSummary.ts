import type { QueryFilter } from 'mongoose';
import { Game } from '../models/game.js';
import { Achievement, type IAchievement } from '../models/achievement.js';

type PlainDocument = Record<string, any>;

export interface TrophySummary {
  totalBronze: number;
  totalSilver: number;
  totalGold: number;
  totalPlatinum: number;
}

export interface ProfileGameSummary {
  totalGames: number;
  totalCurrentGamerscore?: number;
  totalMaxGamerscore?: number;
  totalAchievementsUnlocked?: number;
  completedGamesTotal?: number;
  completedGroupsTotal?: number;
  completedTotal?: number;
  averageCompletionPercent?: number;
  rareAchievementsTotal?: number;
  mythicAchievementsUnlocked?: number;
  trophySummary?: TrophySummary;
}

export interface SummaryFilterOptions {
  device?: string;
  excludeHidden?: boolean;
}

function getDocumentScanner(model: unknown): (() => Promise<PlainDocument[]>) | null {
  const scanner = (model as { allDocuments?: () => Promise<PlainDocument[]> }).allDocuments;
  return typeof scanner === 'function' ? scanner.bind(model) : null;
}

function sameId(left: unknown, right: unknown): boolean {
  return String(left ?? '') === String(right ?? '');
}

function isAvailable(document: PlainDocument): boolean {
  return document.availability !== 'archived' && document.availability !== 'removed';
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null;
}

export function matchesDeviceFilter(game: PlainDocument, device?: string): boolean {
  if (!device) return true;
  const devices: string[] = Array.isArray(game.devices) ? game.devices : [];
  if (device === 'PlayAnywhere') {
    return devices.includes('PC') && devices.some((entry) => entry.startsWith('Xbox'));
  }
  if (device === 'ConsoleOnly') {
    return !devices.includes('PC') && devices.some((entry) => entry.startsWith('Xbox'));
  }
  return devices.includes(device);
}

function matchesSummaryOptions(game: PlainDocument, options: SummaryFilterOptions = {}): boolean {
  if (options.excludeHidden) {
    if (game.isHidden === true) return false;
    if (game.ownershipSource === 'played_history' && game.achievementsFetchFailed === true) {
      return false;
    }
  }
  return matchesDeviceFilter(game, options.device);
}

export function applySummaryFilterOptions(
  filter: Record<string, any>,
  options: SummaryFilterOptions = {},
): void {
  if (options.excludeHidden) {
    if (!filter.$and) filter.$and = [];
    filter.$and.push(
      {
        $or: [
          { ownershipSource: { $ne: 'played_history' } },
          { achievementsFetchFailed: { $ne: true } },
        ],
      },
      { isHidden: { $ne: true } },
    );
  }

  if (options.device === 'PlayAnywhere') {
    if (!filter.$and) filter.$and = [];
    filter.$and.push(
      { devices: 'PC' },
      { devices: { $in: ['XboxSeries', 'XboxOne', 'Xbox360'] } },
    );
  } else if (options.device === 'ConsoleOnly') {
    if (!filter.$and) filter.$and = [];
    filter.$and.push(
      { devices: { $in: ['XboxSeries', 'XboxOne', 'Xbox360'] } },
      { devices: { $nin: ['PC'] } },
    );
  } else if (options.device) {
    filter.devices = options.device;
  }
}

function summarizeSteamFromDocuments(
  profileId: string,
  allGames: PlainDocument[],
  allAchievements: PlainDocument[],
  options: SummaryFilterOptions,
): ProfileGameSummary {
  const games = allGames.filter((game) => (
    game.platform === 'steam'
    && sameId(game.profileId, profileId)
    && matchesSummaryOptions(game, options)
  ));
  const achievements = allAchievements.filter((achievement) => (
    achievement.platform === 'steam'
    && sameId(achievement.profileId, profileId)
  ));

  let totalAchievementsUnlocked = 0;
  let completedGamesTotal = 0;
  let eligibleGames = 0;
  let percentageTotal = 0;
  for (const game of games) {
    const unlocked = Number(game.achievementsUnlocked ?? 0) || 0;
    const total = Number(game.achievementsTotal ?? 0) || 0;
    totalAchievementsUnlocked += unlocked;
    if (Number(game.completionPercent) === 100) completedGamesTotal++;
    if (unlocked > 0 && total > 0) {
      eligibleGames++;
      percentageTotal += (unlocked / total) * 100;
    }
  }

  const groups = new Map<string, { total: number; unlocked: number }>();
  let rareAchievementsTotal = 0;
  for (const achievement of achievements) {
    if (!isAvailable(achievement)) continue;
    if (hasValue(achievement.groupId) && achievement.groupId !== '') {
      const key = `${String(achievement.gameId)}\u0000${String(achievement.groupId)}`;
      let group = groups.get(key);
      if (!group) {
        group = { total: 0, unlocked: 0 };
        groups.set(key, group);
      }
      group.total++;
      if (achievement.unlockedAt) group.unlocked++;
    }
    if (
      hasValue(achievement.unlockedAt)
      && typeof achievement.globalPercent === 'number'
      && achievement.globalPercent < 10
    ) {
      rareAchievementsTotal++;
    }
  }

  let completedGroupsTotal = 0;
  for (const group of groups.values()) {
    if (group.unlocked === group.total) completedGroupsTotal++;
  }

  const averageCompletionPercent = eligibleGames > 0
    ? Math.round((percentageTotal / eligibleGames) * 100) / 100
    : undefined;

  return {
    totalGames: games.length,
    totalAchievementsUnlocked,
    completedGamesTotal,
    completedGroupsTotal,
    completedTotal: completedGroupsTotal,
    ...(averageCompletionPercent !== undefined && { averageCompletionPercent }),
    rareAchievementsTotal,
  };
}

function summarizeXboxFromDocuments(
  profileId: string,
  profileDoc: any,
  allGames: PlainDocument[],
  options: SummaryFilterOptions,
): ProfileGameSummary {
  const profileGames = allGames.filter((game) => (
    game.platform === 'xbox' && sameId(game.profileId, profileId)
  ));
  const games = profileGames.filter((game) => matchesSummaryOptions(game, options));

  let totalCurrentGamerscore = 0;
  let totalMaxGamerscore = 0;
  let totalAchievementsUnlocked = 0;
  for (const game of games) {
    totalCurrentGamerscore += Number(game.currentGamerscore ?? 0) || 0;
    totalMaxGamerscore += Number(game.maxGamerscore ?? 0) || 0;
    totalAchievementsUnlocked += Number(game.achievementsUnlocked ?? 0) || 0;
  }

  const summaryMythics = profileDoc?.xboxAchievementSummary?.mythicsUnlocked;
  const mythicAchievementsUnlocked = typeof summaryMythics === 'number' && summaryMythics > 0
    ? summaryMythics
    : profileGames.filter((game) => game.isMythic === true).length;

  return {
    totalGames: games.length,
    totalCurrentGamerscore,
    totalMaxGamerscore,
    totalAchievementsUnlocked,
    mythicAchievementsUnlocked,
  };
}

function summarizePlayStationFromDocuments(
  profileId: string,
  allGames: PlainDocument[],
  options: SummaryFilterOptions,
): ProfileGameSummary {
  const profileGames = allGames.filter((game) => (
    game.platform === 'playstation' && sameId(game.profileId, profileId)
  ));
  const filteredGames = profileGames.filter((game) => matchesSummaryOptions(game, options));
  const trophySummary: TrophySummary = {
    totalBronze: 0,
    totalSilver: 0,
    totalGold: 0,
    totalPlatinum: 0,
  };
  for (const game of profileGames) {
    trophySummary.totalBronze += Number(game.trophyBronze ?? 0) || 0;
    trophySummary.totalSilver += Number(game.trophySilver ?? 0) || 0;
    trophySummary.totalGold += Number(game.trophyGold ?? 0) || 0;
    trophySummary.totalPlatinum += Number(game.trophyPlatinum ?? 0) || 0;
  }
  return {
    totalGames: filteredGames.length,
    trophySummary,
  };
}

async function summarizeMongo(
  platform: 'steam' | 'xbox' | 'playstation',
  profileDoc: any,
  filter: Record<string, any>,
  options: SummaryFilterOptions,
): Promise<ProfileGameSummary> {
  const totalGames = await Game.countDocuments(filter);

  if (platform === 'steam') {
    const [achAgg, groupAgg, completedGames, rarityAgg, avgAgg] = await Promise.all([
      Game.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$achievementsUnlocked', 0] } } } },
      ]),
      Achievement.aggregate([
        {
          $match: {
            platform: 'steam',
            profileId: filter.profileId,
            groupId: { $exists: true, $nin: [null, ''] },
            availability: { $nin: ['archived', 'removed'] },
          },
        },
        {
          $group: {
            _id: { gameId: '$gameId', groupId: '$groupId' },
            total: { $sum: 1 },
            unlocked: { $sum: { $cond: [{ $ifNull: ['$unlockedAt', false] }, 1, 0] } },
          },
        },
        { $match: { $expr: { $eq: ['$unlocked', '$total'] } } },
        { $count: 'count' },
      ]),
      Game.countDocuments({ ...filter, completionPercent: 100 }),
      Achievement.countDocuments({
        profileId: filter.profileId,
        platform: 'steam',
        unlockedAt: { $exists: true, $ne: null },
        globalPercent: { $lt: 10 },
        availability: { $nin: ['archived', 'removed'] },
      }),
      Game.aggregate([
        {
          $match: {
            ...filter,
            achievementsUnlocked: { $gt: 0 },
            achievementsTotal: { $gt: 0 },
          },
        },
        {
          $project: {
            percentage: {
              $multiply: [
                { $divide: ['$achievementsUnlocked', '$achievementsTotal'] },
                100,
              ],
            },
          },
        },
        { $group: { _id: null, average: { $avg: '$percentage' } } },
      ]),
    ]);

    const completedGroupsTotal = groupAgg.length > 0 ? groupAgg[0].count : 0;
    const averageCompletionPercent = avgAgg.length > 0 && typeof avgAgg[0].average === 'number'
      ? Math.round(avgAgg[0].average * 100) / 100
      : undefined;

    return {
      totalGames,
      totalAchievementsUnlocked: achAgg.length > 0 ? achAgg[0].total : 0,
      completedGamesTotal: completedGames,
      completedGroupsTotal,
      completedTotal: completedGroupsTotal,
      ...(averageCompletionPercent !== undefined && { averageCompletionPercent }),
      rareAchievementsTotal: rarityAgg,
    };
  }

  if (platform === 'xbox') {
    const gsAgg = await Game.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalCurrentGamerscore: { $sum: { $ifNull: ['$currentGamerscore', 0] } },
          totalMaxGamerscore: { $sum: { $ifNull: ['$maxGamerscore', 0] } },
          totalAchievementsUnlocked: { $sum: { $ifNull: ['$achievementsUnlocked', 0] } },
        },
      },
    ]);
    const summaryMythics = profileDoc?.xboxAchievementSummary?.mythicsUnlocked;
    const mythicAchievementsUnlocked = typeof summaryMythics === 'number' && summaryMythics > 0
      ? summaryMythics
      : await Game.countDocuments({
          profileId: filter.profileId,
          platform: 'xbox',
          isMythic: true,
        });
    return {
      totalGames,
      totalCurrentGamerscore: gsAgg.length > 0 ? gsAgg[0].totalCurrentGamerscore : 0,
      totalMaxGamerscore: gsAgg.length > 0 ? gsAgg[0].totalMaxGamerscore : 0,
      totalAchievementsUnlocked: gsAgg.length > 0 ? gsAgg[0].totalAchievementsUnlocked : 0,
      mythicAchievementsUnlocked,
    };
  }

  const trophyAgg = await Game.aggregate([
    { $match: { profileId: filter.profileId, platform: 'playstation' } },
    {
      $group: {
        _id: null,
        totalBronze: { $sum: { $ifNull: ['$trophyBronze', 0] } },
        totalSilver: { $sum: { $ifNull: ['$trophySilver', 0] } },
        totalGold: { $sum: { $ifNull: ['$trophyGold', 0] } },
        totalPlatinum: { $sum: { $ifNull: ['$trophyPlatinum', 0] } },
      },
    },
  ]);

  return {
    totalGames,
    trophySummary: trophyAgg.length > 0
      ? {
          totalBronze: trophyAgg[0].totalBronze,
          totalSilver: trophyAgg[0].totalSilver,
          totalGold: trophyAgg[0].totalGold,
          totalPlatinum: trophyAgg[0].totalPlatinum,
        }
      : { totalBronze: 0, totalSilver: 0, totalGold: 0, totalPlatinum: 0 },
  };
}

export async function computeProfileGameSummary(params: {
  platform: 'steam' | 'xbox' | 'playstation';
  profileId: string;
  profileDoc: any;
  filter: Record<string, any>;
  options?: SummaryFilterOptions;
}): Promise<ProfileGameSummary> {
  const { platform, profileId, profileDoc, filter, options = {} } = params;
  const scanGames = getDocumentScanner(Game);
  const scanAchievements = getDocumentScanner(Achievement);

  if (scanGames && (platform !== 'steam' || scanAchievements)) {
    const allGames = await scanGames();
    if (platform === 'steam') {
      const allAchievements = await scanAchievements!();
      return summarizeSteamFromDocuments(profileId, allGames, allAchievements, options);
    }
    if (platform === 'xbox') {
      return summarizeXboxFromDocuments(profileId, profileDoc, allGames, options);
    }
    return summarizePlayStationFromDocuments(profileId, allGames, options);
  }

  return summarizeMongo(platform, profileDoc, filter, options);
}

/**
 * Steam base-game completion for a page of games. SQLite scans its in-memory
 * document cache once instead of invoking mingo for every page request.
 */
export async function getSteamBaseCompletionMap(
  profileId: unknown,
  gameIds: unknown[],
): Promise<Map<string, { total: number; unlocked: number }>> {
  const wanted = new Set(gameIds.map((id) => String(id)));
  const scanAchievements = getDocumentScanner(Achievement);

  if (scanAchievements) {
    const achievements = await scanAchievements();
    const map = new Map<string, { total: number; unlocked: number }>();
    for (const achievement of achievements) {
      if (
        achievement.platform !== 'steam'
        || !sameId(achievement.profileId, profileId)
        || achievement.groupId !== '0'
        || !isAvailable(achievement)
        || !wanted.has(String(achievement.gameId))
      ) {
        continue;
      }
      const key = String(achievement.gameId);
      let entry = map.get(key);
      if (!entry) {
        entry = { total: 0, unlocked: 0 };
        map.set(key, entry);
      }
      entry.total++;
      if (achievement.unlockedAt) entry.unlocked++;
    }
    return map;
  }

  const baseGroupAgg = await Achievement.aggregate([
    {
      $match: {
        platform: 'steam',
        profileId,
        gameId: { $in: gameIds },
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
  return new Map(
    baseGroupAgg.map((entry: any) => [
      String(entry._id),
      { total: entry.total, unlocked: entry.unlocked },
    ]),
  );
}

/** PlayStation Platinum fallback for a page of games, optimized for SQLite. */
export async function getPlayStationPlatinumGameIds(
  profileId: unknown,
  gameIds: unknown[],
): Promise<Set<string>> {
  const wanted = new Set(gameIds.map((id) => String(id)));
  const scanAchievements = getDocumentScanner(Achievement);

  if (scanAchievements) {
    const achievements = await scanAchievements();
    const ids = new Set<string>();
    for (const achievement of achievements) {
      if (
        achievement.platform === 'playstation'
        && sameId(achievement.profileId, profileId)
        && achievement.trophyGrade === 'platinum'
        && wanted.has(String(achievement.gameId))
      ) {
        ids.add(String(achievement.gameId));
      }
    }
    return ids;
  }

  const platinumFilter: QueryFilter<IAchievement> = {
    platform: 'playstation',
    profileId: profileId as IAchievement['profileId'],
    gameId: { $in: gameIds as IAchievement['gameId'][] },
    trophyGrade: 'platinum',
  };
  const platinumGameIds = await Achievement.distinct('gameId', platinumFilter);
  return new Set(platinumGameIds.map((id) => String(id)));
}
