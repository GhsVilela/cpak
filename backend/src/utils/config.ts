import path from 'path';
import { z } from 'zod';

const configSchema = z.object({
  // Ports and binding. Docker keeps the historic defaults; the desktop launcher
  // overrides these with loopback values and free ports.
  API_PORT: z.string().default('8080'),
  API_HOST: z.string().default('0.0.0.0'),
  API_BASE_PATH: z.string().default('/api'),

  // When DATA_DIR is provided, images and backups are placed under it unless
  // explicitly overridden. This is what makes portable desktop builds work.
  DATA_DIR: z.string().optional(),

  // Database configuration
  MONGO_URI: z.string().optional(),
  MONGO_USERNAME: z.string().optional(),
  MONGO_PASSWORD: z.string().optional(),
  // Portable/local storage. MongoDB remains the default while the SQLite
  // repositories are migrated one domain at a time.
  SQLITE_PATH: z.string().optional(),
  // Global storage switch for portable/local deployments. Domain-specific
  // switches let the SQLite migration land incrementally without changing
  // Docker's MongoDB default.
  CPAK_STORAGE: z.enum(['mongodb', 'sqlite']).default('mongodb'),
  CPAK_SETTINGS_STORAGE: z.enum(['mongodb', 'sqlite']).default('mongodb'),
  CPAK_PROFILE_STORAGE: z.enum(['mongodb', 'sqlite']).default('mongodb'),

  // CORS - auto-detect from request headers in container deployment
  ALLOWED_ORIGINS: z.string().default('*'),

  // Explicit overrides (container defaults when DATA_DIR is not set)
  IMAGES_DIR: z.string().optional(),
  BACKUP_DIR: z.string().optional(),
});

type RawConfig = z.infer<typeof configSchema>;

export type Config = Omit<RawConfig, 'MONGO_URI' | 'IMAGES_DIR' | 'BACKUP_DIR' | 'SQLITE_PATH'> & {
  MONGO_URI: string;
  IMAGES_DIR: string;
  BACKUP_DIR: string;
  SQLITE_PATH: string;
};

const parsed = configSchema.parse(process.env);
const dataDir = parsed.DATA_DIR || '/app/data';

export const config: Config = {
  ...parsed,
  MONGO_URI: parsed.MONGO_URI || 'mongodb://localhost:27017/cpak',
  IMAGES_DIR: parsed.IMAGES_DIR || path.join(dataDir, 'images'),
  BACKUP_DIR: parsed.BACKUP_DIR || path.join(dataDir, 'backups'),
  SQLITE_PATH: parsed.SQLITE_PATH || path.join(dataDir, 'cpak.sqlite'),
};

export function getApiPort(): number {
  return parseInt(config.API_PORT, 10);
}

export function getApiHost(): string {
  return config.API_HOST;
}

export function getAllowedOrigins(): string[] {
  // In container deployment, accept all origins and validate via reverse proxy
  if (config.ALLOWED_ORIGINS === '*') {
    return ['*'];
  }
  return config.ALLOWED_ORIGINS.split(',').map(o => o.trim()).filter(Boolean);
}
