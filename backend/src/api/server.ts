import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { config, getApiHost, getApiPort, getAllowedOrigins } from '../utils/config.js';
import { registerRoutes } from './routes/index.js';
import { configService } from '../services/configService.js';

export interface BuildServerOptions {
  /** Skip DB connection (test setup manages its own connection) */
  skipDB?: boolean;
  /** Skip running migrations (skipped when skipDB is true) */
  skipMigrations?: boolean;
  /** Skip starting the scheduler */
  skipScheduler?: boolean;
  /** Skip configService.initializeDefaults() */
  skipInit?: boolean;
  /** Override logger config — pass false for silent logger in tests */
  logger?: boolean | object;
  /** Run DB migrations after listening so startup is not blocked. */
  deferMigrations?: boolean;
  /** Start the scheduler after listening so startup is not blocked. */
  deferScheduler?: boolean;
}

type SchedulerService = typeof import('../services/scheduler.js').schedulerService;
let schedulerService: SchedulerService | null = null;
let schedulerLoaded = false;

async function getSchedulerService(): Promise<SchedulerService> {
  if (!schedulerService) {
    const mod = await import('../services/scheduler.js');
    schedulerService = mod.schedulerService;
  }
  schedulerLoaded = true;
  return schedulerService;
}

async function runMongoMigrations(app: FastifyInstance): Promise<void> {
  const [{ migrateAchievementIndexes }, { migrateGameIndexes }] = await Promise.all([
    import('../migrations/add-achievement-indexes.js'),
    import('../migrations/add-game-indexes.js'),
  ]);
  await migrateAchievementIndexes();
  await migrateGameIndexes();
  app.log.info('✓ Database migrations completed successfully');
}

export async function buildServer(options: BuildServerOptions = {}): Promise<FastifyInstance> {
  const {
    skipDB = false,
    skipMigrations = false,
    skipScheduler = false,
    skipInit = false,
    deferMigrations = false,
    deferScheduler = false,
    logger = {
      level: process.env.LOG_LEVEL || 'info',
      transport: process.env.NODE_ENV !== 'production' ? {
        target: 'pino-pretty',
        options: { colorize: Boolean(process.stdout.isTTY) },
      } : undefined,
    },
  } = options;

  const fastify = Fastify({ logger });

  // Register CORS
  await fastify.register(cors, {
    origin: getAllowedOrigins(),
    credentials: true,
  });

  // Register multipart for file uploads
  await fastify.register(multipart, {
    limits: {
      fileSize: 1024 * 1024 * 500, // 500 MB max file size
    },
  });

  // Apply a baseline rate limit to all routes; sensitive/expensive routes
  // below override this with stricter per-route limits.
  await fastify.register(rateLimit, {
    global: true,
    max: 2000,
    timeWindow: '1 minute',
  });

  const useSqlite = config.CPAK_STORAGE === 'sqlite';

  if (!skipDB) {
    if (!useSqlite) {
      // Connect to MongoDB for Docker/self-hosted deployments.
      const { connectDB } = await import('../utils/db.js');
      await connectDB();

      if (!skipMigrations && !deferMigrations) {
        fastify.log.info('Running database migrations...');
        try {
          await runMongoMigrations(fastify);
        } catch (error) {
          fastify.log.error({ error }, '✗ Database migration failed');
          throw error;
        }
      }
    }

    if (!skipInit) {
      // Initialize default settings (if not already in database)
      await configService.initializeDefaults();
      fastify.log.info('Configuration service initialized with defaults');
    }
  }

  // Register routes
  await fastify.register(registerRoutes, { prefix: config.API_BASE_PATH });

  if (!skipScheduler && !deferScheduler) {
    // Start scheduler for automatic syncs
    const scheduler = await getSchedulerService();
    await scheduler.start();
    fastify.log.info('Scheduler started for automatic profile syncs');
  }

  return fastify;
}

/**
 * Finish the work that was deferred so the HTTP listener can become healthy
 * and the desktop window can load sooner.
 */
export async function runDeferredStartupTasks(app: FastifyInstance): Promise<void> {
  if (config.CPAK_STORAGE !== 'sqlite') {
    try {
      await runMongoMigrations(app);
    } catch (error) {
      app.log.error({ error }, '✗ Deferred database migration failed');
    }
  }

  try {
    const { syncService } = await import('../services/syncService.js');
    await syncService.recoverInterruptedSyncOperations();
  } catch (error) {
    app.log.warn({ error }, 'Failed to recover interrupted sync operations');
  }

  try {
    const scheduler = await getSchedulerService();
    await scheduler.start();
    app.log.info('Scheduler started for automatic profile syncs');
  } catch (error) {
    app.log.error({ error }, 'Failed to start scheduler');
  }
}

// Entry point — only execute when this module is run directly
const isDirectRun = process.env.CPAK_BACKEND_MAIN === '1'
  || (process.argv[1] != null && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));

if (isDirectRun) {
  const app = await buildServer({ deferMigrations: true, deferScheduler: true });
  const port = getApiPort();
  const host = getApiHost();

  try {
    await app.listen({ port, host });
    app.log.info(`Server listening on ${host}:${port}`);
    // Let the desktop window load and settle before lazily importing the
    // scheduler/sync stack, which can be large on a cold Windows launch.
    const deferredDelayMs = config.CPAK_STORAGE === 'sqlite' ? 10_000 : 0;
    const timer = setTimeout(() => {
      void runDeferredStartupTasks(app);
    }, deferredDelayMs);
    if (deferredDelayMs > 0) timer.unref();
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info(`${signal} received, closing server...`);
    if (schedulerLoaded) {
      try {
        (await getSchedulerService()).stop();
      } catch {
        // Best-effort teardown.
      }
    }
    await app.close();
    if (config.CPAK_STORAGE === 'sqlite') {
      const { closeSqliteDatabase } = await import('../db/sqlite/connection.js');
      await closeSqliteDatabase();
    } else {
      const { disconnectDB } = await import('../utils/db.js');
      await disconnectDB();
    }
    process.exit(0);
  };

  // Graceful shutdown
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
}
