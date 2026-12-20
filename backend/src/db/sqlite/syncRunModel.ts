import { createSqliteModel } from './modelFactory.js';

export function createSqliteSyncRunModel(): unknown {
  return createSqliteModel({
    table: 'sync_runs',
    indexes: [['profileId']],
    dateFields: ['startedAt', 'completedAt'],
    timestamps: false,
  });
}
