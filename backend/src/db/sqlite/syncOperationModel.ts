import { createSqliteModel } from './modelFactory.js';

export function createSqliteSyncOperationModel(): unknown {
  return createSqliteModel({
    table: 'sync_operations',
    indexes: [['profileId']],
    dateFields: ['startedAt', 'completedAt'],
    timestamps: true,
  });
}
