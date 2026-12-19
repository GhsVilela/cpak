# Desktop and Android builds

CPAK can be shipped as a portable desktop application and as an Android client that connects to a self-hosted CPAK server.

The desktop build is currently supported on **Windows x64** and **Linux x64**. macOS is intentionally not part of this build pipeline.

## Desktop architecture

Each desktop package contains:

```text
CPAK
├─ Electron shell
├─ Electron's embedded Node.js (utilityProcess, runs Fastify)
├─ Fastify backend
├─ SQLite local database
├─ Next.js static frontend
└─ loopback reverse proxy
```

At startup the Electron shell:

1. Creates the data directories.
2. Starts the Fastify backend through Electron's embedded Node.js on a free loopback port.
3. Opens the SQLite database at `data/cpak.sqlite`.
4. Waits for `GET /api/health`.
5. Starts a loopback proxy on `http://127.0.0.1:18080` that serves the static frontend and routes `/api/*` to Fastify.
6. Opens the app window at `http://127.0.0.1:18080`.

The desktop build uses a static Next.js export, a separate Node.js runtime is no longer bundled, and MongoDB is no longer bundled or started. On Electron/Node 22+ the backend uses the native `node:sqlite` driver; the bundled `sql.js` WebAssembly build is the fallback for older runtimes such as nodejs-mobile. Docker deployments continue to use MongoDB and Next.js standalone mode.

Steam and Microsoft sign-in open in the system browser. The app stays on the setup screen, shows a **Cancel sign-in** button, and polls the local backend for completion. It never navigates the main app window to a third-party login page.

Using a single loopback origin means the frontend keeps using its relative `/api` URLs and no CORS configuration is needed for normal use.

### Data locations

| Mode | Data directory |
|---|---|
| Windows installer / portable zip | `%APPDATA%\cpak` |
| Linux installer / AppImage | `$XDG_DATA_HOME/cpak` or `~/.local/share/cpak` |
| Any mode override | `CPAK_DATA_DIR` |

The layout is compatible with the Docker container:

```text
data/
├─ cpak.sqlite
├─ desktop-settings.json
├─ images/
├─ backups/
├─ logs/
└─ encryption.key
```

`desktop-settings.json` stores desktop-shell preferences such as **Start with Windows** and **Close to tray**.

Desktop builds before this SQLite release stored data in a bundled MongoDB database under `data/db/`. That database is no longer opened automatically. To keep existing desktop data, use the old build's **Export** action (or a full backup) and import it in the new build before removing `data/db/`.

`encryption.key` is generated automatically. Installed builds protect it with the OS credential store when Electron safeStorage is available. Portable mode (`PORTABLE_EXECUTABLE_DIR` or `CPAK_DATA_DIR`) stores it with `0600` permissions instead, so the data folder can be moved between machines. Set `CPAK_ENCRYPTION_KEY` (or `ENCRYPTION_KEY`) to reuse an existing key when restoring encrypted Docker data. Keep that environment variable set on every launch if you rely on it; otherwise CPAK will generate a different key.

### Startup and tray behavior

- **Start with Windows** (Windows packaged builds): registers CPAK in the per-user Windows startup entry and launches it with `--hidden`, so the window stays in the system tray while the backend and sync scheduler run.
- **Close to tray** (opt-in, default off): closing the window hides CPAK to the tray instead of exiting. Use **Quit** from the tray menu to shut down CPAK and its backend completely.
- The automatic sync scheduler only runs while the CPAK process is alive. Starting with Windows helps after sign-in, but CPAK still needs to be running (normally hidden in the tray) for scheduled syncs to execute. Closing CPAK from the tray or ending its process stops scheduling.
- If the portable folder is moved, launching CPAK again refreshes the Windows startup entry path when **Start with Windows** is enabled.

### Single-instance and ports

- Only one CPAK instance can run at a time.
- The public proxy port defaults to `18080`. Override it with `CPAK_PORT`.
- The internal API port is allocated dynamically; only the public proxy port is fixed.
- If `CPAK_PORT` is occupied, startup fails with a clear dialog. Use another port and update the Xbox OAuth redirect URI accordingly.
- For Xbox OAuth, register the callback as `http://127.0.0.1:18080/api/auth/xbox/callback` (or the port you chose).

## Building desktop packages

Prerequisites:

- Node.js 22.12+
- npm
- On Linux: `rpm` and `fakeroot` for `.rpm`/`.deb` output

```bash
cd desktop
npm ci
npm run dist:win     # run on Windows
npm run dist:linux   # run on Linux
```

`prepare:runtime` will:

1. Build the backend and stage production-only dependencies.
2. Build the frontend as a static export and copy `out/`.
3. Assemble `desktop/runtime/` with no MongoDB or separate Node.js runtime.

Then electron-builder writes artifacts to `desktop/release/`.

### Windows artifacts

```text
cpak-Setup-<version>.exe        NSIS installer, per-user, no admin required
cpak-<version>-x64.zip          portable folder (recommended)
```

> **Portable use:** extract `cpak-<version>-x64.zip` once and run `cpak.exe`.

The Windows builds are **unsigned**. Users will normally see a SmartScreen warning:

1. Click **More info**.
2. Click **Run anyway**.

If the file was downloaded and Windows still blocks it, use **Properties → Unblock** or:

```powershell
Unblock-File .\cpak-...exe
```

Unsigned builds cannot run when Windows 11 **Smart App Control** is enabled, in **S Mode**, or under an enterprise policy (AppLocker/WDAC) that blocks them. Antivirus tools may also quarantine unsigned self-extracting executables. Publish `SHA256SUMS-desktop.txt` so users can verify downloads.

### Linux artifacts

```text
cpak-<version>-x64.AppImage
cpak-<version>-x64.deb
cpak-<version>-x64.rpm
cpak-<version>-x64.tar.gz
```

AppImage may need `chmod +x` after download. On distributions without FUSE, use the `.deb`, `.rpm`, or `.tar.gz` build.

## Android client

The Android app is a Capacitor WebView client. It does **not** run MongoDB, Fastify, or Next.js on the device. It connects to a CPAK server running on a PC, NAS, or Docker host.

### Server requirements

- The phone must be able to reach the server over the network.
- For LAN use, plain `http://` is supported.
- HTTPS works with a publicly trusted certificate or CPAK's built-in self-signed certificate (`HTTPS_MODE=self-signed`, CN `CPAK Self-Signed`). Other self-signed/custom certificates are rejected by Android WebView.
- The server must allow the Android origin in CORS. The default Docker deployment (`ALLOWED_ORIGINS=*`) already does this.

### Build an APK

Prerequisites:

- Node.js 20+
- JDK 21
- Android SDK / build-tools

```bash
cd mobile
npm ci
npm run add:android
npm run sync
CPAK_ANDROID_VERSION=1.2.3 node scripts/configure-android.mjs
cd android
./gradlew assembleRelease
```

The unsigned APK is written to:

```text
mobile/android/app/build/outputs/apk/release/app-release-unsigned.apk
```

Generate a signing key once:

```bash
keytool -genkeypair \
  -keystore cpak-release.keystore \
  -alias cpak \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=CPAK"
```

Keep this keystore and its passwords forever. Android will refuse updates signed with a different key.

Sign the APK:

```bash
cd mobile
export ANDROID_HOME=/path/to/android-sdk
export ANDROID_KEYSTORE=/path/to/cpak-release.keystore
export ANDROID_KEY_ALIAS=cpak
export ANDROID_KEYSTORE_PASSWORD=...
export ANDROID_KEY_PASSWORD=...
bash ./scripts/sign-apk.sh \
  android/app/build/outputs/apk/release/app-release-unsigned.apk \
  cpak.apk
```

Install on a device:

1. Copy `cpak.apk` to the device.
2. Allow **Install unknown apps** for the browser or file manager you use.
3. Open the APK and confirm installation.
4. Play Protect may warn about an unknown developer; continue if you trust the source.

### Changing the server on Android

The server URL is saved locally after a successful connection. On later launches the app opens the saved CPAK server directly. While using CPAK, press the Android back button to choose **Connection screen** (edit or forget the saved server), **Close app**, or **Cancel**.

## CI workflows

### Pre-release

`.github/workflows/prerelease.yml` builds the container image, Windows/Linux desktop packages, and Android APK, generates `SHA256SUMS-desktop.txt` and `SHA256SUMS-android.txt`, and publishes a GitHub Pre-release. Pre-release container images use only the pre-release version tag (for example `2.0.0-rc.1`) and do not update `latest`, major, or minor tags.

Trigger it by pushing a pre-release tag such as `v2.0.0-rc.1`, or run it manually with a tag input matching `vMAJOR.MINOR.PATCH-(alpha|beta|rc).N`.

Stable release tags (`vMAJOR.MINOR.PATCH`) run `.github/workflows/release.yml`, `.github/workflows/desktop-release.yml`, and `.github/workflows/android-release.yml`.

### Desktop

`.github/workflows/desktop-release.yml` builds on:

- `windows-latest` → Windows NSIS installer and the recommended portable-folder zip
- `ubuntu-22.04` → AppImage, deb, rpm, tar.gz

Artifacts are attached to GitHub Releases with `SHA256SUMS-desktop.txt`; the Android workflow publishes `SHA256SUMS-android.txt`.

### Android

`.github/workflows/android-release.yml` builds an unsigned release APK and signs it when these repository secrets are configured:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 cpak-release.keystore` |
| `ANDROID_KEY_ALIAS` | e.g. `cpak` |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_PASSWORD` | key password |

Without signing secrets, the workflow uploads an unsigned APK and prints a warning. That APK cannot be installed on Android.

## Troubleshooting

### “Port 18080 is already in use”

Close the other process or launch with a different port:

```bash
CPAK_PORT=18090 ./cpak
```

Then update the Xbox OAuth redirect URI.

### “Failed to start” on desktop

Open the logs directory from the tray menu, or check:

- Windows: `%APPDATA%\cpak\logs`
- Linux: `~/.local/share/cpak/logs`

Common causes:

- Port 18080 occupied.
- Missing runtime files after a manual copy.
- Antivirus quarantined `CPAK.exe` or removed files from `resources/backend`.
- Data directory not writable.

### Android cannot connect

- Verify `http://<server-ip>:<port>/api/health` from the phone browser.
- Use the LAN IP, not `localhost`.
- Check the host firewall.
- If using Docker, publish the port on `0.0.0.0`, not only `127.0.0.1`.
- Self-signed HTTPS will not work inside the WebView.

### Existing Docker or old desktop data

MongoDB data directories are not read by the SQLite build. Use the Docker instance's **Export** or full backup, then import that JSON backup in the desktop app. The same applies to a pre-SQLite desktop build: export from the old build before upgrading.

## SQLite and Android

Desktop builds use SQLite through `node:sqlite` on Electron, with `sql.js` as the portable fallback. The same backend can run on nodejs-mobile, which is the intended path for a future all-in-one Android build. The current Android APK remains a remote client and does not contain a local database.

## MongoDB licensing

Docker/self-hosted CPAK images can include MongoDB Community Server, which is distributed under the SSPL. Desktop builds no longer bundle MongoDB. See `desktop/THIRD-PARTY-NOTICES.md`.
