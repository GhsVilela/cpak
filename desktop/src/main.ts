import { app, BrowserWindow, dialog, shell, Tray } from 'electron';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { getOrCreateEncryptionKey } from './encryption';
import { findFreePort, isPortAvailable, waitForHttp } from './health';
import { assertRuntimeFiles, ensureDataDirs, getRuntimePaths, RuntimePaths } from './paths';
import { startProxy } from './proxy';
import { ManagedProcess } from './sidecars/managed';
import { startBackend } from './sidecars/backend';
import { createTray } from './tray';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let proxyServer: http.Server | null = null;
let sidecars: ManagedProcess[] = [];
let shutdownPromise: Promise<void> | null = null;
let shutdownComplete = false;
const startupStartedAt = Date.now();

function logStartup(runtime: RuntimePaths, message: string): void {
  const line = `[startup +${Date.now() - startupStartedAt}ms] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(
      path.join(runtime.logsDir, 'startup.log'),
      `${new Date().toISOString()} ${line}\n`,
    );
  } catch {
    // Logging must never prevent startup.
  }
}

function splashHtml(iconDataUrl: string): string {
  const iconMarkup = iconDataUrl
    ? `<img class="app-icon" src="${iconDataUrl}" alt="" draggable="false" />`
    : '';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>CPAK</title>
    <style>
      html, body { height: 100%; margin: 0; color: #f3f5fa;
        background: radial-gradient(680px 320px at 50% -70px, #1e2431 0%, #080a0f 72%) no-repeat, #080a0f;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        -webkit-font-smoothing: antialiased; }
      .wrap { height: 100%; display: flex; flex-direction: column; align-items: center;
        justify-content: center; gap: 16px; padding: 32px; text-align: center; }
      .brand { display: flex; flex-direction: column; align-items: center; gap: 8px; }
      .brand-row { display: flex; align-items: center; gap: 12px; }
      .app-icon { display: block; width: 76px; height: 76px; border-radius: 19px;
        box-shadow: 0 16px 38px rgba(0, 0, 0, 0.45); user-select: none; }
      .wordmark { font-size: 2rem; font-weight: 750; line-height: 1; letter-spacing: 0.02em;
        color: #e0e8f5; }
      .tagline { margin: 0; font-size: 10px; font-weight: 600; line-height: 1.2;
        letter-spacing: 0.12em; text-transform: uppercase; color: #6f788c; }
      .spinner { width: 34px; height: 34px; border-radius: 50%;
        border: 3px solid #232936; border-top-color: #b7c4da; animation: spin 0.8s linear infinite; }
      .status { color: #f3f5fa; font-size: 15px; font-weight: 600; }
      .hint { color: #9ba4b7; font-size: 13px; max-width: 460px; line-height: 1.5; min-height: 20px; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="brand">
        <div class="brand-row">${iconMarkup}<span class="wordmark">CPAK</span></div>
        <p class="tagline">Cross Platform Achievement Keeper</p>
      </div>
      <div class="spinner"></div>
      <div id="splash-status" class="status">Starting CPAK...</div>
      <div id="splash-hint" class="hint">Preparing the application files</div>
    </div>
    <script>
      window.__cpakSetStatus = function (message, hint) {
        var status = document.getElementById('splash-status');
        var detail = document.getElementById('splash-hint');
        if (status && message) status.textContent = message;
        if (detail) detail.textContent = hint || '';
      };
    </script>
  </body>
</html>`;
}

let splashStatus = {
  message: 'Starting CPAK...',
  hint: 'Preparing the application files',
};

function setSplashStatus(message: string, hint = ''): void {
  splashStatus = { message, hint };
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;

  const apply = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const script = `window.__cpakSetStatus && window.__cpakSetStatus(${JSON.stringify(splashStatus.message)}, ${JSON.stringify(splashStatus.hint)});`;
    void mainWindow.webContents.executeJavaScript(script).catch(() => {
      // The splash page may already have been replaced by the app UI.
    });
  };

  if (win.webContents.isLoadingMainFrame()) {
    win.webContents.once('did-finish-load', apply);
  } else {
    apply();
  }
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
    backgroundColor: '#080a0f',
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
    ) {
      return;
    }
    event.preventDefault();
    void shell.openExternal(url);
  });

  let iconDataUrl = '';
  try {
    iconDataUrl = `data:image/png;base64,${fs.readFileSync(iconPath).toString('base64')}`;
  } catch {
    // The splash still renders without the embedded app icon.
  }

  void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml(iconDataUrl))}`);
  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      setSplashStatus(splashStatus.message, splashStatus.hint);
    }
  });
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
  setSplashStatus('Preparing CPAK...', 'Checking application files');
  ensureDataDirs(runtime);
  assertRuntimeFiles(runtime);
  createWindow(runtime);
  logStartup(runtime, 'splash window created');

  try {
    setSplashStatus('Starting the API service...', 'Checking local ports');
    const apiPort = await findFreePort();
    const proxyPort = await resolveProxyPort();
    const portableData = Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.CPAK_DATA_DIR);
    const encryptionKey = process.env.CPAK_ENCRYPTION_KEY
      || process.env.ENCRYPTION_KEY
      || getOrCreateEncryptionKey(runtime.dataDir, { portable: portableData });

    const commonEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
    };

    // Run the backend with Electron's embedded Node. Portable/local data is
    // stored in SQLite, so no MongoDB process is started or bundled.
    const backend = startBackend({
      entry: runtime.backendEntry,
      cwd: runtime.backendDir,
      logsDir: runtime.logsDir,
      env: {
        ...commonEnv,
        API_PORT: String(apiPort),
        API_HOST: '127.0.0.1',
        CPAK_STORAGE: 'sqlite',
        SQLITE_PATH: path.join(runtime.dataDir, 'cpak.sqlite'),
        DATA_DIR: runtime.dataDir,
        IMAGES_DIR: runtime.imagesDir,
        BACKUP_DIR: runtime.backupsDir,
        ALLOWED_ORIGINS: `http://127.0.0.1:${proxyPort},http://localhost:${proxyPort}`,
        ENCRYPTION_KEY: encryptionKey,
        LOG_LEVEL: process.env.CPAK_LOG_LEVEL ?? 'info',
        CPAK_BACKEND_MAIN: '1',
      },
    });
    sidecars.push(backend);

    setSplashStatus('Starting the API service...', 'Loading the local database and routes');
    const slowStartHint = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      setSplashStatus(
        'Starting the API service...',
        'First launch can take a little longer while Windows scans the newly installed files.',
      );
    }, 8_000);
    try {
      await waitForHttp(`http://127.0.0.1:${apiPort}/api/health`, 120_000);
    } finally {
      clearTimeout(slowStartHint);
    }
    logStartup(runtime, 'backend ready (SQLite, static frontend)');

    setSplashStatus('Preparing the web interface...', 'Connecting the local server');
    proxyServer = await startProxy({
      port: proxyPort,
      apiPort,
      staticDir: runtime.frontendDir,
    });
    logStartup(runtime, 'loopback proxy ready');

    if (!mainWindow) {
      createWindow(runtime);
    }
    setSplashStatus('Opening CPAK...', 'Loading your library');
    const appUrl = `http://127.0.0.1:${proxyPort}/`;
    await mainWindow!.loadURL(appUrl);
    mainWindow!.show();
    logStartup(runtime, 'application window loaded');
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
