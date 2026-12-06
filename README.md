# cpak - Cross Platform Achievement Keeper

[![Build](https://github.com/ghsvilela/cpak/actions/workflows/build.yml/badge.svg)](https://github.com/ghsvilela/cpak/actions/workflows/build.yml)
[![Release](https://github.com/ghsvilela/cpak/actions/workflows/release.yml/badge.svg)](https://github.com/ghsvilela/cpak/actions/workflows/release.yml)
[![Docker Hub](https://img.shields.io/docker/v/ghsvilela/cpak?label=Docker%20Hub&logo=docker&sort=semver&filter=^[0-9]+\.[0-9]+\.[0-9]+$)](https://hub.docker.com/r/ghsvilela/cpak)
[![GitHub Container Registry](https://img.shields.io/badge/ghcr.io-cpak-blue?logo=github)](https://ghcr.io/ghsvilela/cpak)
[![Docker Image Size](https://img.shields.io/docker/image-size/ghsvilela/cpak/latest?label=image%20size)](https://hub.docker.com/r/ghsvilela/cpak)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

[Live Project Demo](https://ghsvilela.github.io/cpak)

Achievements are more than just a game feature, they're memories. CPAK is a self-hosted, cross-platform achievement keeper for Steam, Xbox, and PlayStation that lets you preserve your gaming memories locally, forever. Remember to backup regularly to keep them safe.

> **Note on Development Approach**: This project started as a self-learning journey to improve my skills in AI-assisted development, exploring how AI tools can be used effectively in real-world software projects, with the goal of bringing that knowledge and experience to my daily professional work. It follows an AGENTS.md-driven approach to guide AI agents through the project, improving AI maturity and enabling effective, consistent contributions. While AI helps accelerate development, all code is reviewed, tested, and refined with my technical knowledge and creative vision to ensure quality and alignment with the project's goals.

## Features

- **Multi-Platform Support**: Save achievements from Steam, Xbox, and PlayStation
- **Self-Hosted**: Run on your own infrastructure with Docker
- **Unified Container**: All-in-one image with web server, backend, frontend, and MongoDB
- **UI-Based Configuration**: Configure API keys and all other settings through the web interface (no environment variables needed)
- **Visualization Modes**: Grid, List, and Hero views for browsing your game library
- **Game Customization**: Edit game titles and upload custom images (icon, hero, capsule)
- **Responsive Design**: Mobile-ready UI with Tailwind CSS
- **Automatic Sync**: Scheduler to keep your achievements up to date
- **Image Integration**: SteamGridDB and IGDB support for game artwork
- **Backup and Restore**: Backup and restore all profiles, games, achievements, and images to a zip file
- **Steam Profile Showcase**: Displays total unlocked achievements, rare achievements, completed games, completed achievement sets, and average game completion rate
- **Xbox Gamerscore & Mythic Tracking**: Shows total Gamerscore, Xbox 360 Gamerscore, and Mythic achievements separately, with Mythic-aware Base Game and DLC/Update achievement groups
- **PlayStation Trophy Tracking**: Shows platinum, gold, silver, and bronze trophy totals with generation filters (PS5, PS4, PS3, PS Vita), per-category unlocked trophy breakdowns, and a Platinum indicator on base game groups

## Quick Start

### Prerequisites

- Docker and Docker Compose installed

### Deployment with Bundled Database (Recommended)

The simplest way to get started is with the unified container that includes everything:

1. **[Option 1] Start the container**:
   ```bash
   docker run -d \
     -p 8000:80 \
     -v cpak_data:/app/data \
     docker.io/ghsvilela/cpak:latest
   ```

2. **[Option 2] Start the container with docker compose**:
   ```yaml
   services:
     cpak:
       container_name: cpak
       hostname: cpak
       image: docker.io/ghsvilela/cpak:latest
       ports:
         - '8000:80'
       restart: unless-stopped
       volumes:
         - cpak_data:/app/data
   volumes:
     cpak_data:
       driver: local
   ```

3. **Access the application**:
   ```
   http://localhost:8000
   ```

4. **Complete setup**:
   - Navigate to Settings page in the UI
   - Add your first profile (Steam, Xbox or Playstation)
   - (Optional) Add SteamGridDB API key for game images
   - Sync will start automatically after adding profile

### Deployment with External Database

Using another MongoDB instance:

1. **[Option 1] Start the container**:
   ```bash
   docker run -d \
     -p 8000:80 \
     -e EXTERNAL_DB=true \
     -e MONGO_URI=mongodb://your-mongo-host:27017/cpak \
     -v cpak_data:/app/data \
     docker.io/ghsvilela/cpak:latest
   ```

2. **[Option 2] Start the container with docker compose**:
   ```yaml
   services:
     cpak:
       container_name: cpak
       hostname: cpak
       image: docker.io/ghsvilela/cpak:latest
       ports:
         - '8000:80'
       environment:
         - EXTERNAL_DB=true
         - MONGO_URI=mongodb://your-user:your-pass@your-host:27017/cpak?authSource=admin
       restart: unless-stopped
       volumes:
         - cpak_data:/app/data
   volumes:
     cpak_data:
       driver: local
   ```

### Optional: Encryption for API Keys and Tokens

By default, API keys and tokens are stored as **plain text** in the database. For enhanced security, set an encryption key:

```bash
# Generate a secure encryption key
openssl rand -base64 32

# Add to docker-compose file
environment:
  - ENCRYPTION_KEY=your-generated-key-here
```

When `ENCRYPTION_KEY` is set, all credentials are encrypted using AES-256-GCM before storage. Without it, credentials are stored in plain text (suitable for testing/development or trusted environments).

### Optional: HTTPS with Self-Signed Certificate

By default, cpak serves over plain HTTP (port 80). If you need HTTPS, for example, to register a non-localhost Xbox OAuth redirect URI, set `HTTPS_MODE=self-signed`. Only 443 port needs to be mapped. Both `http://` and `https://` works, plain HTTP requests are automatically redirected to HTTPS.

```bash
docker run -d \
  -p 443:443 \
  -e HTTPS_MODE=self-signed \
  -v cpak_data:/app/data \
  docker.io/ghsvilela/cpak:latest
```

Or with docker compose on a custom host port (e.g. NAS on port 30052):

```yaml
services:
  cpak:
    image: docker.io/ghsvilela/cpak:latest
    ports:
      - '30151:443'   # HTTPS - access via https://<nas-ip>:30151
    environment:
      - HTTPS_MODE=self-signed
    volumes:
      - cpak_data:/app/data
```

Access cpak at `https://<your-host>:30151`. Your browser will show an **untrusted certificate** warning the first time, click **Advanced → Proceed** to accept it. After that everything works normally, including the Xbox OAuth sign-in flow (Microsoft accepts HTTPS with self-signed certs as a valid redirect URI target once the browser has the exception).

> **Xbox redirect URI**: Register `https://<your-host>:<port>/api/auth/xbox/callback` in your Azure app registration. See the in-app Xbox OAuth Setup Guide (Settings → Xbox OAuth Settings → Setup Guide) for full instructions.

### Optional: HTTPS with Your Own Certificate

If you already have a certificate (e.g. from Let's Encrypt, ZeroSSL, or issued by your own CA), set `HTTPS_MODE=custom-cert` and mount your certificate and private key into the container at the fixed paths Caddy expects:

```bash
docker run -d \
  -p 443:443 \
  -e HTTPS_MODE=custom-cert \
  -v /path/to/cert.pem:/etc/caddy/tls/cert.pem:ro \
  -v /path/to/key.pem:/etc/caddy/tls/key.pem:ro \
  -v cpak_data:/app/data \
  docker.io/ghsvilela/cpak:latest
```

Or with docker compose:

```yaml
services:
  cpak:
    image: docker.io/ghsvilela/cpak:latest
    ports:
      - '30151:443'   # HTTPS - access via https://<nas-ip>:30151
    environment:
      - HTTPS_MODE=custom-cert
    volumes:
      - cpak_data:/app/data
      - /path/to/cert.pem:/etc/caddy/tls/cert.pem:ro
      - /path/to/key.pem:/etc/caddy/tls/key.pem:ro
```

Both files must be PEM-encoded. The container will fail to start if either file is missing.

### Environment Variables (Container Configuration)

These variables configure the container infrastructure (not application settings):

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `ENCRYPTION_KEY` | Encryption key for secret settings (API keys, tokens) | Plain text storage | Optional (recommended) |
| `HTTPS_MODE` | `self-signed` - Caddy-issued self-signed cert; `custom-cert` - user-provided cert | HTTP only | Optional |
| `EXTERNAL_DB` | Boolean. `true`/`1`/`yes`/`on` uses an external MongoDB (requires `MONGO_URI`); `false`/`0`/`no`/`off`/empty uses the bundled MongoDB. Case-insensitive. | `false` (bundled) | No |
| `MONGO_URI` | MongoDB connection string. Setting it alone also enables external DB mode. | `mongodb://localhost:27017/cpak` (bundled) | Required when `EXTERNAL_DB=true` |

### Volume Configuration

**Unified mode** (default):
```yaml
volumes:
  - cpak_data:/app/data  # Contains database, images and backups
```

**Split volumes** (optional):
```yaml
volumes:
  - cpak_db:/app/data/db
  - cpak_images:/app/data/images
  - cpak_backups:/app/data/backups
```

**External database mode**:
```yaml
volumes:
  - cpak_images:/app/data/images  # Only images and backup, no database
  - cpak_backups:/app/data/backups
```

**Bind mode with different ssds/hdds**:
```yaml
volumes:
  - /mnt/fast-ssd/cpak-db:/app/data/db
  - /mnt/large-storage-1/cpak-images:/app/data/images
  - /mnt/large-storage-2/cpak-backups:/app/data/backups
```

## Architecture

**Unified Container**:
- **Frontend**: Next.js 15 (standalone mode), TypeScript, Tailwind CSS, React 19
- **Backend**: Fastify 5, Mongoose, Zod validation
- **Database**: MongoDB 8.0 (bundled or external)
- **Web Server**: Caddy 2 (reverse proxy)
- **Process Manager**: supervisord (manages all services)

**Container Image**:
- Base: Debian slim (Node.js 20)
- Size: ~300 MB (includes MongoDB + all dependencies)
- Registries: `ghcr.io/ghsvilela/cpak` and `docker.io/ghsvilela/cpak`

## Portable Desktop and Android Builds

In addition to the Docker image, CPAK can be packaged as:

- **Windows x64**: unsigned NSIS installer, portable folder zip (recommended), and single-file portable exe (self-extracting; slower)
- **Linux x64**: AppImage, `.deb`, `.rpm`, and `.tar.gz`
- **Android**: a Capacitor client APK that connects to a self-hosted CPAK server

Desktop builds use Electron's embedded Node.js for the Fastify backend, store data in a local SQLite database, and serve a static Next.js frontend through a single loopback origin. MongoDB is only used by Docker/self-hosted deployments. Android does not run the server on-device; it connects to an existing CPAK instance.

See [docs/desktop-and-android.md](docs/desktop-and-android.md) for build instructions, signing, data locations, and troubleshooting.

> Windows artifacts are unsigned and will show a SmartScreen warning. Prefer the portable-folder zip over the single-file portable exe: the exe extracts the full app to `%TEMP%` on every launch. The Android APK uses a self-signed keystore and must be sideloaded.

Desktop builds from before the SQLite release stored data in `data/db/`. Export or back up that data with the old build before upgrading; the new build no longer opens the bundled MongoDB directory.

## Development

### Local Development (Without Docker)

**Backend**:
```bash
cd backend
npm install
npm run dev  # Starts on port 8080
```

**Frontend**:
```bash
cd frontend
npm install
npm run dev  # Development server on port 3000
```

**MongoDB**: 
```bash
docker run -d -p 27017:27017 --name mongo mongo:8
```

### Local Development (With Docker)

```bash
# Build container
docker compose build

# Test locally
docker compose up -d
```

## Project Structure

```
cpak/
├── backend/                  # Fastify REST API
│   ├── src/
│   │   ├── api/
│   │   │   ├── middleware/   # CORS configuration
│   │   │   ├── routes/       # Route handlers (system, profiles, sync, games,
│   │   │   │                 #   achievements, settings, auth, backup, export/import, icons)
│   │   │   └── server.ts     # Fastify server setup
│   │   ├── migrations/       # Database index migrations
│   │   ├── models/           # Mongoose schemas (game, achievement, profile,
│   │   │                     #   setting, syncRun, syncOperation, backup/restore jobs)
│   │   ├── services/
│   │   │   ├── adapters/     # Platform integrations (steam, xbox, playstation, igdb, steamgriddb)
│   │   │   ├── syncService.ts
│   │   │   ├── scheduler.ts
│   │   │   └── ...           # Concurrency, throttling, rate limiting, performance monitoring
│   │   └── utils/            # Config, logging, DB, crypto, image storage
│   └── tests/
├── frontend/                 # Next.js frontend (standalone for Docker, static export for desktop)
│   ├── app/
│   │   ├── setup/            # Initial setup page
│   │   ├── steam/            # Steam games & game detail pages
│   │   ├── xbox/             # Xbox games & game detail pages
│   │   ├── playstation/      # PlayStation games & game detail pages
│   │   ├── xbox-guide/       # Xbox OAuth setup guide
│   │   └── settings/         # Settings & game edit pages
│   ├── components/           # UI components (game views, modals, sync controls, etc.)
│   ├── services/             # API client, config loader
│   └── tests/
├── config/
│   ├── caddy/                # Caddyfile for reverse proxy (HTTP & HTTPS)
│   └── supervisord/          # Process management config
├── images/                   # Showcase screenshots
├── scripts/
│   └── docker-entrypoint.sh  # Container startup orchestration
├── Dockerfile                # Multi-stage unified container build
└── docker-compose.yml        # Development: separate services
```

## API Endpoints

### System
- `GET /api/health` - Health check
- `GET /api/version` - API version

### Profiles
- `GET /api/profiles` - List all profiles
- `GET /api/profiles/:id` - Get specific profile
- `POST /api/profiles` - Create new profile (Steam, Xbox, or PlayStation)
- `PATCH /api/profiles/:id` - Update profile
- `PATCH /api/profiles/:id/default` - Set as default profile
- `DELETE /api/profiles/:id` - Delete profile

### Sync
- `GET /api/sync/status` - Get current sync status (supports `?profileId=`)
- `POST /api/sync/:platform` - Trigger sync for platform (supports `?profileId=`)
- `DELETE /api/sync/cancel/:operationId` - Cancel running sync operation
- `GET /api/sync/runs` - List sync history (supports `?profileId=&limit=`)
- `GET /api/sync/runs/:id` - Get specific sync run details

### Games
- `GET /api/games` - List games (supports `?platform=&profileId=&onlyCompleted=&excludeHidden=&limit=&offset=&sortBy=&sortOrder=&device=&search=`)
  - Pagination metadata includes platform aggregates: `totalAchievementsUnlocked`, `averageCompletionPercent`, `completedGamesTotal`, `completedGroupsTotal`, `rareAchievementsTotal`, `mythicAchievementsUnlocked` and `trophySummary`.
- `GET /api/games/:id` - Get specific game
- `PATCH /api/games/:id` - Update game (custom title)
- `PATCH /api/games/:id/images/:imageType` - Upload custom game image (icon, hero, capsule)

### Achievements
- `GET /api/achievements` - List achievements (supports `?gameId=&profileId=`)

### Settings
- `GET /api/settings` - Get all settings (secrets masked)
- `GET /api/settings/:key` - Get specific setting
- `PUT /api/settings/:key` - Update setting (auto-encrypts secrets)
- `DELETE /api/settings/:key` - Delete setting

### Authentication
- `GET /api/auth/xbox/url` - Get Microsoft OAuth authorization URL
- `GET /api/auth/xbox/callback` - OAuth callback from Microsoft
- `POST /api/auth/xbox/refresh` - Refresh Xbox tokens
- `POST /api/auth/playstation/validate` - Validate PlayStation NPSSO token

### Backup & Restore
- `POST /api/backup/start` - Start async backup
- `GET /api/backup/status` - Get backup/restore status
- `GET /api/backup/progress/:jobId` - Get backup progress
- `GET /api/backup/download/:jobId` - Download completed backup
- `DELETE /api/backup/cancel/:jobId` - Cancel active backup
- `POST /api/backup/restore/start` - Start async restore from uploaded file
- `GET /api/backup/restore/progress/:jobId` - Get restore progress
- `GET /api/backup/restore/status` - Get all restore jobs
- `DELETE /api/backup/restore/cancel/:jobId` - Cancel active restore

### Export/Import
- `GET /api/export` - Export all data as JSON
- `POST /api/import` - Import data from JSON

### Images
- `GET /api/icons/:platform/:gameId/:filename` - Stream game image files

## Contributing

Contributions are welcome in any form, with or without AI assistance.

- Follow the guidance provided in [AGENTS.md](AGENTS.md) to understand the project structure, conventions, and how to work with it effectively.
- Traditional contributions (bug fixes, features, tests, docs) are just as welcome — open an issue or a pull request and we'll take it from there.
- Ensure all builds and tests pass before submitting.
- Where relevant, follow the existing code conventions in the repo.

## Legal Disclaimer

This project is not affiliated with, endorsed by, or associated with Valve Corporation, Microsoft, or Sony Interactive Entertainment in any way. All trademarks and registered trademarks are the property of their respective owners.

cpak uses publicly available APIs to retrieve achievement and game data on behalf of users, using credentials and API keys that users provide themselves. All data is fetched and stored locally on the user's own infrastructure. No data is sent to any third-party service by this application.

## License

This project is licensed under the Apache License 2.0 - see the [LICENSE](LICENSE) file for details.