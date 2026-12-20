export const SCHEMA_VERSION = 4;

/**
 * Portable schema. Every table uses CREATE TABLE IF NOT EXISTS so opening an
 * older database upgrades it in place. Column-changing migrations should bump
 * SCHEMA_VERSION and run explicit ALTER TABLE statements.
 */
export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    category TEXT NOT NULL,
    is_secret INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_settings_category ON settings(category);

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    credentials TEXT NOT NULL DEFAULT '{}',
    is_default INTEGER NOT NULL DEFAULT 0,
    display_name_edited INTEGER NOT NULL DEFAULT 0,
    xbox_achievement_summary TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(platform, profile_id)
  );
  CREATE INDEX IF NOT EXISTS idx_profiles_platform ON profiles(platform);

  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_games_profile ON games(json_extract(data, '$.profileId'));
  CREATE INDEX IF NOT EXISTS idx_games_platform ON games(json_extract(data, '$.platform'));

  CREATE TABLE IF NOT EXISTS achievements (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_achievements_profile ON achievements(json_extract(data, '$.profileId'));
  CREATE INDEX IF NOT EXISTS idx_achievements_game ON achievements(json_extract(data, '$.gameId'));

  CREATE TABLE IF NOT EXISTS sync_operations (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sync_operations_profile ON sync_operations(json_extract(data, '$.profileId'));

  CREATE TABLE IF NOT EXISTS sync_runs (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sync_runs_profile ON sync_runs(json_extract(data, '$.profileId'));

  CREATE TABLE IF NOT EXISTS backup_jobs (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS restore_jobs (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS backup_metadata (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );

  PRAGMA user_version = ${SCHEMA_VERSION};
`;
