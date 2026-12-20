import type { Page, Route } from '@playwright/test';
import {
  createDefaultState,
  makeGame,
  type ApiState,
  type GameFixture,
  type Platform,
  type ProfileFixture,
  type RestoreStatusPayload,
  type BackupStatusPayload,
  type SyncStatusPayload,
} from './data';

export interface ApiRequestLog {
  method: string;
  path: string;
  query: Record<string, string>;
  body?: unknown;
}

interface FailureRule {
  method: string;
  path: string | RegExp;
  status: number;
  body: unknown;
  times: number;
}

function matchesPath(path: string, matcher: string | RegExp) {
  return typeof matcher === 'string' ? path === matcher : matcher.test(path);
}

function isSecretSetting(key: string) {
  return /(secret|api_key|npsso|token)/i.test(key);
}

function gameFieldForSort(game: GameFixture, sortBy: string): string | number {
  switch (sortBy) {
    case 'completionPercent':
      return game.completionPercent;
    case 'achievementsTotal':
      return game.achievementsTotal;
    case 'currentGamerscore':
      return game.currentGamerscore ?? 0;
    case 'lastSyncedAt':
      return game.lastSyncedAt ?? '';
    default:
      return game.title.toLowerCase();
  }
}

function hashString(input: string) {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const ART_PALETTES = [
  ['#254b7e', '#78c7ff'],
  ['#492d60', '#d5a8ff'],
  ['#5b3a1e', '#ffc66d'],
  ['#1e5144', '#7ee8bb'],
  ['#4f2436', '#ff9ec4'],
  ['#2d4364', '#86d9ff'],
  ['#3b3c24', '#e4f078'],
];

function placeholderSvg(path: string) {
  const palette = ART_PALETTES[hashString(path) % ART_PALETTES.length];
  const label = path.split('/').pop()?.replace(/[-_]/g, ' ').replace(/\.svg$/i, '') ?? 'Artwork';
  const title = label.slice(0, 22);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="${palette[0]}"/><stop offset="1" stop-color="${palette[1]}"/>
      </linearGradient>
      <pattern id="p" width="44" height="44" patternUnits="userSpaceOnUse">
        <path d="M44 0H0v44" fill="none" stroke="#fff" stroke-opacity=".08"/>
      </pattern>
    </defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <rect width="600" height="600" fill="url(#p)"/>
    <circle cx="470" cy="120" r="110" fill="#fff" fill-opacity=".12"/>
    <text x="300" y="330" text-anchor="middle" font-family="Arial, sans-serif" font-size="46" font-weight="700" fill="#fff" fill-opacity=".85">${title}</text>
  </svg>`;
}

export class MockApi {
  state: ApiState = createDefaultState();
  requests: ApiRequestLog[] = [];
  private failures: FailureRule[] = [];
  private syncQueues: Record<string, SyncStatusPayload[]> = {};
  private syncOnTrigger: Record<string, SyncStatusPayload[]> = {};
  private backupQueue: BackupStatusPayload[] = [];
  private restoreQueue: RestoreStatusPayload[] = [];
  private idCounter = 100;

  async install(page: Page) {
    await page.route('**/api/**', (route) => this.handle(route));
  }

  reset(partial: Partial<ApiState> = {}) {
    this.state = { ...createDefaultState(), ...partial };
    this.requests = [];
    this.failures = [];
    this.syncQueues = {};
    this.syncOnTrigger = {};
    this.backupQueue = [];
    this.restoreQueue = [];
  }

  queueSyncOnTrigger(profileId: string, statuses: SyncStatusPayload[]) {
    this.syncOnTrigger[profileId] = [...statuses];
  }

  queueBackupStatus(statuses: BackupStatusPayload[]) {
    this.backupQueue = [...statuses];
  }

  queueRestoreStatus(statuses: RestoreStatusPayload[]) {
    this.restoreQueue = [...statuses];
  }

  failNext(
    method: string,
    path: string | RegExp,
    status = 500,
    body: unknown = { error: 'Mock failure' },
    times = 1,
  ) {
    this.failures.push({ method, path, status, body, times });
  }

  requestsFor(method: string, pathPrefix: string) {
    return this.requests.filter(
      (request) => request.method === method && request.path.startsWith(pathPrefix),
    );
  }

  lastRequest(method: string, pathPrefix: string) {
    return this.requestsFor(method, pathPrefix).at(-1);
  }

  private async sendJson(route: Route, data: unknown, status = 200) {
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  }

  private profilePlatformDefaults(platform: Platform) {
    return platform === 'xbox'
      ? { expiresAt: '2099-01-01T00:00:00.000Z' }
      : platform === 'playstation'
        ? {
            configured: true,
            expiresAt: '2099-01-01T00:00:00.000Z',
            refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
            refreshTokenConfigured: true,
          }
        : {};
  }

  private handleGamesList(query: Record<string, string>, route: Route) {
    const platform = query.platform as Platform | undefined;
    let games = [...this.state.games];

    if (platform) games = games.filter((g) => g.platform === platform);
    if (query.profileId) games = games.filter((g) => g.profileId === query.profileId);
    if (query.onlyCompleted === 'true') games = games.filter((g) => g.completionPercent === 100);
    if (query.onlyMythic === 'true') games = games.filter((g) => g.isMythic);
    if (query.onlyPlatinum === 'true') games = games.filter((g) => (g.trophyPlatinum ?? 0) > 0);
    if (query.onlyBaseCompleted === 'true') {
      games = games.filter((g) => g.baseGameComplete || g.completionPercent === 100);
    }
    if (query.excludeHidden === 'true') games = games.filter((g) => !g.isHidden);

    if (query.device === 'PlayAnywhere') {
      games = games.filter((g) => {
        const devices = g.devices ?? [];
        return devices.includes('PC') && devices.some((d) => d.startsWith('Xbox'));
      });
    } else if (query.device === 'ConsoleOnly') {
      games = games.filter((g) => {
        const devices = g.devices ?? [];
        return !devices.includes('PC') && devices.some((d) => d.startsWith('Xbox'));
      });
    } else if (query.device) {
      games = games.filter((g) => (g.devices ?? []).includes(query.device));
    }

    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      games = games.filter(
        (g) =>
          g.title.toLowerCase().includes(needle) ||
          (g.customTitle ?? '').toLowerCase().includes(needle),
      );
    }

    const sortBy = query.sortBy || 'title';
    const direction = query.sortOrder === 'desc' ? -1 : 1;
    games.sort((a, b) => {
      const av = gameFieldForSort(a, sortBy);
      const bv = gameFieldForSort(b, sortBy);
      if (typeof av === 'string' || typeof bv === 'string') {
        return String(av).localeCompare(String(bv)) * direction;
      }
      return (av - bv) * direction;
    });

    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 500);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const page = games.slice(offset, offset + limit);

    const totalAchievementsUnlocked = games.reduce((sum, g) => sum + g.achievementsUnlocked, 0);
    const completedGames = games.filter((g) => g.completionPercent === 100).length;
    const averageCompletionPercent =
      games.length === 0
        ? 0
        : Math.round(
            (games.reduce((sum, g) => sum + g.completionPercent, 0) / games.length) * 100,
          ) / 100;
    const rareAchievementsTotal = games.reduce((sum, g) => sum + (g.rareAchievements ?? 0), 0);
    const totalCurrentGamerscore = games.reduce((sum, g) => sum + (g.currentGamerscore ?? 0), 0);
    const totalMaxGamerscore = games.reduce((sum, g) => sum + (g.maxGamerscore ?? 0), 0);
    const mythicAchievementsUnlocked = games.filter((g) => g.isMythic).length;
    const trophySummary = {
      totalBronze: games.reduce((sum, g) => sum + (g.trophyBronze ?? 0), 0),
      totalSilver: games.reduce((sum, g) => sum + (g.trophySilver ?? 0), 0),
      totalGold: games.reduce((sum, g) => sum + (g.trophyGold ?? 0), 0),
      totalPlatinum: games.reduce((sum, g) => sum + (g.trophyPlatinum ?? 0), 0),
    };

    return this.sendJson(route, {
      data: page,
      pagination: {
        total: games.length,
        limit,
        offset,
        hasMore: offset + page.length < games.length,
        totalAchievementsUnlocked,
        completedGamesTotal: completedGames,
        completedGroupsTotal: completedGames,
        averageCompletionPercent,
        rareAchievementsTotal,
        totalCurrentGamerscore,
        totalMaxGamerscore,
        mythicAchievementsUnlocked,
        trophySummary,
      },
    });
  }

  private handleGamesSummary(query: Record<string, string>, route: Route) {
    const platform = query.platform as Platform | undefined;
    let games = [...this.state.games];
    if (platform) games = games.filter((g) => g.platform === platform);
    if (query.profileId) games = games.filter((g) => g.profileId === query.profileId);
    if (query.device === 'PlayAnywhere') {
      games = games.filter((g) => {
        const devices = g.devices ?? [];
        return devices.includes('PC') && devices.some((d) => d.startsWith('Xbox'));
      });
    } else if (query.device === 'ConsoleOnly') {
      games = games.filter((g) => {
        const devices = g.devices ?? [];
        return !devices.includes('PC') && devices.some((d) => d.startsWith('Xbox'));
      });
    } else if (query.device) {
      games = games.filter((g) => (g.devices ?? []).includes(query.device));
    }

    const totalAchievementsUnlocked = games.reduce((sum, g) => sum + g.achievementsUnlocked, 0);
    const completedGames = games.filter((g) => g.completionPercent === 100).length;
    const eligible = games.filter((g) => g.achievementsUnlocked > 0 && g.achievementsTotal > 0);
    const averageCompletionPercent = eligible.length === 0
      ? undefined
      : Math.round(
          (eligible.reduce((sum, g) => sum + (g.achievementsUnlocked / g.achievementsTotal) * 100, 0)
            / eligible.length) * 100,
        ) / 100;
    const totalCurrentGamerscore = games.reduce((sum, g) => sum + (g.currentGamerscore ?? 0), 0);
    const totalMaxGamerscore = games.reduce((sum, g) => sum + (g.maxGamerscore ?? 0), 0);
    const mythicAchievementsUnlocked = games.filter((g) => g.isMythic).length;

    return this.sendJson(route, {
      platform,
      profileId: query.profileId,
      totalGames: games.length,
      totalAchievementsUnlocked,
      completedGamesTotal: completedGames,
      completedGroupsTotal: completedGames,
      completedTotal: completedGames,
      ...(averageCompletionPercent !== undefined && { averageCompletionPercent }),
      rareAchievementsTotal: games.reduce((sum, g) => sum + (g.rareAchievements ?? 0), 0),
      totalCurrentGamerscore,
      totalMaxGamerscore,
      mythicAchievementsUnlocked,
      trophySummary: {
        totalBronze: games.reduce((sum, g) => sum + (g.trophyBronze ?? 0), 0),
        totalSilver: games.reduce((sum, g) => sum + (g.trophySilver ?? 0), 0),
        totalGold: games.reduce((sum, g) => sum + (g.trophyGold ?? 0), 0),
        totalPlatinum: games.reduce((sum, g) => sum + (g.trophyPlatinum ?? 0), 0),
      },
    });
  }

  private async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (path.startsWith('/api/icons/')) {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: placeholderSvg(path),
      });
      return;
    }

    const query = Object.fromEntries(url.searchParams.entries());
    let body: unknown = undefined;
    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      try {
        body = request.postDataJSON();
      } catch {
        body = undefined;
      }
    }

    this.requests.push({ method, path, query, body });

    const failureIndex = this.failures.findIndex(
      (rule) =>
        rule.times > 0 &&
        rule.method === method &&
        matchesPath(path, rule.path),
    );
    if (failureIndex >= 0) {
      const failure = this.failures[failureIndex];
      failure.times -= 1;
      await this.sendJson(route, failure.body, failure.status);
      return;
    }

    // ---------- Profiles ----------
    if (path === '/api/profiles' && method === 'GET') {
      await this.sendJson(route, this.state.profiles);
      return;
    }

    if (path === '/api/profiles' && method === 'POST') {
      const input = (body ?? {}) as Partial<ProfileFixture> & { npssoToken?: string };
      const platform = input.platform as Platform;
      const profileId = input.profileId || `${platform}-account`;
      const existing = this.state.profiles.find(
        (profile) => profile.platform === platform && profile.profileId === profileId,
      );
      if (existing) {
        if (input.displayName) existing.displayName = input.displayName;
        await this.sendJson(route, existing, 201);
        return;
      }
      this.idCounter += 1;
      const created: ProfileFixture = {
        _id: `${platform}-${this.idCounter}`,
        platform,
        profileId,
        displayName: input.displayName || `${platform} User ${profileId}`,
        isDefault: this.state.profiles.every((p) => p.platform !== platform),
        createdAt: '2026-12-15T11:00:00.000Z',
        credentials: this.profilePlatformDefaults(platform),
      };
      this.state.profiles.push(created);
      this.state.syncStatus[created._id] = { current: null, lastCompleted: null };
      await this.sendJson(route, created, 201);
      return;
    }

    if (path.startsWith('/api/profiles/')) {
      const parts = path.split('/');
      const id = decodeURIComponent(parts[3] ?? '');
      const profile = this.state.profiles.find((item) => item._id === id);
      if (!profile) {
        await this.sendJson(route, { error: 'Profile not found' }, 404);
        return;
      }
      if (parts[4] === 'default' && method === 'PATCH') {
        for (const item of this.state.profiles) {
          if (item.platform === profile.platform) item.isDefault = item._id === profile._id;
        }
        await this.sendJson(route, profile);
        return;
      }
      if (method === 'GET') {
        await this.sendJson(route, profile);
        return;
      }
      if (method === 'PATCH') {
        const input = (body ?? {}) as { displayName?: string; credentials?: Record<string, unknown> };
        if (input.displayName) profile.displayName = input.displayName;
        if (input.credentials) {
          profile.credentials = { ...profile.credentials, ...input.credentials };
        }
        await this.sendJson(route, profile);
        return;
      }
      if (method === 'DELETE') {
        this.state.profiles = this.state.profiles.filter((item) => item._id !== id);
        await this.sendJson(route, { message: 'Profile deleted successfully' });
        return;
      }
    }

    // ---------- Games ----------
    if (path === '/api/games/summary' && method === 'GET') {
      await this.handleGamesSummary(query, route);
      return;
    }

    if (path === '/api/games' && method === 'GET') {
      await this.handleGamesList(query, route);
      return;
    }

    if (path.startsWith('/api/games/')) {
      const parts = path.split('/');
      const id = decodeURIComponent(parts[3] ?? '');
      const game = this.state.games.find(
        (item) =>
          item._id === id ||
          (item.gameId === id &&
            (!query.platform || item.platform === query.platform) &&
            (!query.profileId || item.profileId === query.profileId)),
      );

      if (!game) {
        await this.sendJson(route, { error: 'Game not found' }, 404);
        return;
      }

      if (parts[4] === 'images' && parts[5]) {
        const imageType = parts[5];
        const field = `${imageType}ImagePath` as 'iconImagePath' | 'heroImagePath' | 'capsuleImagePath';
        if (method === 'PATCH') {
          (game as unknown as Record<string, unknown>)[field] = `mock/uploads/${game._id}-${imageType}.svg`;
          await this.sendJson(route, { message: 'Image uploaded', imagePath: game[field] });
          return;
        }
        if (method === 'DELETE') {
          delete game[field];
          await this.sendJson(route, { message: 'Image deleted' });
          return;
        }
      }

      if (parts[4] === 'hidden' && method === 'PATCH') {
        game.isHidden = !game.isHidden;
        await this.sendJson(route, game);
        return;
      }

      if (method === 'PATCH') {
        const input = (body ?? {}) as { customTitle?: string | null };
        if (input.customTitle === null) delete game.customTitle;
        else if (input.customTitle !== undefined) game.customTitle = input.customTitle;
        await this.sendJson(route, game);
        return;
      }

      if (method === 'GET') {
        await this.sendJson(route, game);
        return;
      }
    }

    if (path === '/api/achievements' && method === 'GET') {
      const gameId = query.gameId;
      const achievements = this.state.achievements.filter(
        (achievement) => !gameId || achievement.gameId === gameId,
      );
      await this.sendJson(route, achievements);
      return;
    }

    // ---------- Sync ----------
    if (path === '/api/sync/status' && method === 'GET') {
      const profileId = query.profileId;
      if (!profileId) {
        await this.sendJson(route, { activeSyncs: [] });
        return;
      }
      const queue = this.syncQueues[profileId];
      if (queue && queue.length > 0) {
        this.state.syncStatus[profileId] = queue.shift() as SyncStatusPayload;
      }
      await this.sendJson(
        route,
        this.state.syncStatus[profileId] ?? { current: null, lastCompleted: null },
      );
      return;
    }

    if (path.startsWith('/api/sync/cancel/') && method === 'DELETE') {
      const operationId = decodeURIComponent(path.split('/')[4] ?? '');
      for (const [profileId, status] of Object.entries(this.state.syncStatus)) {
        if (status.current?.operationId === operationId) {
          this.state.syncStatus[profileId] = { ...status, current: null };
          this.syncQueues[profileId] = [];
        }
      }
      await this.sendJson(route, { message: 'Sync cancelled' });
      return;
    }

    if (path.startsWith('/api/sync/runs') && method === 'GET') {
      await this.sendJson(route, this.state.syncRuns);
      return;
    }

    if (path.startsWith('/api/sync/') && method === 'POST') {
      const platform = path.split('/')[3];
      const profileId = query.profileId;
      if (profileId && this.syncOnTrigger[profileId]) {
        this.syncQueues[profileId] = [...this.syncOnTrigger[profileId]];
        delete this.syncOnTrigger[profileId];
      }
      await this.sendJson(route, { message: 'Sync started', platform, profileId });
      return;
    }

    // ---------- Settings ----------
    if (path === '/api/settings' && method === 'GET') {
      const settings = this.state.settings.map((setting) =>
        isSecretSetting(setting.key)
          ? { key: setting.key, category: setting.category, isSecret: true }
          : {
              key: setting.key,
              category: setting.category,
              isSecret: false,
              value: setting.value ?? '',
            },
      );
      await this.sendJson(route, { settings });
      return;
    }

    if (path.startsWith('/api/settings/')) {
      const key = decodeURIComponent(path.split('/')[3] ?? '');
      const existing = this.state.settings.find((setting) => setting.key === key);

      if (method === 'GET') {
        if (!existing) {
          await this.sendJson(route, { error: 'Setting not found' }, 404);
          return;
        }
        await this.sendJson(
          route,
          isSecretSetting(key)
            ? { key, category: existing.category, isSecret: true }
            : { key, category: existing.category, isSecret: false, value: existing.value ?? '' },
        );
        return;
      }

      if (method === 'PUT') {
        const input = (body ?? {}) as { value?: string; category?: string };
        const category = input.category || existing?.category || 'general';
        const secret = isSecretSetting(key);
        const next = secret
          ? { key, category, isSecret: true }
          : { key, category, isSecret: false, value: input.value ?? '' };
        if (existing) Object.assign(existing, next);
        else this.state.settings.push(next);
        await this.sendJson(route, {
          success: true,
          message: `Setting '${key}' updated successfully`,
        });
        return;
      }

      if (method === 'DELETE') {
        this.state.settings = this.state.settings.filter((setting) => setting.key !== key);
        await this.sendJson(route, { message: 'Setting deleted' });
        return;
      }
    }

    // ---------- Backup / restore ----------
    if (path === '/api/backup/status' && method === 'GET') {
      if (this.backupQueue.length > 0) {
        this.state.backup = this.backupQueue.shift() as BackupStatusPayload;
      }
      if (this.restoreQueue.length > 0) {
        this.state.restore = this.restoreQueue.shift() as RestoreStatusPayload;
      }
      await this.sendJson(route, {
        backup: this.state.backup,
        restore: this.state.restore,
      });
      return;
    }

    if (path === '/api/backup/start' && method === 'POST') {
      await this.sendJson(route, { jobId: 'backup-1', message: 'Backup started' });
      return;
    }

    if (path.startsWith('/api/backup/cancel/') && method === 'DELETE') {
      this.state.backup = { ...this.state.backup, current: null };
      this.backupQueue = [];
      await this.sendJson(route, { message: 'Backup cancelled' });
      return;
    }

    if (path === '/api/backup/restore/start' && method === 'POST') {
      await this.sendJson(route, { jobId: 'restore-1', message: 'Restore started' });
      return;
    }

    if (path.startsWith('/api/backup/restore/cancel/') && method === 'DELETE') {
      this.state.restore = { ...this.state.restore, current: null };
      this.restoreQueue = [];
      await this.sendJson(route, { message: 'Restore cancelled' });
      return;
    }

    if (path.startsWith('/api/backup/download/') && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/zip',
        headers: { 'content-disposition': 'attachment; filename="cpak-backup.zip"' },
        body: Buffer.from('mock-backup-archive'),
      });
      return;
    }

    if (path.startsWith('/api/backup/progress/') && method === 'GET') {
      await this.sendJson(route, {
        status: this.state.backup.current?.status ?? 'complete',
        progress: this.state.backup.current?.progress ?? 100,
        message: this.state.backup.current?.message ?? 'Ready',
      });
      return;
    }

    if (path.startsWith('/api/backup/restore/progress/') && method === 'GET') {
      await this.sendJson(route, {
        status: this.state.restore.current?.status ?? 'complete',
        progress: this.state.restore.current?.progress ?? 100,
        message: this.state.restore.current?.message ?? 'Ready',
      });
      return;
    }

    // ---------- PlayStation trophy backup import ----------
    if (path === '/api/playstation/trophy-backup/import' && method === 'POST') {
      await this.sendJson(route, this.state.trophyImportResult);
      return;
    }

    // ---------- Auth ----------
    if (path === '/api/auth/playstation/validate' && method === 'POST') {
      const input = (body ?? {}) as { npssoToken?: string };
      if (input.npssoToken && input.npssoToken !== 'invalid-token') {
        await this.sendJson(route, {
          valid: true,
          accountId: 'ps-account-1',
          onlineId: 'NovaPS',
        });
      } else {
        await this.sendJson(route, {
          valid: false,
          error: 'Invalid NPSSO token. Make sure you copied it correctly.',
        });
      }
      return;
    }

    if (path === '/api/auth/xbox/url' && method === 'GET') {
      const keys = new Set(this.state.settings.map((setting) => setting.key));
      if (
        keys.has('xbox_client_id') &&
        keys.has('xbox_client_secret') &&
        keys.has('xbox_redirect_uri')
      ) {
        await this.sendJson(route, { url: this.state.authXboxUrl });
      } else {
        await this.sendJson(
          route,
          { error: 'Xbox OAuth not configured. Please set xbox_client_id and xbox_client_secret in Settings.' },
          400,
        );
      }
      return;
    }

    await this.sendJson(route, { error: `Unhandled mock API route: ${method} ${path}` }, 404);
  }
}

export function addGeneratedGames(
  state: ApiState,
  platform: Platform,
  profileId: string,
  count: number,
  prefix: string,
) {
  const start = state.games.length;
  for (let i = 0; i < count; i += 1) {
    const index = start + i;
    const completionPercent = (index * 17) % 101;
    state.games.push(
      makeGame({
        _id: `${prefix}-${i}`,
        gameId: `${platform}-extra-${i}`,
        title: `${prefix} Game ${String(i + 1).padStart(2, '0')}`,
        platform,
        profileId,
        achievementsTotal: 20,
        completionPercent,
      }),
    );
  }
}
