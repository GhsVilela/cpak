import { app, BrowserWindow, dialog, shell, Tray } from 'electron';
import http from 'http';
import path from 'path';
import { getOrCreateEncryptionKey } from './encryption';
import { findFreePort, isPortAvailable, waitForHttp, waitForTcp } from './health';
import { assertRuntimeFiles, ensureDataDirs, getRuntimePaths, RuntimePaths } from './paths';
import { startProxy } from './proxy';
import { ManagedProcess, spawnManaged } from './sidecars/managed';
import { startMongo } from './sidecars/mongodb';
import { createTray } from './tray';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let proxyServer: http.Server | null = null;
let sidecars: ManagedProcess[] = [];
let shutdownPromise: Promise<void> | null = null;
let shutdownComplete = false;

const AUTH_NAVIGATION_HOSTS = [
  'steamcommunity.com',
  'steampowered.com',
  'login.microsoftonline.com',
  'login.live.com',
  'login.microsoft.com',
  'account.live.com',
  'microsoft.com',
];

function isAuthNavigation(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return AUTH_NAVIGATION_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    );
  } catch {
    return false;
  }
}

function splashHtml(): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>CPAK</title>
    <style>
      html, body { height: 100%; margin: 0; background: #0f172a; color: #e5e7eb;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
      .wrap { height: 100%; display: flex; flex-direction: column; align-items: center;
        justify-content: center; gap: 18px; }
      .logo { font-size: 34px; font-weight: 700; letter-spacing: 0.08em; color: #38bdf8; }
      .spinner { width: 34px; height: 34px; border-radius: 50%;
        border: 3px solid #1e293b; border-top-color: #38bdf8; animation: spin 0.8s linear infinite; }
      .hint { color: #94a3b8; font-size: 14px; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="logo">CPAK</div>
      <div class="spinner"></div>
      <div class="hint">Starting MongoDB, API and web UI…</div>
    </div>
  </body>
</html>`;
}

function createWindow(runtime: RuntimePaths): void {
  const iconPath = runtime.isPackaged
    ? path.join(runtime.resourcesDir, 'icon.png')
    : path.join(runtime.repoRoot, 'desktop', 'build', 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#0f172a',
    title: 'CPAK',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      return { action: 'allow' };
    }
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (
      url.startsWith('http://127.0.0.1:')
      || url.startsWith('http://localhost:')
      || url.startsWith('data:')
      || isAuthNavigation(url)
    ) {
      return;
    }
    event.preventDefault();
    void shell.openExternal(url);
  });

  void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml())}`);
  tray = createTray({
    iconPath,
    onOpen: () => {
      if (!mainWindow) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    },
    onOpenDataDir: () => void shell.openPath(runtime.dataDir),
    onOpenLogs: () => void shell.openPath(runtime.logsDir),
    onQuit: () => app.quit(),
  });
}

async function resolveProxyPort(): Promise<number> {
  const configured = process.env.CPAK_PORT ?? '18080';
  if (configured === '0') {
    return findFreePort();
  }

  const port = Number(configured);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid CPAK_PORT value: ${configured}`);
  }

  if (!(await isPortAvailable(port))) {
    throw new Error(
      `Port ${port} is already in use.\n\n` +
      'Close the application using it, or start CPAK with CPAK_PORT set to a different port.\n' +
      'Note: changing the port requires updating OAuth redirect URIs registered with the provider.',
    );
  }

  return port;
}

async function bootstrap(): Promise<void> {
  const runtime = getRuntimePaths();
  ensureDataDirs(runtime);
  assertRuntimeFiles(runtime);
  createWindow(runtime);

  try {
    const [mongoPort, apiPort, webPort] = await Promise.all([
      findFreePort(),
      findFreePort(),
      findFreePort(),
    ]);
    const proxyPort = await resolveProxyPort();
    const portableData = Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.CPAK_DATA_DIR);
    const encryptionKey = process.env.CPAK_ENCRYPTION_KEY
      || process.env.ENCRYPTION_KEY
      || getOrCreateEncryptionKey(runtime.dataDir, { portable: portableData });

    const mongo = startMongo({
      mongodBin: runtime.mongodBin,
      dbDir: runtime.dbDir,
      logsDir: runtime.logsDir,
      port: mongoPort,
    });
    sidecars.push(mongo);
    await waitForTcp('127.0.0.1', mongoPort, 60_000);

    const commonEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
    };

    const backend = spawnManaged({
      name: 'backend',
      command: runtime.nodeBin,
      args: [runtime.backendEntry],
      cwd: runtime.backendDir,
      logsDir: runtime.logsDir,
      env: {
        ...commonEnv,
        API_PORT: String(apiPort),
        API_HOST: '127.0.0.1',
        MONGO_URI: `mongodb://127.0.0.1:${mongoPort}/cpak`,
        DATA_DIR: runtime.dataDir,
        IMAGES_DIR: runtime.imagesDir,
        BACKUP_DIR: runtime.backupsDir,
        ALLOWED_ORIGINS: `http://127.0.0.1:${proxyPort},http://localhost:${proxyPort}`,
        ENCRYPTION_KEY: encryptionKey,
        LOG_LEVEL: process.env.CPAK_LOG_LEVEL ?? 'info',
      },
    });
    sidecars.push(backend);
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/health`, 120_000);

    const frontend = spawnManaged({
      name: 'frontend',
      command: runtime.nodeBin,
      args: [runtime.frontendEntry],
      cwd: runtime.frontendDir,
      logsDir: runtime.logsDir,
      env: {
        ...commonEnv,
        PORT: String(webPort),
        HOSTNAME: '127.0.0.1',
      },
    });
    sidecars.push(frontend);
    await waitForHttp(`http://127.0.0.1:${webPort}/`, 120_000);

    proxyServer = await startProxy({ port: proxyPort, apiPort, webPort });

    if (!mainWindow) {
      createWindow(runtime);
    }
    const appUrl = `http://127.0.0.1:${proxyPort}/`;
    await mainWindow!.loadURL(appUrl);
    mainWindow!.show();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox(
      'CPAK failed to start',
      `${message}\n\nLogs: ${runtime.logsDir}`,
    );
    await shutdown();
    shutdownComplete = true;
    app.quit();
  }
}

function shutdown(): Promise<void> {
  if (shutdownPromise) return shutdownPromise;

  shutdownPromise = (async () => {
    if (proxyServer) {
      const server = proxyServer;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      proxyServer = null;
    }

    for (const sidecar of [...sidecars].reverse()) {
      try {
        await sidecar.stop();
      } catch {
        // Best-effort teardown; keep shutting down the rest.
      }
    }
    sidecars = [];
  })();

  return shutdownPromise;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  process.on('SIGINT', () => app.quit());
  process.on('SIGTERM', () => app.quit());

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(bootstrap).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox('CPAK failed to start', message);
    app.quit();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', (event) => {
    if (shutdownComplete) return;
    event.preventDefault();
    void shutdown().finally(() => {
      shutdownComplete = true;
      app.quit();
    });
  });
}
