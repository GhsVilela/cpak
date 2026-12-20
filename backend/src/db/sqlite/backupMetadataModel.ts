import { createSqliteModel } from './modelFactory.js';

export function createSqliteBackupMetadataModel(): unknown {
  return createSqliteModel({
    table: 'backup_metadata',
    dateFields: ['createdAt', 'completedAt', 'downloadedAt'],
    timestamps: true,
  });
}
