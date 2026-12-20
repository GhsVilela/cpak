import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { systemRoutes } from './system.js';
import { steamAuthRoutes, xboxAuthRoutes, playstationAuthRoutes } from './auth.js';

type RouteHandler = (request: FastifyRequest, reply: FastifyReply) => unknown;

/**
 * Resolve heavy route modules only when their endpoint is first requested.
 * This keeps desktop/SQLite startup to the light core (Fastify, auth helpers)
 * instead of eagerly loading models, adapters, archivers and Mongo modules.
 */
function lazyHandler(loader: () => Promise<Record<string, unknown>>, exportName: string): RouteHandler {
  return async (request, reply) => {
    const mod = await loader();
    const handler = mod[exportName];
    if (typeof handler !== 'function') {
      throw new Error(`Route handler '${exportName}' was not found`);
    }
    return (handler as RouteHandler)(request, reply);
  };
}

const profilesRoutes = () => import('./profiles.js');
const syncRoutes = () => import('./sync.js');
const syncRunsRoutes = () => import('./syncRuns.js');
const gamesRoutes = () => import('./games.js');
const achievementsRoutes = () => import('./achievements.js');
const iconsRoutes = () => import('./icons.js');
const settingsRoutes = () => import('./settings.js');
const exportImportRoutes = () => import('./exportImport.js');
const backupRoutes = () => import('./backup.js');
const trophyBackupRoutes = () => import('./trophyBackup.js');

export async function registerRoutes(fastify: FastifyInstance) {
  // Register system routes at root
  await fastify.register(systemRoutes);

  // Profiles API
  fastify.get('/profiles', lazyHandler(profilesRoutes, 'getProfiles'));
  fastify.get('/profiles/:id', lazyHandler(profilesRoutes, 'getProfileById'));
  fastify.post('/profiles', lazyHandler(profilesRoutes, 'createProfile'));
  fastify.patch('/profiles/:id', lazyHandler(profilesRoutes, 'updateProfile'));
  fastify.patch('/profiles/:id/default', lazyHandler(profilesRoutes, 'setDefaultProfile'));
  fastify.delete('/profiles/:id', lazyHandler(profilesRoutes, 'deleteProfile'));

  // Sync API
  fastify.get('/sync/status', lazyHandler(syncRoutes, 'getSyncStatus'));
  fastify.post('/sync/:platform', lazyHandler(syncRoutes, 'triggerSync'));
  fastify.delete('/sync/cancel/:operationId', lazyHandler(syncRoutes, 'cancelSync'));

  // Sync Runs API
  fastify.get('/sync/runs', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, lazyHandler(syncRunsRoutes, 'getSyncRuns'));
  fastify.get('/sync/runs/:id', {
    config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
  }, lazyHandler(syncRunsRoutes, 'getSyncRunById'));

  // Games API
  fastify.get('/games', lazyHandler(gamesRoutes, 'getGames'));
  fastify.get('/games/summary', lazyHandler(gamesRoutes, 'getGameSummary'));
  fastify.get('/games/:id', lazyHandler(gamesRoutes, 'getGameById'));
  fastify.patch('/games/:id', lazyHandler(gamesRoutes, 'updateGameTitle'));
  fastify.patch('/games/:id/images/:imageType', lazyHandler(gamesRoutes, 'uploadGameImage'));
  fastify.delete('/games/:id/images/:imageType', lazyHandler(gamesRoutes, 'deleteGameImage'));
  fastify.patch('/games/:id/hidden', lazyHandler(gamesRoutes, 'toggleGameHidden'));

  // Achievements API
  fastify.get('/achievements', lazyHandler(achievementsRoutes, 'getAchievements'));

  // Settings API (key-value configuration)
  fastify.get('/settings', lazyHandler(settingsRoutes, 'getAllSettings'));
  fastify.get('/settings/:key', lazyHandler(settingsRoutes, 'getSetting'));
  fastify.put('/settings/:key', lazyHandler(settingsRoutes, 'updateSetting'));
  fastify.delete('/settings/:key', lazyHandler(settingsRoutes, 'deleteSetting'));

  // Export/Import API
  fastify.get('/export', lazyHandler(exportImportRoutes, 'exportData'));
  fastify.post('/import', lazyHandler(exportImportRoutes, 'importData'));

  // Full Backup/Restore API with progress tracking
  fastify.get('/backup/status', lazyHandler(backupRoutes, 'getStatus'));
  fastify.post('/backup/start', lazyHandler(backupRoutes, 'startBackup'));
  fastify.get('/backup/progress/:jobId', lazyHandler(backupRoutes, 'getBackupProgress'));
  fastify.get('/backup/download/:jobId', lazyHandler(backupRoutes, 'downloadBackup'));
  fastify.delete('/backup/cancel/:jobId', lazyHandler(backupRoutes, 'cancelBackup'));
  fastify.post('/backup/restore/start', lazyHandler(backupRoutes, 'startRestore'));
  fastify.get('/backup/restore/progress/:jobId', lazyHandler(backupRoutes, 'getRestoreProgress'));
  fastify.get('/backup/restore/status', lazyHandler(backupRoutes, 'getRestoreJobs'));
  fastify.delete('/backup/restore/cancel/:jobId', lazyHandler(backupRoutes, 'cancelRestore'));

  // PlayStation trophy backup import
  fastify.post('/playstation/trophy-backup/import', lazyHandler(trophyBackupRoutes, 'importTrophyBackup'));

  // Icons API
  fastify.get('/icons/:platform/:gameId/:filename', lazyHandler(iconsRoutes, 'getIcon'));

  // Steam OpenID auth
  await fastify.register(steamAuthRoutes, { prefix: '/auth/steam' });

  // Xbox Auth API (OAuth flow)
  await fastify.register(xboxAuthRoutes, { prefix: '/auth/xbox' });

  // PlayStation Auth API
  await fastify.register(playstationAuthRoutes, { prefix: '/auth/playstation' });
}
