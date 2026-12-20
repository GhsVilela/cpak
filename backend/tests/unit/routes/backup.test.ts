import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  backupJobFindByIdMock, backupJobCreateMock, backupJobFindOneMock,
  restoreJobFindByIdMock, restoreJobFindOneMock, restoreJobFindMock, restoreJobCreateMock,
  backupMetadataFindOneMock, backupMetadataFindOneAndUpdateMock, backupMetadataCreateMock,
  existsSyncMock, statSyncMock, mkdirSyncMock, createWriteStreamMock, pipelineMock,
  profileFindOneAndUpdateMock, gameFindOneAndUpdateMock, achievementFindOneAndUpdateMock,
  settingDeleteManyMock, settingInsertManyMock,
} = vi.hoisted(() => ({
  backupJobFindByIdMock: vi.fn(),
  backupJobCreateMock: vi.fn(),
  backupJobFindOneMock: vi.fn(),
  restoreJobFindByIdMock: vi.fn(),
  restoreJobFindOneMock: vi.fn(),
  restoreJobFindMock: vi.fn(),
  restoreJobCreateMock: vi.fn(),
  backupMetadataFindOneMock: vi.fn(),
  backupMetadataFindOneAndUpdateMock: vi.fn(),
  backupMetadataCreateMock: vi.fn(),
  existsSyncMock: vi.fn(),
  statSyncMock: vi.fn(),
  mkdirSyncMock: vi.fn(),
  createWriteStreamMock: vi.fn(() => ({ on: vi.fn(), end: vi.fn() })),
  pipelineMock: vi.fn().mockResolvedValue(undefined),
  profileFindOneAndUpdateMock: vi.fn(),
  gameFindOneAndUpdateMock: vi.fn(),
  achievementFindOneAndUpdateMock: vi.fn(),
  settingDeleteManyMock: vi.fn(),
  settingInsertManyMock: vi.fn(),
}));

vi.mock('../../../src/models/backupJob.js', () => ({
  BackupJob: {
    findById: backupJobFindByIdMock,
    create: backupJobCreateMock,
    findOne: backupJobFindOneMock,
  },
}));

vi.mock('../../../src/models/restoreJob.js', () => ({
  RestoreJob: {
    findById: restoreJobFindByIdMock,
    findOne: restoreJobFindOneMock,
    find: restoreJobFindMock,
    create: restoreJobCreateMock,
  },
}));

vi.mock('../../../src/models/backupMetadata.js', () => ({
  BackupMetadata: {
    findOne: backupMetadataFindOneMock,
    findOneAndUpdate: backupMetadataFindOneAndUpdateMock,
    create: backupMetadataCreateMock,
  },
}));

vi.mock('../../../src/models/profile.js', () => ({
  Profile: {
    find: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    findOneAndUpdate: profileFindOneAndUpdateMock,
  },
}));
vi.mock('../../../src/models/game.js', () => ({
  Game: {
    find: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    findOneAndUpdate: gameFindOneAndUpdateMock,
  },
}));
vi.mock('../../../src/models/achievement.js', () => ({
  Achievement: {
    find: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    findOneAndUpdate: achievementFindOneAndUpdateMock,
  },
}));
vi.mock('../../../src/models/setting.js', () => ({
  Setting: {
    find: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    deleteMany: settingDeleteManyMock,
    insertMany: settingInsertManyMock,
  },
}));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,
    default: { ...actual, existsSync: existsSyncMock, statSync: statSyncMock, mkdirSync: mkdirSyncMock },
    existsSync: existsSyncMock,
    statSync: statSyncMock,
    mkdirSync: mkdirSyncMock,
    createWriteStream: createWriteStreamMock,
    createReadStream: vi.fn(),
  };
});

vi.mock('stream/promises', () => ({
  pipeline: pipelineMock,
}));

vi.mock('../../../src/utils/logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  getStatus, startBackup, getBackupProgress, downloadBackup,
  cancelBackup, cancelRestore, getRestoreProgress, getRestoreJobs,
  startRestore, downloadFullBackup, uploadFullBackup,
} from '../../../src/api/routes/backup.js';

function createMockReply() {
  const reply: any = {
    statusCode: 200,
    body: undefined,
    raw: { writeHead: vi.fn() },
    status(code: number) { reply.statusCode = code; return reply; },
    send(data: any) { reply.body = data; return reply; },
  };
  return reply;
}

describe('Backup Route Handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // --- getStatus ---
  describe('getStatus', () => {
    it('returns empty status when no active jobs or history', async () => {
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current).toBeNull();
      expect(reply.body.restore.current).toBeNull();
    });

    it('returns active backup job with preparing status', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'preparing',
        totalRecords: 100,
        recordsProcessed: 50,
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.jobId).toBe('job1');
      expect(reply.body.backup.current.status).toBe('preparing');
      expect(reply.body.backup.current.progress).toBe(50);
    });

    it('returns active backup job with compressing status', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'compressing',
        fileSize: 0,
        metadata: null,
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.progress).toBe(50);
    });

    it('returns active restore job with restoring status', async () => {
      const activeRestore = {
        _id: { toString: () => 'rjob1' },
        status: 'restoring',
        totalRecords: 200,
        recordsRestored: 100,
        totalImages: 50,
        imagesRestored: 25,
        currentCollection: 'games',
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeRestore) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.current.jobId).toBe('rjob1');
      expect(reply.body.restore.current.status).toBe('restoring');
      expect(reply.body.restore.current.progress).toBe(50);
    });

    it('returns active restore job with images collection', async () => {
      const activeRestore = {
        _id: { toString: () => 'rjob1' },
        status: 'restoring',
        totalRecords: 0,
        recordsRestored: 0,
        totalImages: 100,
        imagesRestored: 50,
        currentCollection: 'images',
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeRestore) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.current.message).toContain('images');
    });

    it('returns active restore job with extracting status', async () => {
      const activeRestore = {
        _id: { toString: () => 'rjob1' },
        status: 'extracting',
        totalRecords: 0,
        recordsRestored: 0,
        totalImages: 0,
        imagesRestored: 0,
        currentCollection: '',
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeRestore) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.current.message).toContain('Extracting');
    });

    it('returns active restore job with validating status', async () => {
      const activeRestore = {
        _id: { toString: () => 'rjob1' },
        status: 'validating',
        totalRecords: 0,
        recordsRestored: 0,
        totalImages: 0,
        imagesRestored: 0,
        currentCollection: '',
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeRestore) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.current.message).toContain('Validating');
    });

    it('shows backup ready when file exists', async () => {
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      const lastBackup = { completedAt: new Date(), downloadedAt: null, jobId: 'j1', filePath: '/tmp/backup.zip' };
      const lastRestore = null;
      const lastFailedRestore = null;
      // First call returns lastBackup, second returns lastRestore, third returns lastFailedRestore
      let metaCallIndex = 0;
      backupMetadataFindOneMock.mockImplementation(() => ({
        sort: vi.fn().mockImplementation(() => {
          metaCallIndex++;
          if (metaCallIndex === 1) return Promise.resolve(lastBackup);
          return Promise.resolve(null);
        }),
      }));
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(true);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.ready).toBe(true);
    });

    it('returns 500 on error', async () => {
      backupJobFindOneMock.mockImplementation(() => { throw new Error('db'); });
      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- startBackup ---
  describe('startBackup', () => {
    it('creates backup job and returns jobId', async () => {
      backupJobCreateMock.mockResolvedValue({ _id: { toString: () => 'newjob' } });
      backupMetadataCreateMock.mockResolvedValue({});

      const reply = createMockReply();
      await startBackup({} as any, reply);
      expect(reply.body.jobId).toBe('newjob');
    });

    it('returns 500 on database error', async () => {
      backupJobCreateMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await startBackup({} as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- getBackupProgress ---
  describe('getBackupProgress', () => {
    it('returns backup job progress', async () => {
      backupJobFindByIdMock.mockResolvedValue({
        status: 'preparing',
        totalCollections: 4,
        collectionsProcessed: 2,
        totalRecords: 100,
        recordsProcessed: 50,
        fileSize: 0,
        filePath: null,
        error: null,
        createdAt: new Date(),
        completedAt: null,
      });

      const reply = createMockReply();
      await getBackupProgress({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.body.status).toBe('preparing');
      expect(reply.body.totalRecords).toBe(100);
      expect(reply.body.recordsProcessed).toBe(50);
    });

    it('returns 404 when job not found', async () => {
      backupJobFindByIdMock.mockResolvedValue(null);
      const reply = createMockReply();
      await getBackupProgress({ params: { jobId: 'bad' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      backupJobFindByIdMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await getBackupProgress({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- downloadBackup ---
  describe('downloadBackup', () => {
    it('returns 404 when job not found', async () => {
      backupJobFindByIdMock.mockResolvedValue(null);
      const reply = createMockReply();
      await downloadBackup({ params: { jobId: 'bad' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 400 when backup not ready', async () => {
      backupJobFindByIdMock.mockResolvedValue({ status: 'preparing', filePath: null });
      const reply = createMockReply();
      await downloadBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(400);
    });

    it('returns 404 when file not found on disk', async () => {
      backupJobFindByIdMock.mockResolvedValue({ status: 'ready', filePath: '/tmp/backup.zip' });
      existsSyncMock.mockReturnValue(false);
      const reply = createMockReply();
      await downloadBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      backupJobFindByIdMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await downloadBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- getRestoreProgress ---
  describe('getRestoreProgress', () => {
    it('returns restore job progress', async () => {
      restoreJobFindByIdMock.mockResolvedValue({
        status: 'restoring',
        uploadedFileSize: 1024,
        totalCollections: 4,
        collectionsRestored: 2,
        totalRecords: 50,
        recordsRestored: 25,
        imagesRestored: 10,
        mode: 'full',
        warnings: [],
        error: null,
        createdAt: new Date(),
        completedAt: null,
      });

      const reply = createMockReply();
      await getRestoreProgress({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.body.status).toBe('restoring');
      expect(reply.body.recordsRestored).toBe(25);
    });

    it('returns 404 when job not found', async () => {
      restoreJobFindByIdMock.mockResolvedValue(null);
      const reply = createMockReply();
      await getRestoreProgress({ params: { jobId: 'bad' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      restoreJobFindByIdMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await getRestoreProgress({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- getRestoreJobs ---
  describe('getRestoreJobs', () => {
    it('returns recent restore jobs', async () => {
      const sortMock = vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          select: vi.fn().mockResolvedValue([
            { _id: 'rj1', status: 'completed' },
            { _id: 'rj2', status: 'failed' },
          ]),
        }),
      });
      restoreJobFindMock.mockReturnValue({ sort: sortMock });

      const reply = createMockReply();
      await getRestoreJobs({} as any, reply);
      expect(reply.body).toHaveLength(2);
    });

    it('returns 500 on error', async () => {
      restoreJobFindMock.mockImplementation(() => { throw new Error('db'); });
      const reply = createMockReply();
      await getRestoreJobs({} as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- cancelBackup ---
  describe('cancelBackup', () => {
    it('cancels an active backup job', async () => {
      const saveMock = vi.fn().mockResolvedValue(undefined);
      backupJobFindByIdMock.mockResolvedValue({ status: 'preparing', save: saveMock });
      backupMetadataFindOneAndUpdateMock.mockResolvedValue({});

      const reply = createMockReply();
      await cancelBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.body.message).toBe('Backup cancelled');
      expect(saveMock).toHaveBeenCalled();
    });

    it('returns 404 when job not found', async () => {
      backupJobFindByIdMock.mockResolvedValue(null);
      const reply = createMockReply();
      await cancelBackup({ params: { jobId: 'bad' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 400 when job already finished (ready)', async () => {
      backupJobFindByIdMock.mockResolvedValue({ status: 'ready' });
      const reply = createMockReply();
      await cancelBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(400);
    });

    it('returns 400 when job already failed', async () => {
      backupJobFindByIdMock.mockResolvedValue({ status: 'failed' });
      const reply = createMockReply();
      await cancelBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(400);
    });

    it('returns 500 on error', async () => {
      backupJobFindByIdMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await cancelBackup({ params: { jobId: 'j1' } } as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- cancelRestore ---
  describe('cancelRestore', () => {
    it('cancels an active restore job', async () => {
      const saveMock = vi.fn().mockResolvedValue(undefined);
      restoreJobFindByIdMock.mockResolvedValue({ status: 'restoring', save: saveMock });
      backupMetadataFindOneAndUpdateMock.mockResolvedValue({});

      const reply = createMockReply();
      await cancelRestore({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.body.message).toBe('Restore cancelled');
      expect(saveMock).toHaveBeenCalled();
    });

    it('returns 404 when job not found', async () => {
      restoreJobFindByIdMock.mockResolvedValue(null);
      const reply = createMockReply();
      await cancelRestore({ params: { jobId: 'bad' } } as any, reply);
      expect(reply.statusCode).toBe(404);
    });

    it('returns 400 when job already completed', async () => {
      restoreJobFindByIdMock.mockResolvedValue({ status: 'completed' });
      const reply = createMockReply();
      await cancelRestore({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.statusCode).toBe(400);
    });

    it('returns 400 when job already failed', async () => {
      restoreJobFindByIdMock.mockResolvedValue({ status: 'failed' });
      const reply = createMockReply();
      await cancelRestore({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.statusCode).toBe(400);
    });

    it('returns 500 on error', async () => {
      restoreJobFindByIdMock.mockRejectedValue(new Error('db'));
      const reply = createMockReply();
      await cancelRestore({ params: { jobId: 'rj1' } } as any, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- getStatus extra branches ---
  describe('getStatus (additional branch coverage)', () => {
    it('returns backup job with compressing status and file count progress', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'compressing',
        fileSize: 3,
        metadata: { totalFiles: 10 },
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.progress).toBeGreaterThan(0);
      expect(reply.body.backup.current.message).toContain('files');
    });

    it('returns backup job with fallback status and progress from record count', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'archiving',
        totalRecords: 100,
        recordsProcessed: 40,
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.progress).toBe(40);
    });

    it('returns backup job with fallback status and zero progress when no records', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'archiving',
        totalRecords: 0,
        recordsProcessed: 0,
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.progress).toBe(0);
    });

    it('returns active restore job with other/pending status using default message', async () => {
      const activeRestore = {
        _id: { toString: () => 'rjob1' },
        status: 'pending',
        totalRecords: 100,
        recordsRestored: 50,
        totalImages: 0,
        imagesRestored: 0,
        currentCollection: '',
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeRestore) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.current.message).toContain('Processing');
    });

    it('returns last completed restore in response', async () => {
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      let metaCallIndex = 0;
      backupMetadataFindOneMock.mockImplementation(() => ({
        sort: vi.fn().mockImplementation(() => {
          metaCallIndex++;
          if (metaCallIndex === 1) return Promise.resolve(null);
          return Promise.resolve({ completedAt: new Date('2025-06-01'), metadata: { profiles: 2 } });
        }),
      }));
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.lastCompleted).not.toBeNull();
      expect(reply.body.restore.lastCompleted.metadata).toBeDefined();
    });

    it('returns last failed restore in response', async () => {
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      let restoreCallIndex = 0;
      restoreJobFindOneMock.mockImplementation(() => ({
        sort: vi.fn().mockImplementation(() => {
          restoreCallIndex++;
          if (restoreCallIndex === 1) return Promise.resolve(null); // no active restore
          return Promise.resolve({
            _id: { toString: () => 'rj-failed' },
            createdAt: new Date('2025-01-01'),
            error: 'Something went wrong',
          });
        }),
      }));
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.restore.lastFailed).not.toBeNull();
      expect(reply.body.restore.lastFailed.jobId).toBe('rj-failed');
    });

    it('returns preparing backup job with zero totalRecords (0% progress)', async () => {
      const activeJob = {
        _id: { toString: () => 'job1' },
        status: 'preparing',
        totalRecords: 0,
        recordsProcessed: 0,
      };
      backupJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(activeJob) });
      restoreJobFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      backupMetadataFindOneMock.mockReturnValue({ sort: vi.fn().mockResolvedValue(null) });
      existsSyncMock.mockReturnValue(false);

      const reply = createMockReply();
      await getStatus({} as any, reply);
      expect(reply.body.backup.current.progress).toBe(0);
    });
  });

  // --- startRestore ---
  describe('startRestore', () => {
    function createMockRestoreJob() {
      return {
        _id: { toString: () => 'rj-new' },
        status: 'uploading',
        save: vi.fn().mockResolvedValue(undefined),
        uploadedFileSize: 0,
      };
    }

    it('returns 400 when no file uploaded', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});

      const req = { file: vi.fn().mockResolvedValue(null) } as any;
      const reply = createMockReply();
      await startRestore(req, reply);
      expect(reply.statusCode).toBe(400);
      expect(reply.body.error).toBe('No file uploaded');
      expect(restoreJob.status).toBe('failed');
      expect(restoreJob.save).toHaveBeenCalled();
    });

    it('returns 400 for invalid file type', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});
      backupMetadataFindOneAndUpdateMock.mockResolvedValue({});

      const req = {
        file: vi.fn().mockResolvedValue({
          filename: 'test.exe',
          mimetype: 'application/x-msdownload',
          file: null,
        }),
      } as any;
      const reply = createMockReply();
      await startRestore(req, reply);
      expect(reply.statusCode).toBe(400);
      expect(reply.body.error).toContain('Invalid file type');
      expect(restoreJob.status).toBe('failed');
    });

    it('accepts valid zip mime type', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});
      existsSyncMock.mockReturnValue(true);
      statSyncMock.mockReturnValue({ size: 1024 });
      pipelineMock.mockResolvedValue(undefined);

      const req = {
        file: vi.fn().mockResolvedValue({
          filename: 'backup.zip',
          mimetype: 'application/zip',
          file: 'fake-stream',
        }),
      } as any;
      const reply = createMockReply();
      await startRestore(req, reply);
      expect(reply.body.jobId).toBe('rj-new');
      expect(req.file).toHaveBeenCalledWith({
        limits: { fileSize: expect.any(Number) },
      });
      expect(req.file.mock.calls[0][0].limits.fileSize).toBeGreaterThanOrEqual(4 * 1024 * 1024 * 1024);
    });

    it('accepts file with .zip extension regardless of mime type', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});
      existsSyncMock.mockReturnValue(true);
      statSyncMock.mockReturnValue({ size: 512 });
      pipelineMock.mockResolvedValue(undefined);

      const req = {
        file: vi.fn().mockResolvedValue({
          filename: 'backup.zip',
          mimetype: 'application/weird',
          file: 'fake-stream',
        }),
      } as any;
      const reply = createMockReply();
      await startRestore(req, reply);
      expect(reply.body.jobId).toBe('rj-new');
    });

    it('returns 413 and fails the job when a backup upload exceeds the route limit', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});
      backupMetadataFindOneAndUpdateMock.mockResolvedValue({});
      existsSyncMock.mockReturnValue(true);
      pipelineMock.mockRejectedValueOnce(Object.assign(new Error('request file too large'), {
        code: 'FST_REQ_FILE_TOO_LARGE',
      }));

      const req = {
        file: vi.fn().mockResolvedValue({
          filename: 'backup.zip',
          mimetype: 'application/zip',
          file: 'fake-stream',
        }),
      } as any;
      const reply = createMockReply();
      await startRestore(req, reply);

      expect(reply.statusCode).toBe(413);
      expect(reply.body.error).toContain('too large');
      expect(restoreJob.status).toBe('failed');
      expect(backupMetadataFindOneAndUpdateMock).toHaveBeenCalledWith(
        { jobId: 'rj-new' },
        expect.objectContaining({ status: 'failed' }),
      );
    });

    it('returns 413 and fails the job when the multipart stream was truncated', async () => {
      const restoreJob = createMockRestoreJob();
      restoreJobCreateMock.mockResolvedValue(restoreJob);
      backupMetadataCreateMock.mockResolvedValue({});
      backupMetadataFindOneAndUpdateMock.mockResolvedValue({});
      existsSyncMock.mockReturnValue(true);
      pipelineMock.mockResolvedValueOnce(undefined);

      const req = {
        file: vi.fn().mockResolvedValue({
          filename: 'backup.zip',
          mimetype: 'application/zip',
          file: { truncated: true },
        }),
      } as any;
      const reply = createMockReply();
      await startRestore(req, reply);

      expect(reply.statusCode).toBe(413);
      expect(reply.body.error).toContain('too large');
      expect(restoreJob.status).toBe('failed');
    });

    it('returns 500 on unexpected error', async () => {
      restoreJobCreateMock.mockRejectedValue(new Error('db'));
      const req = { file: vi.fn() } as any;
      const reply = createMockReply();
      await startRestore(req, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- uploadFullBackup ---
  describe('uploadFullBackup', () => {
    it('returns 400 when no file uploaded', async () => {
      const req = { file: vi.fn().mockResolvedValue(null) } as any;
      const reply = createMockReply();
      await uploadFullBackup(req, reply);
      expect(reply.statusCode).toBe(400);
      expect(reply.body.error).toBe('No file uploaded');
    });

    it('returns 500 on unexpected error', async () => {
      const req = { file: vi.fn().mockRejectedValue(new Error('stream error')) } as any;
      const reply = createMockReply();
      await uploadFullBackup(req, reply);
      expect(reply.statusCode).toBe(500);
    });
  });

  // --- downloadFullBackup ---
  describe('downloadFullBackup', () => {
    it('returns 500 on error', async () => {
      // Make Profile.find throw to trigger the catch block
      const { Profile } = await import('../../../src/models/profile.js');
      vi.spyOn(Profile, 'find').mockImplementation(() => { throw new Error('db fail'); });

      const reply = createMockReply();
      reply.sent = false;
      await downloadFullBackup({} as any, reply);
      expect(reply.statusCode).toBe(500);
      expect(reply.body.error).toBe('Failed to create backup');
    });
  });
});
