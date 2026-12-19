import { createSqliteModel } from './modelFactory.js';

export function createSqliteBackupJobModel(): unknown {
  return createSqliteModel({
    table: 'backup_jobs',
    dateFields: ['completedAt', 'expiresAt'],
    timestamps: true,
  });
}
