import fs from 'fs';
import path from 'path';
import { app } from 'electron';

export interface RuntimePaths {
  isPackaged: boolean;
  repoRoot: string;
  resourcesDir: string;
  dataDir: string;
  logsDir: string;
  imagesDir: string;
  backupsDir: string;
  backendDir: string;
  backendEntry: string;
  frontendDir: string;
  frontendIndex: string;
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
    imagesDir: path.join(dataDir, 'images'),
    backupsDir: path.join(dataDir, 'backups'),
    backendDir,
    backendEntry,
    frontendDir,
    frontendIndex,
  };
}

export function ensureDataDirs(paths: RuntimePaths): void {
  for (const dir of [paths.dataDir, paths.logsDir, paths.imagesDir, paths.backupsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function assertRuntimeFiles(paths: RuntimePaths): void {
  const required: Array<[string, string]> = [
    ['backend entry', paths.backendEntry],
    ['frontend index', paths.frontendIndex],
  ];

  for (const [label, file] of required) {
    if (!fs.existsSync(file)) {
      throw new Error(
        `${label} not found at ${file}.\n\n` +
        'For development, build the backend and the static frontend first.',
      );
    }
  }
}
