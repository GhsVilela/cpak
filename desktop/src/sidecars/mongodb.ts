import { spawnSync } from 'child_process';
import fs from 'fs';
import { ManagedProcess, spawnManaged } from './managed';

export interface MongoOptions {
  mongodBin: string;
  dbDir: string;
  logsDir: string;
  port: number;
}

export function startMongo(options: MongoOptions): ManagedProcess {
  fs.mkdirSync(options.dbDir, { recursive: true });

  const args = [
    '--dbpath', options.dbDir,
    '--port', String(options.port),
    '--bind_ip', '127.0.0.1',
    '--noauth',
    '--wiredTigerCacheSizeGB', '0.25',
  ];

  if (process.platform !== 'win32') {
    args.push('--nounixsocket');
  }

  const managed = spawnManaged({
    name: 'mongodb',
    command: options.mongodBin,
    args,
    cwd: options.dbDir,
    env: process.env,
    logsDir: options.logsDir,
  });

  const baseStop = managed.stop;
  managed.stop = async () => {
    // mongod supports --shutdown on Unix but not on Windows. On Windows fall
    // back to terminating the process; WiredTiger recovers on next start.
    if (process.platform !== 'win32') {
      spawnSync(options.mongodBin, ['--dbpath', options.dbDir, '--shutdown'], {
        timeout: 5_000,
        windowsHide: true,
      });
    }
    await baseStop();
  };

  return managed;
}
