export type Platform = 'steam' | 'xbox' | 'playstation';

export interface ProfileFixture {
  _id: string;
  platform: Platform;
  profileId: string;
  displayName: string;
  isDefault?: boolean;
  createdAt?: string;
  updatedAt?: string;
  credentials?: Record<string, unknown>;
}

export interface GameFixture {
  _id: string;
  gameId: string;
  title: string;
  customTitle?: string;
  platform: Platform;
  profileId: string;
  achievementsTotal: number;
  achievementsUnlocked: number;
  completionPercent: number;
  capsuleImagePath?: string;
  iconImagePath?: string;
  heroImagePath?: string;
  currentGamerscore?: number;
  maxGamerscore?: number;
  trophyBronze?: number;
  trophySilver?: number;
  trophyGold?: number;
  trophyPlatinum?: number;
  hasPlatinum?: boolean;
  isMythic?: boolean;
  hasAchievementGroups?: boolean;
  baseGameAchievementsTotal?: number;
  baseGameAchievementsUnlocked?: number;
  baseGameComplete?: boolean;
  devices?: string[];
  playTimeMinutes?: number;
  lastPlayed?: string;
  lastSyncedAt?: string;
  isHidden?: boolean;
  ownershipSource?: 'owned' | 'family_shared' | 'played_history';
  achievementsFetchFailed?: boolean;
  rareAchievements?: number;
}

export interface AchievementFixture {
  _id: string;
  achievementId: string;
  gameId: string;
  platform: Platform;
  profileId: string;
  name: string;
  description?: string;
  unlockedAt?: string | null;
  iconPath?: string;
  iconGrayPath?: string;
  groupId?: string;
  groupName?: string;
  groupOrder?: number;
  globalPercent?: number;
  rarityCategory?: string;
  availability?: 'active' | 'archived' | 'removed';
  trophyGrade?: 'bronze' | 'silver' | 'gold' | 'platinum';
  isHidden?: boolean;
  gamerscore?: number;
}

export interface SettingFixture {
  key: string;
  value?: string;
  category: string;
  isSecret?: boolean;
}

export interface SyncRunFixture {
  _id: string;
  profileId: string;
  status: 'success' | 'failed';
  startedAt: string;
  completedAt: string;
  error?: string;
}

export interface SyncStatusPayload {
  current: {
    operationId: string;
    status: string;
    progress: number;
    message: string;
    phase?: string;
  } | null;
  lastCompleted?: {
    completedAt: string;
    status: 'success' | 'failed';
    error?: string;
  } | null;
}

export interface BackupStatusPayload {
  current: {
    jobId: string;
    status: string;
    progress: number;
    message: string;
  } | null;
  lastCompleted: {
    completedAt: string;
    downloadedAt?: string;
    jobId: string;
  } | null;
  ready: boolean;
}

export interface RestoreStatusPayload {
  current: {
    jobId: string;
    status: string;
    progress: number;
    message: string;
  } | null;
  lastCompleted: {
    completedAt: string;
    metadata?: Record<string, number>;
  } | null;
  lastFailed?: {
    createdAt: string;
    error: string;
    jobId: string;
  } | null;
}

export interface TrophyImportResult {
  imported: Array<{
    gameId: string;
    title: string;
    trophiesTotal: number;
    trophiesUnlocked: number;
  }>;
  updated?: Array<{
    gameId: string;
    title: string;
    trophiesTotal: number;
    trophiesUnlocked: number;
  }>;
  skipped: Array<{ gameId: string; reason?: string }>;
  ignored?: Array<{ file: string; reason: string }>;
  errors: Array<{ file: string; error: string }>;
}

export interface ApiState {
  profiles: ProfileFixture[];
  games: GameFixture[];
  achievements: AchievementFixture[];
  settings: SettingFixture[];
  syncRuns: SyncRunFixture[];
  syncStatus: Record<string, SyncStatusPayload>;
  backup: BackupStatusPayload;
  restore: RestoreStatusPayload;
  authXboxUrl: string;
  trophyImportResult: TrophyImportResult;
}

/** Fixed "now" used by the test clock so relative dates are deterministic. */
export const FIXED_NOW = new Date('2026-12-15T12:00:00.000Z');

export const DEFAULT_CREATED_AT = '2026-01-10T09:00:00.000Z';
export const DEFAULT_LAST_SYNC = '2026-12-15T10:00:00.000Z';
export const FIXED_UNLOCKED_AT = '2026-12-01T12:00:00.000Z';

function game(partial: Partial<GameFixture> & Pick<GameFixture, '_id' | 'gameId' | 'title' | 'platform' | 'profileId'>): GameFixture {
  const completionPercent = partial.completionPercent ?? 50;
  const total = partial.achievementsTotal ?? 10;
  return {
    achievementsUnlocked: Math.round((total * completionPercent) / 100),
    completionPercent,
    lastPlayed: '2026-12-10T12:00:00.000Z',
    lastSyncedAt: DEFAULT_LAST_SYNC,
    playTimeMinutes: 320,
    ...partial,
    achievementsTotal: total,
  };
}

export function createDefaultState(): ApiState {
  const profiles: ProfileFixture[] = [
    {
      _id: 'steam-1',
      platform: 'steam',
      profileId: '76561198000000001',
      displayName: 'Nova',
      isDefault: true,
      createdAt: DEFAULT_CREATED_AT,
    },
    {
      _id: 'steam-2',
      platform: 'steam',
      profileId: '76561198000000002',
      displayName: 'Alt Nova',
      isDefault: false,
      createdAt: DEFAULT_CREATED_AT,
    },
    {
      _id: 'xbox-1',
      platform: 'xbox',
      profileId: 'XBL-NOVA',
      displayName: 'Nova',
      isDefault: true,
      createdAt: DEFAULT_CREATED_AT,
      credentials: { expiresAt: '2099-01-01T00:00:00.000Z' },
    },
    {
      _id: 'ps-1',
      platform: 'playstation',
      profileId: 'PSN-NOVA',
      displayName: 'Nova',
      isDefault: true,
      createdAt: DEFAULT_CREATED_AT,
      credentials: {
        configured: true,
        expiresAt: '2099-01-01T00:00:00.000Z',
        refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
        refreshTokenConfigured: true,
      },
    },
  ];

  const games: GameFixture[] = [
    // Steam
    game({
      _id: 's1',
      gameId: '1001',
      title: 'Hollow Knight',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 6,
      achievementsUnlocked: 3,
      completionPercent: 50,
      capsuleImagePath: 'mock/steam/hollow-knight.svg',
      heroImagePath: 'mock/steam/hollow-knight-hero.svg',
      iconImagePath: 'mock/steam/hollow-knight.svg',
      hasAchievementGroups: true,
      playTimeMinutes: 1350,
      rareAchievements: 2,
    }),
    game({
      _id: 's2',
      gameId: '1002',
      title: 'Celeste',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 2,
      achievementsUnlocked: 1,
      completionPercent: 50,
      capsuleImagePath: 'mock/steam/celeste.svg',
      heroImagePath: 'mock/steam/celeste-hero.svg',
      iconImagePath: 'mock/steam/celeste.svg',
      rareAchievements: 1,
      playTimeMinutes: 95,
    }),
    game({
      _id: 's3',
      gameId: '1003',
      title: 'Portal 2',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 1,
      completionPercent: 10,
      isHidden: true,
      capsuleImagePath: 'mock/steam/portal-2.svg',
    }),
    game({
      _id: 's4',
      gameId: '1004',
      title: 'Hades',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 4,
      completionPercent: 40,
      capsuleImagePath: 'mock/steam/hades.svg',
    }),
    game({
      _id: 's5',
      gameId: '1005',
      title: 'Stardew Valley',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 7,
      completionPercent: 70,
      capsuleImagePath: 'mock/steam/stardew.svg',
    }),
    game({
      _id: 's6',
      gameId: '1006',
      title: 'Terraria',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 10,
      completionPercent: 100,
      baseGameComplete: true,
      rareAchievements: 1,
      capsuleImagePath: 'mock/steam/terraria.svg',
    }),
    game({
      _id: 's7',
      gameId: '1007',
      title: 'Disco Elysium',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 0,
      completionPercent: 0,
      capsuleImagePath: 'mock/steam/disco.svg',
    }),
    game({
      _id: 's8',
      gameId: '1008',
      title: 'Outer Wilds',
      platform: 'steam',
      profileId: 'steam-1',
      achievementsTotal: 10,
      achievementsUnlocked: 5,
      completionPercent: 50,
      capsuleImagePath: 'mock/steam/outer-wilds.svg',
    }),
    game({
      _id: 's9',
      gameId: '1009',
      title: 'Half-Life 3',
      platform: 'steam',
      profileId: 'steam-2',
      achievementsTotal: 10,
      achievementsUnlocked: 3,
      completionPercent: 30,
    }),

    // Xbox
    game({
      _id: 'x1',
      gameId: '2001',
      title: 'Halo Infinite',
      platform: 'xbox',
      profileId: 'xbox-1',
      achievementsTotal: 4,
      achievementsUnlocked: 2,
      completionPercent: 50,
      currentGamerscore: 150,
      maxGamerscore: 225,
      capsuleImagePath: 'mock/xbox/halo-infinite.svg',
      heroImagePath: 'mock/xbox/halo-infinite-hero.svg',
      iconImagePath: 'mock/xbox/halo-infinite.svg',
      devices: ['XboxSeries', 'PC'],
      playTimeMinutes: 1250,
      hasAchievementGroups: true,
      baseGameAchievementsTotal: 2,
      baseGameAchievementsUnlocked: 1,
    }),
    game({
      _id: 'x2',
      gameId: '2002',
      title: 'Forza Horizon 5',
      platform: 'xbox',
      profileId: 'xbox-1',
      achievementsTotal: 4,
      achievementsUnlocked: 4,
      completionPercent: 100,
      currentGamerscore: 1000,
      maxGamerscore: 1000,
      isMythic: true,
      capsuleImagePath: 'mock/xbox/forza.svg',
      devices: ['XboxSeries', 'PC'],
    }),
    game({
      _id: 'x3',
      gameId: '2003',
      title: 'Halo 3',
      platform: 'xbox',
      profileId: 'xbox-1',
      achievementsTotal: 2,
      achievementsUnlocked: 1,
      completionPercent: 50,
      currentGamerscore: 50,
      maxGamerscore: 100,
      capsuleImagePath: 'mock/xbox/halo-3.svg',
      devices: ['Xbox360'],
    }),
    game({
      _id: 'x4',
      gameId: '2004',
      title: 'Starfield',
      platform: 'xbox',
      profileId: 'xbox-1',
      achievementsTotal: 10,
      achievementsUnlocked: 5,
      completionPercent: 20,
      currentGamerscore: 100,
      maxGamerscore: 200,
      capsuleImagePath: 'mock/xbox/starfield.svg',
      devices: ['XboxSeries', 'PC'],
    }),
    game({
      _id: 'x5',
      gameId: '2005',
      title: 'Grounded',
      platform: 'xbox',
      profileId: 'xbox-1',
      achievementsTotal: 10,
      achievementsUnlocked: 1,
      completionPercent: 10,
      currentGamerscore: 10,
      maxGamerscore: 100,
      isHidden: true,
      devices: ['XboxOne', 'PC'],
    }),

    // PlayStation
    game({
      _id: 'p1',
      gameId: '3001',
      title: 'God of War Ragnarök',
      platform: 'playstation',
      profileId: 'ps-1',
      achievementsTotal: 7,
      achievementsUnlocked: 3,
      completionPercent: 43,
      trophyPlatinum: 1,
      trophyGold: 2,
      trophySilver: 0,
      trophyBronze: 0,
      hasPlatinum: true,
      capsuleImagePath: 'mock/playstation/gow-ragnarok.svg',
      heroImagePath: 'mock/playstation/gow-ragnarok-hero.svg',
      iconImagePath: 'mock/playstation/gow-ragnarok.svg',
      devices: ['PS5'],
      playTimeMinutes: 1350,
      hasAchievementGroups: true,
    }),
    game({
      _id: 'p2',
      gameId: '3002',
      title: 'Astro Bot',
      platform: 'playstation',
      profileId: 'ps-1',
      achievementsTotal: 3,
      achievementsUnlocked: 2,
      completionPercent: 67,
      trophyPlatinum: 1,
      trophyGold: 1,
      trophySilver: 0,
      trophyBronze: 1,
      hasPlatinum: true,
      capsuleImagePath: 'mock/playstation/astro-bot.svg',
      devices: ['PS5'],
    }),
    game({
      _id: 'p3',
      gameId: '3003',
      title: 'Bloodborne',
      platform: 'playstation',
      profileId: 'ps-1',
      achievementsTotal: 10,
      achievementsUnlocked: 5,
      completionPercent: 50,
      trophyPlatinum: 0,
      trophyGold: 1,
      trophySilver: 2,
      trophyBronze: 2,
      hasPlatinum: true,
      capsuleImagePath: 'mock/playstation/bloodborne.svg',
      devices: ['PS4'],
    }),
    game({
      _id: 'p4',
      gameId: '3004',
      title: 'Gran Turismo 7',
      platform: 'playstation',
      profileId: 'ps-1',
      achievementsTotal: 10,
      achievementsUnlocked: 3,
      completionPercent: 30,
      trophyPlatinum: 0,
      trophyGold: 0,
      trophySilver: 1,
      trophyBronze: 2,
      hasPlatinum: false,
      capsuleImagePath: 'mock/playstation/gran-turismo.svg',
      devices: ['PS5', 'PS4'],
    }),
    game({
      _id: 'p5',
      gameId: '3005',
      title: 'Returnal',
      platform: 'playstation',
      profileId: 'ps-1',
      achievementsTotal: 10,
      achievementsUnlocked: 2,
      completionPercent: 20,
      trophyPlatinum: 0,
      trophyGold: 0,
      trophySilver: 1,
      trophyBronze: 1,
      isHidden: true,
      devices: ['PS5'],
    }),
  ];

  const steamArchived: AchievementFixture = {
    _id: 's1-archived',
    achievementId: 'sa-archived',
    gameId: 's1',
    platform: 'steam',
    profileId: 'steam-1',
    name: 'Removed Trial',
    description: 'No longer obtainable.',
    unlockedAt: FIXED_UNLOCKED_AT,
    availability: 'archived',
  };

  const achievements: AchievementFixture[] = [
    // Steam — Hollow Knight (grouped, archived)
    {
      _id: 'sa1',
      achievementId: 'sa1',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'First Steps',
      description: 'Complete the opening chapter.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/sa1.svg',
      iconGrayPath: 'mock/ach/sa1-gray.svg',
      groupId: '0',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 72.4,
      rarityCategory: 'Common',
    },
    {
      _id: 'sa2',
      achievementId: 'sa2',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Rare Collector',
      description: 'Find every hidden collectible.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/sa2.svg',
      groupId: '0',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 4.2,
      rarityCategory: 'Rare',
    },
    {
      _id: 'sa3',
      achievementId: 'sa3',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Untouchable',
      description: 'Finish a run without taking damage.',
      iconGrayPath: 'mock/ach/sa3-gray.svg',
      groupId: '0',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 1.8,
      rarityCategory: 'Ultra Rare',
    },
    {
      _id: 'sd1',
      achievementId: 'sd1',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Master of the Arena',
      description: 'Defeat every challenger.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/sd1.svg',
      groupId: '1',
      groupName: 'The Lost Chapters',
      groupOrder: 1,
      globalPercent: 12.6,
      rarityCategory: 'Very Rare',
    },
    {
      _id: 'sd2',
      achievementId: 'sd2',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Second Wind',
      description: 'Return after the final credits.',
      iconGrayPath: 'mock/ach/sd2-gray.svg',
      groupId: '1',
      groupName: 'The Lost Chapters',
      groupOrder: 1,
      globalPercent: 33.1,
    },
    {
      _id: 'sd3',
      achievementId: 'sd3',
      gameId: 's1',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Perfect Run',
      description: 'Complete every challenge without a retry.',
      iconGrayPath: 'mock/ach/sd3-gray.svg',
      groupId: '1',
      groupName: 'The Lost Chapters',
      groupOrder: 1,
      globalPercent: 0.7,
      rarityCategory: 'Ultra Rare',
    },
    steamArchived,

    // Steam — Celeste (flat + archived)
    {
      _id: 'c1',
      achievementId: 'c1',
      gameId: 's2',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Summit',
      description: 'Reach the top of the mountain.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/c1.svg',
      globalPercent: 45.2,
    },
    {
      _id: 'c2',
      achievementId: 'c2',
      gameId: 's2',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Golden Strawberry',
      description: 'Collect every strawberry without dying.',
      iconGrayPath: 'mock/ach/c2-gray.svg',
      globalPercent: 2.1,
      rarityCategory: 'Rare',
    },
    {
      _id: 'c3',
      achievementId: 'c3',
      gameId: 's2',
      platform: 'steam',
      profileId: 'steam-1',
      name: 'Removed Celeste Trial',
      unlockedAt: FIXED_UNLOCKED_AT,
      availability: 'removed',
    },

    // Xbox — Halo Infinite (grouped)
    {
      _id: 'xa1',
      achievementId: 'xa1',
      gameId: 'x1',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'First Blood',
      description: 'Earn your first kill.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/xa1.svg',
      gamerscore: 50,
      groupId: 'base',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 4.2,
      rarityCategory: 'Rare',
    },
    {
      _id: 'xa2',
      achievementId: 'xa2',
      gameId: 'x1',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'Locked Base Achievement',
      description: 'Still needed for Mythic.',
      iconGrayPath: 'mock/ach/xa2.svg',
      iconPath: 'mock/ach/xa2.svg',
      gamerscore: 25,
      groupId: 'base',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 63.7,
    },
    {
      _id: 'xd1',
      achievementId: 'xd1',
      gameId: 'x1',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'DLC Achievement',
      description: 'Not needed for Mythic.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/xd1.svg',
      gamerscore: 100,
      groupId: 'addon',
      groupName: 'DLC / Update',
      groupOrder: 1,
    },
    {
      _id: 'xd2',
      achievementId: 'xd2',
      gameId: 'x1',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'Locked DLC Achievement',
      iconGrayPath: 'mock/ach/xd2.svg',
      iconPath: 'mock/ach/xd2.svg',
      gamerscore: 50,
      groupId: 'addon',
      groupName: 'DLC / Update',
      groupOrder: 1,
    },

    // Xbox — Halo 3 (flat)
    {
      _id: 'xh1',
      achievementId: 'xh1',
      gameId: 'x3',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'Campaign Complete',
      description: 'Finish the campaign.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/xh1.svg',
      gamerscore: 50,
    },
    {
      _id: 'xh2',
      achievementId: 'xh2',
      gameId: 'x3',
      platform: 'xbox',
      profileId: 'xbox-1',
      name: 'Legendary Finish',
      description: 'Finish on Legendary.',
      iconGrayPath: 'mock/ach/xh2.svg',
      iconPath: 'mock/ach/xh2.svg',
      gamerscore: 50,
    },

    // PlayStation — God of War Ragnarök (grouped, hidden trophy)
    {
      _id: 'pa1',
      achievementId: 'pa1',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Platinum Trophy',
      description: 'Collect every trophy.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/pa1.svg',
      trophyGrade: 'platinum',
      groupId: 'default',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 2.9,
      rarityCategory: 'Ultra Rare',
    },
    {
      _id: 'pa2',
      achievementId: 'pa2',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Gold Trophy',
      description: 'Complete the main story.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/pa2.svg',
      trophyGrade: 'gold',
      groupId: 'default',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 8.2,
      rarityCategory: 'Very Rare',
    },
    {
      _id: 'pa3',
      achievementId: 'pa3',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Silver Trophy',
      description: 'Complete a side quest.',
      iconGrayPath: 'mock/ach/pa3.svg',
      iconPath: 'mock/ach/pa3.svg',
      trophyGrade: 'silver',
      groupId: 'default',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 15.4,
      rarityCategory: 'Rare',
    },
    {
      _id: 'pa4',
      achievementId: 'pa4',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Bronze Trophy',
      description: 'Open a chest.',
      iconGrayPath: 'mock/ach/pa4.svg',
      iconPath: 'mock/ach/pa4.svg',
      trophyGrade: 'bronze',
      groupId: 'default',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 70.1,
    },
    {
      _id: 'pa5',
      achievementId: 'pa5',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Hidden Trophy',
      isHidden: true,
      iconGrayPath: 'mock/ach/pa5.svg',
      iconPath: 'mock/ach/pa5.svg',
      trophyGrade: 'bronze',
      groupId: 'default',
      groupName: 'Base Game',
      groupOrder: 0,
      globalPercent: 18.3,
    },
    {
      _id: 'pd1',
      achievementId: 'pd1',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'New Game Plus Gold',
      description: 'Finish New Game+.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/pd1.svg',
      trophyGrade: 'gold',
      groupId: '001',
      groupName: 'New Game+',
      groupOrder: 1,
      globalPercent: 5.5,
      rarityCategory: 'Very Rare',
    },
    {
      _id: 'pd2',
      achievementId: 'pd2',
      gameId: 'p1',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'New Game Plus Silver',
      description: 'Finish a challenge.',
      iconGrayPath: 'mock/ach/pd2.svg',
      iconPath: 'mock/ach/pd2.svg',
      trophyGrade: 'silver',
      groupId: '001',
      groupName: 'New Game+',
      groupOrder: 1,
      globalPercent: 12.4,
      rarityCategory: 'Rare',
    },

    // PlayStation — Astro Bot (flat)
    {
      _id: 'pb1',
      achievementId: 'pb1',
      gameId: 'p2',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Rescue Bot',
      description: 'Rescue a bot.',
      unlockedAt: FIXED_UNLOCKED_AT,
      iconPath: 'mock/ach/pb1.svg',
      trophyGrade: 'gold',
    },
    {
      _id: 'pb2',
      achievementId: 'pb2',
      gameId: 'p2',
      platform: 'playstation',
      profileId: 'ps-1',
      name: 'Lost Bot',
      description: 'Find another bot.',
      iconGrayPath: 'mock/ach/pb2.svg',
      iconPath: 'mock/ach/pb2.svg',
      trophyGrade: 'silver',
    },
  ];

  const syncStatus: Record<string, SyncStatusPayload> = {};
  const syncRuns: SyncRunFixture[] = [];
  for (const profile of profiles) {
    syncStatus[profile._id] = {
      current: null,
      lastCompleted: {
        completedAt: DEFAULT_LAST_SYNC,
        status: 'success',
      },
    };
    syncRuns.push({
      _id: `run-${profile._id}`,
      profileId: profile._id,
      status: 'success',
      startedAt: '2026-12-15T09:58:00.000Z',
      completedAt: DEFAULT_LAST_SYNC,
    });
  }

  return {
    profiles,
    games,
    achievements,
    settings: [
      { key: 'scheduler_enabled', value: 'false', category: 'scheduler' },
      { key: 'scheduler_cron', value: '0 3 * * *', category: 'scheduler' },
    ],
    syncRuns,
    syncStatus,
    backup: {
      current: null,
      lastCompleted: null,
      ready: false,
    },
    restore: {
      current: null,
      lastCompleted: null,
      lastFailed: null,
    },
    authXboxUrl: 'https://login.example.test/oauth/authorize?client_id=cpak',
    trophyImportResult: {
      imported: [],
      updated: [],
      skipped: [],
      ignored: [],
      errors: [],
    },
  };
}

export function makeSteamAchievement(overrides: Partial<AchievementFixture> = {}): AchievementFixture {
  return {
    _id: 'custom-a1',
    achievementId: 'custom-a1',
    gameId: 's1',
    platform: 'steam',
    profileId: 'steam-1',
    name: 'Custom Achievement',
    description: 'A custom test achievement.',
    unlockedAt: FIXED_UNLOCKED_AT,
    iconPath: 'mock/ach/custom.svg',
    groupId: '0',
    groupName: 'Base Game',
    groupOrder: 0,
    globalPercent: 25,
    ...overrides,
  };
}

export function makeGame(overrides: Partial<GameFixture> & Pick<GameFixture, '_id' | 'gameId' | 'title' | 'platform' | 'profileId'>): GameFixture {
  return game(overrides);
}
