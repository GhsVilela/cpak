import { createSqliteModel } from './modelFactory.js';

export function createSqliteRestoreJobModel(): unknown {
  return createSqliteModel({
    table: 'restore_jobs',
    dateFields: ['completedAt'],
    timestamps: true,
  });
}
