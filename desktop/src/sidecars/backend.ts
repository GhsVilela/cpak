import { utilityProcess, UtilityProcess } from 'electron';
import fs from 'fs';
import path from 'path';
import { ManagedProcess } from './managed';

export interface BackendOptions {
  entry: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  logsDir: string;
}

function waitForExit(child: UtilityProcess, timeoutMs: number): Promise<void> {
  if (!child.pid) return Promise.resolve();

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.off('exit', onExit);
      resolve();
    }, timeoutMs);

    const onExit = (): void => {
      clearTimeout(timer);
      resolve();
    };

    child.once('exit', onExit);
  });
}

export function startBackend(options: BackendOptions): ManagedProcess {
  const logPath = path.join(options.logsDir, 'backend.log');
  const log = fs.createWriteStream(logPath, { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} starting backend in utility process ===\n`);

  const env = Object.fromEntries(
    Object.entries(options.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

  const child = utilityProcess.fork(options.entry, [], {
    cwd: options.cwd,
    env,
    stdio: 'pipe',
    serviceName: 'cpak-backend',
  });

  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  child.once('error', (type, location, report) => {
    log.write(`\n=== ${new Date().toISOString()} utility process error: ${type} at ${location}\n${report}\n`);
  });
  child.once('exit', (code) => {
    log.write(`\n=== ${new Date().toISOString()} backend exited code=${code} ===\n`);
    log.end();
  });

  const stop = async (): Promise<void> => {
    if (!child.pid) return;

    child.kill();
    await waitForExit(child, 5_000);

    const pid = child.pid;
    if (pid) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Process already exited.
      }
      await waitForExit(child, 3_000);
    }
  };

  return { name: 'backend', stop };
}
