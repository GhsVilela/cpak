import { FastifyRequest, FastifyReply } from 'fastify';
import * as fs from 'fs';
import * as path from 'path';
import { Game } from '../../models/game.js';
import { Profile } from '../../models/profile.js';
import { Achievement } from '../../models/achievement.js';
import { logger } from '../../utils/logger.js';
import { config } from '../../utils/config.js';
import {
  applySummaryFilterOptions,
  computeProfileGameSummary,
  getPlayStationPlatinumGameIds,
  getSteamBaseCompletionMap,
  type SummaryFilterOptions,
} from '../../services/profileSummary.js';

interface GamesQuery {
  platform?: 'steam' | 'xbox' | 'playstation';
  profileId?: string;
  onlyCompleted?: string;
  /** Xbox: only games whose Mythic achievement has been earned. */
  onlyMythic?: string;
  /** PlayStation: only games whose Platinum trophy has been earned. */
  onlyPlatinum?: string;
  /** Steam: only games whose base-game achievements are complete. */
  onlyBaseCompleted?: string;
  excludeHidden?: string;
  limit?: string;
  offset?: string;
  sortBy?: string;
  sortOrder?: string;
  /** Console generation / platform filter for Xbox games: Xbox360 | XboxOne | XboxSeries | PC | PlayAnywhere | ConsoleOnly */
  device?: string;
  /** Search games by title (case-insensitive substring match) */
  search?: string;
  /** Set to false to omit profile-wide summary calculations. */
  includeStats?: string;
}

interface GameSummaryQuery {
  platform?: 'steam' | 'xbox' | 'playstation';
  profileId?: string;
  device?: string;
  excludeHidden?: string;
}

export async function getGames(
  req: FastifyRequest<{ Querystring: GamesQuery }>,
  reply: FastifyReply
) {
  try {
    const { 
      platform, 
      profileId, 
      onlyCompleted, 
      onlyMythic,
      onlyPlatinum,
      onlyBaseCompleted,
      excludeHidden,
      limit = '50', 
      offset = '0',
      sortBy = 'title',
      sortOrder = 'asc',
      device,
      search,
    } = req.query;

    // Parse and validate pagination params
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 500); // Max 500
    const offsetNum = Math.max(parseInt(offset, 10) || 0, 0);
    const includeStats = req.query.includeStats !== 'false';

    const filter: any = {};

    // Filter by platform
    if (platform) {
      if (!['steam', 'xbox', 'playstation'].includes(platform)) {
        return reply.status(400).send({ error: 'Invalid platform' });
      }
      filter.platform = platform;
    }

    // Filter by profileId
    let profileDoc: any = null;
    if (profileId) {
      const profile = await Profile.findById(profileId);
      if (!profile) {
        return reply.status(404).send({ error: 'Profile not found' });
      }
      profileDoc = profile;
      filter.profileId = profile._id;
    }

    // Filter by completion (100% only)
    if (onlyCompleted === 'true') {
      filter.completionPercent = 100;
    }

    // Platform-specific highlight filters
    if (onlyMythic === 'true' && platform === 'xbox') {
      filter.isMythic = true;
    }
    if (onlyPlatinum === 'true' && platform === 'playstation') {
      filter.trophyPlatinum = { $gt: 0 };
    }

    // Exclude hidden games (revoked licenses + manually hidden)
    if (excludeHidden === 'true') {
      if (!filter.$and) filter.$and = [];
      // Exclude revoked-license games (played_history + achievementsFetchFailed)
      filter.$and.push({
        $or: [
          { ownershipSource: { $ne: 'played_history' } },
          { achievementsFetchFailed: { $ne: true } },
        ],
      });
      // Exclude manually hidden games
      filter.$and.push({ isHidden: { $ne: true } });
    }

    // Filter by console generation / platform (Xbox only — matches devices[] array field)
    if (device === 'PlayAnywhere') {
      // Games available on both PC and at least one Xbox console
      filter.$and = [
        { devices: 'PC' },
        { devices: { $in: ['XboxSeries', 'XboxOne', 'Xbox360'] } },
      ];
    } else if (device === 'ConsoleOnly') {
      // Games on Xbox consoles but NOT on PC
      filter.$and = [
        { devices: { $in: ['XboxSeries', 'XboxOne', 'Xbox360'] } },
        { devices: { $nin: ['PC'] } },
      ];
    } else if (device) {
      // Inclusive match: games that include this platform (e.g. XboxSeries includes Play Anywhere)
      filter.devices = device;
    }

    // Search by title (case-insensitive substring match)
    if (search && search.trim()) {
      // Escape regex special characters to prevent ReDoS
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!filter.$and) filter.$and = [];
      filter.$and.push({
        $or: [
          { title: { $regex: escaped, $options: 'i' } },
          { customTitle: { $regex: escaped, $options: 'i' } },
        ],
      });
    }

    // Steam: filter to games whose base-game achievements are complete.
    // DLC/update sets are ignored: we use the base group ("0") when present and
    // treat fully completed games as base-complete when no base rows exist.
    if (onlyBaseCompleted === 'true' && filter.platform === 'steam' && filter.profileId) {
      const [completedBaseGroups, fullyCompletedGames] = await Promise.all([
        Achievement.aggregate([
          {
            $match: {
              platform: 'steam',
              profileId: filter.profileId,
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
          { $match: { $expr: { $eq: ['$unlocked', '$total'] } } },
        ]),
        Game.find({ ...filter, completionPercent: 100 }).select('_id').lean(),
      ]);

      const completedGameIds = new Set<unknown>();
      for (const entry of completedBaseGroups) completedGameIds.add(entry._id);
      for (const game of fullyCompletedGames) completedGameIds.add(game._id);

      filter._id = { $in: Array.from(completedGameIds) };
    }

    // Validate and build sort object
    const validSortFields = ['title', 'completionPercent', 'lastSyncedAt', 'achievementsTotal', 'currentGamerscore'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'title';
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    // Get total count for pagination metadata
    const totalCount = await Game.countDocuments(filter);

    // For Xbox profiles, aggregate total gamerscore and achievements across all
    // games (not just the current page).
    let totalCurrentGamerscore: number | undefined;
    let totalMaxGamerscore: number | undefined;
    let totalAchievementsUnlocked: number | undefined;
    let mythicAchievementsUnlocked: number | undefined;
    if (includeStats && filter.platform === 'xbox' && filter.profileId) {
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
      if (gsAgg.length > 0) {
        totalCurrentGamerscore = gsAgg[0].totalCurrentGamerscore;
        totalMaxGamerscore = gsAgg[0].totalMaxGamerscore;
        totalAchievementsUnlocked = gsAgg[0].totalAchievementsUnlocked;
      }

      // Prefer Xbox's own Mythic total from the TitleHub achievement summary.
      // Fall back to counting games flagged as Mythic when the summary is
      // missing or stale (e.g. the profile was synced before Mythic support,
      // or the summary reported 0 while tracked games are already Mythic).
      const summaryMythics = profileDoc?.xboxAchievementSummary?.mythicsUnlocked;
      if (typeof summaryMythics === 'number' && summaryMythics > 0) {
        mythicAchievementsUnlocked = summaryMythics;
      } else {
        mythicAchievementsUnlocked = await Game.countDocuments({
          profileId: filter.profileId,
          platform: 'xbox',
          isMythic: true,
        });
      }
    }

    // For Steam profiles, aggregate total achievements unlocked across all games
    if (includeStats && filter.platform === 'steam' && filter.profileId) {
      const achAgg = await Game.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$achievementsUnlocked', 0] } } } },
      ]);
      if (achAgg.length > 0) {
        totalAchievementsUnlocked = achAgg[0].total;
      }
    }

    // Steam profile statistics. Steam separates "games completed" from
    // "achievement sets completed", so expose them independently.
    let averageCompletionPercent: number | undefined;
    let completedGamesTotal: number | undefined;
    let completedGroupsTotal: number | undefined;
    let rareAchievementsTotal: number | undefined;
    if (includeStats && filter.platform === 'steam' && filter.profileId) {
      // Count completed achievement groups — the unit of completion. A non-split
      // game has a single group (its base achievements), so it counts once; a
      // game with separate DLC/update groups counts once per completed group.
      const groupAgg = await Achievement.aggregate([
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
      ]);
      completedGroupsTotal = groupAgg.length > 0 ? groupAgg[0].count : 0;

      const [completedGames, rarityAgg, avgAgg] = await Promise.all([
        Game.countDocuments({ ...filter, completionPercent: 100 }),
        Achievement.countDocuments({
          profileId: filter.profileId,
          platform: 'steam',
          unlockedAt: { $exists: true, $ne: null },
          globalPercent: { $lt: 10 },
          availability: { $nin: ['archived', 'removed'] },
        }),
        // Steam's average game completion rate averages each game's exact
        // unlocked/total fraction. Games with zero unlocked achievements are
        // not eligible and must not drag the average down.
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
      completedGamesTotal = completedGames;
      rareAchievementsTotal = rarityAgg;
      if (avgAgg.length > 0 && typeof avgAgg[0].average === 'number') {
        // Keep more precision in the API; Steam floors the value for display.
        averageCompletionPercent = Math.round(avgAgg[0].average * 100) / 100;
      }
    }

    // For PlayStation profiles, aggregate trophy summary across all games
    let trophySummary: { totalBronze: number; totalSilver: number; totalGold: number; totalPlatinum: number } | undefined;
    if (includeStats && filter.platform === 'playstation' && filter.profileId) {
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
      if (trophyAgg.length > 0) {
        trophySummary = {
          totalBronze: trophyAgg[0].totalBronze,
          totalSilver: trophyAgg[0].totalSilver,
          totalGold: trophyAgg[0].totalGold,
          totalPlatinum: trophyAgg[0].totalPlatinum,
        };
      }
    }

    // When sorting by completionPercent, use achievementsUnlocked as tiebreaker
    // so that games with 1 unlocked (0%) sort above games with 0 unlocked (0%)
    const sortSpec: Record<string, 1 | -1> = { [sortField]: sortDirection as 1 | -1 };
    if (sortField === 'completionPercent') {
      sortSpec.achievementsUnlocked = sortDirection as 1 | -1;
    }

    const games = await Game.find(filter)
      .collation({ locale: 'en', strength: 2 }) // Case-insensitive sorting
      .sort(sortSpec)
      .limit(limitNum)
      .skip(offsetNum)
      .lean();

    // Steam: expose per-game base-game completion. Achievement sets (DLC or
    // content updates) are ignored here; group "0" is Steam's base game. Games
    // without set data (legacy schema) fall back to their overall totals.
    let responseGames: any[] = games;
    if (filter.platform === 'steam' && filter.profileId && games.length > 0) {
      const baseGroupByGame = await getSteamBaseCompletionMap(
        filter.profileId,
        games.map((game) => game._id),
      );

      responseGames = games.map((game) => {
        const base = baseGroupByGame.get(String(game._id));
        if (base) {
          return {
            ...game,
            baseGameAchievementsTotal: base.total,
            baseGameAchievementsUnlocked: base.unlocked,
          };
        }
        if (!game.hasAchievementGroups) {
          return {
            ...game,
            baseGameAchievementsTotal: game.achievementsTotal ?? 0,
            baseGameAchievementsUnlocked: game.achievementsUnlocked ?? 0,
          };
        }
        return game;
      });
    }

    // PlayStation: expose whether each game defines a Platinum trophy. New
    // syncs store this on the game, but fall back to the trophy records so
    // libraries synced before the flag existed behave the same.
    if (filter.platform === 'playstation' && filter.profileId && games.length > 0) {
      const platinumGames = await getPlayStationPlatinumGameIds(
        filter.profileId,
        games.map((game) => game._id),
      );

      responseGames = responseGames.map((game) => ({
        ...game,
        hasPlatinum: game.hasPlatinum === true || platinumGames.has(String(game._id)),
      }));
    }

    reply.send({
      data: responseGames,
      pagination: {
        total: totalCount,
        limit: limitNum,
        offset: offsetNum,
        hasMore: offsetNum + games.length < totalCount,
        ...(totalCurrentGamerscore !== undefined && { totalCurrentGamerscore }),
        ...(totalMaxGamerscore !== undefined && { totalMaxGamerscore }),
        ...(totalAchievementsUnlocked !== undefined && { totalAchievementsUnlocked }),
        ...(averageCompletionPercent !== undefined && { averageCompletionPercent }),
        ...(completedGamesTotal !== undefined && { completedGamesTotal }),
        ...(completedGroupsTotal !== undefined && {
          completedGroupsTotal,
          // Backwards-compatible alias for older clients.
          completedTotal: completedGroupsTotal,
        }),
        ...(rareAchievementsTotal !== undefined && { rareAchievementsTotal }),
        ...(mythicAchievementsUnlocked !== undefined && { mythicAchievementsUnlocked }),
        ...(trophySummary !== undefined && { trophySummary }),
      }
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch games');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

export async function getGameSummary(
  req: FastifyRequest<{ Querystring: GameSummaryQuery }>,
  reply: FastifyReply,
) {
  try {
    const { platform, profileId, device, excludeHidden } = req.query;

    if (!platform || !['steam', 'xbox', 'playstation'].includes(platform)) {
      return reply.status(400).send({ error: 'Invalid platform' });
    }
    if (!profileId) {
      return reply.status(400).send({ error: 'profileId is required' });
    }

    const profile = await Profile.findById(profileId);
    if (!profile) {
      return reply.status(404).send({ error: 'Profile not found' });
    }

    const filter: any = {
      platform,
      profileId: profile._id,
    };
    const options: SummaryFilterOptions = {
      device,
      excludeHidden: excludeHidden === 'true',
    };
    applySummaryFilterOptions(filter, options);

    const summary = await computeProfileGameSummary({
      platform,
      profileId: String(profile._id),
      profileDoc: profile,
      filter,
      options,
    });

    reply.send({
      platform,
      profileId: String(profile._id),
      ...summary,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch game summary');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

export async function getGameById(
  req: FastifyRequest<{ Params: { id: string }; Querystring: { platform?: string; profileId?: string } }>,
  reply: FastifyReply
) {
  try {
    const { id } = req.params;
    const { platform, profileId } = req.query;

    let game;
    
    // If platform is provided, search by gameId and platform
    // Otherwise, assume id is MongoDB _id for backward compatibility
    if (platform) {
      const filter: any = { gameId: id, platform };
      
      // If profileId is provided, filter by it to ensure we get the correct profile's game
      if (profileId) {
        const profile = await Profile.findById(profileId);
        if (!profile) {
          return reply.status(404).send({ error: 'Profile not found' });
        }
        filter.profileId = profile._id;
      }
      
      game = await Game.findOne(filter).lean();
    } else {
      game = await Game.findById(id).lean();
    }
    
    if (!game) {
      return reply.status(404).send({ error: 'Game not found' });
    }

    reply.send(game);
  } catch (error) {
    logger.error({ error }, 'Failed to fetch game');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

const IMAGES_BASE_DIR = config.IMAGES_DIR;
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB

const IMAGE_DIMENSIONS: Record<string, { width: number; height: number }> = {
  icon: { width: 64, height: 64 },
  hero: { width: 1920, height: 620 },
  capsule: { width: 600, height: 900 },
};

export async function updateGameTitle(
  req: FastifyRequest<{ Params: { id: string }; Body: { customTitle?: string | null } }>,
  reply: FastifyReply
) {
  try {
    const { id } = req.params;
    const body = req.body as { customTitle?: string | null };

    if (body.customTitle !== undefined && body.customTitle !== null && typeof body.customTitle !== 'string') {
      return reply.status(400).send({ error: 'customTitle must be a string or null' });
    }

    const game = await Game.findById(id);
    if (!game) {
      return reply.status(404).send({ error: 'Game not found' });
    }

    if (body.customTitle === null) {
      game.customTitle = undefined;
    } else if (typeof body.customTitle === 'string') {
      const trimmed = body.customTitle.trim();
      if (trimmed.length === 0) {
        return reply.status(400).send({ error: 'customTitle cannot be empty' });
      }
      game.customTitle = trimmed;
    }

    await game.save();

    reply.send({
      _id: game._id,
      title: game.title,
      customTitle: game.customTitle ?? null,
      capsuleImagePath: game.capsuleImagePath,
      iconImagePath: game.iconImagePath,
      heroImagePath: game.heroImagePath,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to update game title');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

export async function uploadGameImage(
  req: FastifyRequest<{ Params: { id: string; imageType: string } }>,
  reply: FastifyReply
) {
  try {
    const { id, imageType } = req.params;

    if (!IMAGE_DIMENSIONS[imageType]) {
      return reply.status(400).send({ error: 'Invalid imageType. Must be icon, hero, or capsule' });
    }

    const game = await Game.findById(id);
    if (!game) {
      return reply.status(404).send({ error: 'Game not found' });
    }

    // @ts-ignore - multipart plugin adds file method to request
    const data = await req.file();
    if (!data) {
      return reply.status(400).send({ error: 'No file provided' });
    }

    const fileBuffer = await data.toBuffer();
    const sharp = (await import('sharp')).default;

    if (fileBuffer.length > MAX_IMAGE_SIZE) {
      return reply.status(400).send({ error: 'File exceeds 10MB limit' });
    }

    // Validate it's an actual image using Sharp metadata
    let metadata;
    try {
      metadata = await sharp(fileBuffer).metadata();
    } catch {
      return reply.status(400).send({ error: 'File is not a valid image' });
    }

    if (!metadata.width || !metadata.height) {
      return reply.status(400).send({ error: 'File is not a valid image' });
    }

    // Resize to target dimensions
    const dims = IMAGE_DIMENSIONS[imageType];
    const resizedBuffer = await sharp(fileBuffer)
      .resize(dims.width, dims.height, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 90 })
      .toBuffer();

    // Store the image
    const storageType = imageType === 'capsule' ? 'grid' : imageType;
    const gameDir = path.join(IMAGES_BASE_DIR, game.platform, game.gameId);
    fs.mkdirSync(gameDir, { recursive: true });
    const filename = `game_${storageType}.jpg`;
    const filePath = path.join(gameDir, filename);
    fs.writeFileSync(filePath, resizedBuffer);

    // Update game document with the relative path
    const relativePath = `${game.platform}/${game.gameId}/${filename}`;
    const fieldMap: Record<string, string> = {
      icon: 'iconImagePath',
      hero: 'heroImagePath',
      capsule: 'capsuleImagePath',
    };
    (game as any)[fieldMap[imageType]] = relativePath;
    await game.save();

    reply.send({
      _id: game._id,
      iconImagePath: game.iconImagePath,
      heroImagePath: game.heroImagePath,
      capsuleImagePath: game.capsuleImagePath,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to upload game image');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

export async function deleteGameImage(
  req: FastifyRequest<{ Params: { id: string; imageType: string } }>,
  reply: FastifyReply
) {
  try {
    const { id, imageType } = req.params;
    const fieldMap: Record<string, string> = {
      icon: 'iconImagePath',
      hero: 'heroImagePath',
      capsule: 'capsuleImagePath',
    };

    if (!fieldMap[imageType]) {
      return reply.status(400).send({ error: 'Invalid imageType. Must be icon, hero, or capsule' });
    }

    const game = await Game.findById(id);
    if (!game) {
      return reply.status(404).send({ error: 'Game not found' });
    }

    const field = fieldMap[imageType] as keyof typeof game;
    const currentPath = game[field] as string | undefined;

    if (!currentPath) {
      return reply.status(404).send({ error: 'No image to delete' });
    }

    // Delete the file from disk
    const absolutePath = path.join(IMAGES_BASE_DIR, currentPath);
    if (fs.existsSync(absolutePath)) {
      fs.unlinkSync(absolutePath);
      logger.info({ imageType, path: currentPath, gameId: game.gameId }, 'Deleted game image file');
    }

    // Clear the path in the database
    (game as any)[fieldMap[imageType]] = undefined;
    await game.save();

    reply.send({
      _id: game._id,
      iconImagePath: game.iconImagePath ?? null,
      heroImagePath: game.heroImagePath ?? null,
      capsuleImagePath: game.capsuleImagePath ?? null,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to delete game image');
    reply.status(500).send({ error: 'Internal server error' });
  }
}

export async function toggleGameHidden(
  req: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) {
  try {
    const { id } = req.params;

    const game = await Game.findById(id);
    if (!game) {
      return reply.status(404).send({ error: 'Game not found' });
    }

    game.isHidden = !game.isHidden;
    await game.save();

    reply.send({ _id: game._id, isHidden: game.isHidden });
  } catch (error) {
    logger.error({ error }, 'Failed to toggle game hidden status');
    reply.status(500).send({ error: 'Internal server error' });
  }
}
