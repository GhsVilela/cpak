import { ChildProcess, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface ManagedProcess {
  name: string;
  child: ChildProcess;
  stop: () => Promise<void>;
}

export interface SpawnManagedOptions {
  name: string;
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  logsDir: string;
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }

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

export function spawnManaged(options: SpawnManagedOptions): ManagedProcess {
  const logPath = path.join(options.logsDir, `${options.name}.log`);
  const log = fs.createWriteStream(logPath, { flags: 'a' });
  log.write(`\n=== ${new Date().toISOString()} starting ${options.command} ${options.args.join(' ')} ===\n`);

  let spawnFailed = false;

  const child = spawn(options.command, options.args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  child.once('error', (error) => {
    spawnFailed = true;
    log.write(`\n=== ${new Date().toISOString()} spawn failed: ${error.message} ===\n`);
    log.end();
  });

  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  child.once('exit', (code, signal) => {
    log.write(`\n=== ${new Date().toISOString()} exited code=${code} signal=${signal} ===\n`);
    log.end();
  });

  const stop = async (): Promise<void> => {
    if (spawnFailed || child.exitCode !== null || child.signalCode !== null) return;

    child.kill('SIGTERM');
    await waitForExit(child, 5_000);

    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await waitForExit(child, 3_000);
    }
  };

  return { name: options.name, child, stop };
}
