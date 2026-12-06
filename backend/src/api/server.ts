import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import path from 'path';
import { fileURLToPath } from 'url';
import { config, getApiHost, getApiPort, getAllowedOrigins } from '../utils/config.js';
import { connectDB, disconnectDB } from '../utils/db.js';
import { closeSqliteDatabase } from '../db/sqlite/connection.js';
import { registerRoutes } from './routes/index.js';
import { schedulerService } from '../services/scheduler.js';
import { configService } from '../services/configService.js';
import { migrateAchievementIndexes } from '../migrations/add-achievement-indexes.js';
import { migrateGameIndexes } from '../migrations/add-game-indexes.js';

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

  const useSqlite = config.CPAK_STORAGE === 'sqlite';

  if (!skipDB) {
    if (!useSqlite) {
      // Connect to MongoDB for Docker/self-hosted deployments.
      await connectDB();

      if (!skipMigrations && !deferMigrations) {
        // Run database migrations
        fastify.log.info('Running database migrations...');
        try {
          await migrateAchievementIndexes();
          await migrateGameIndexes();
          fastify.log.info('✓ Database migrations completed successfully');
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
    await schedulerService.start();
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
      await migrateAchievementIndexes();
      await migrateGameIndexes();
      app.log.info('✓ Deferred database migrations completed successfully');
    } catch (error) {
      app.log.error({ error }, '✗ Deferred database migration failed');
    }
  }

  try {
    await schedulerService.start();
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
    void runDeferredStartupTasks(app);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info(`${signal} received, closing server...`);
    schedulerService.stop();
    await app.close();
    if (config.CPAK_STORAGE === 'sqlite') {
      await closeSqliteDatabase();
    } else {
      await disconnectDB();
    }
    process.exit(0);
  };

  // Graceful shutdown
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
}
