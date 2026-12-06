import fs from 'fs';
import path from 'path';
import { app } from 'electron';

export interface RuntimePaths {
  isPackaged: boolean;
  repoRoot: string;
  resourcesDir: string;
  dataDir: string;
  logsDir: string;
  dbDir: string;
  imagesDir: string;
  backupsDir: string;
  mongodBin: string;
  backendDir: string;
  backendEntry: string;
  frontendDir: string;
  frontendIndex: string;
}

function executableName(base: string): string {
  return process.platform === 'win32' ? `${base}.exe` : base;
}

export function getDataDir(): string {
  if (process.env.CPAK_DATA_DIR) {
    return path.resolve(process.env.CPAK_DATA_DIR);
  }

  // electron-builder sets PORTABLE_EXECUTABLE_DIR only for the portable target.
  // Keeping data next to the portable executable is what users expect.
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  }

  if (process.platform === 'win32') {
    return path.join(app.getPath('appData'), 'cpak');
  }

  if (process.platform === 'linux') {
    return path.join(
      process.env.XDG_DATA_HOME || path.join(app.getPath('home'), '.local', 'share'),
      'cpak',
    );
  }

  return path.join(app.getPath('appData'), 'cpak');
}

export function getRuntimePaths(): RuntimePaths {
  const isPackaged = app.isPackaged;
  const repoRoot = path.resolve(__dirname, '..', '..');
  const resourcesDir = isPackaged ? process.resourcesPath : repoRoot;
  const dataDir = getDataDir();
  const logsDir = path.join(dataDir, 'logs');

  const mongodBin = process.env.CPAK_MONGOD_BIN
    ?? (isPackaged ? path.join(resourcesDir, 'mongodb', executableName('mongod')) : 'mongod');

  const backendDir = isPackaged
    ? path.join(resourcesDir, 'backend')
    : path.join(repoRoot, 'backend');

  const backendEntry = path.join(backendDir, 'dist', 'api', 'server.js');

  const frontendDir = isPackaged
    ? path.join(resourcesDir, 'frontend')
    : path.join(repoRoot, 'frontend', 'out');
  const frontendIndex = path.join(frontendDir, 'index.html');

  return {
    isPackaged,
    repoRoot,
    resourcesDir,
    dataDir,
    logsDir,
    dbDir: path.join(dataDir, 'db'),
    imagesDir: path.join(dataDir, 'images'),
    backupsDir: path.join(dataDir, 'backups'),
    mongodBin,
    backendDir,
    backendEntry,
    frontendDir,
    frontendIndex,
  };
}

export function ensureDataDirs(paths: RuntimePaths): void {
  for (const dir of [paths.dataDir, paths.logsDir, paths.dbDir, paths.imagesDir, paths.backupsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function assertRuntimeFiles(paths: RuntimePaths): void {
  const required: Array<[string, string]> = [
    ['backend entry', paths.backendEntry],
    ['frontend index', paths.frontendIndex],
  ];

  // In development mongod may be resolved through PATH, so only check explicit
  // filesystem paths.
  if (path.isAbsolute(paths.mongodBin)) required.unshift(['mongod binary', paths.mongodBin]);

  for (const [label, file] of required) {
    if (!fs.existsSync(file)) {
      throw new Error(
        `${label} not found at ${file}.\n\n` +
        'For development, build the backend and frontend first, and make sure mongod is on PATH ' +
        '(or set CPAK_MONGOD_BIN).',
      );
    }
  }
}
