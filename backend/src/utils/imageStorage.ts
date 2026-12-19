import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type sharp from 'sharp';
import { logger } from './logger.js';
import { config } from './config.js';

const execFileAsync = promisify(execFile);

type SharpFactory = typeof sharp;
let sharpFactoryPromise: Promise<SharpFactory> | null = null;

async function getSharp(): Promise<SharpFactory> {
  if (!sharpFactoryPromise) {
    sharpFactoryPromise = import('sharp').then((module) => (module as unknown as { default: SharpFactory }).default);
  }
  return sharpFactoryPromise;
}

const IMAGES_BASE_DIR = config.IMAGES_DIR;

export type ImageType = 'icon' | 'iconGray' | 'grid' | 'header' | 'capsule' | 'hero';

export class ImageStorage {
  /**
   * Download an image from a URL and store it locally
   * @param url - The URL of the image to download
   * @param platform - The platform (steam, xbox, playstation)
   * @param gameId - The game identifier
   * @param achievementId - The achievement identifier (or 'game' for game images)
   * @param imageType - Image type: 'icon', 'iconGray', 'grid', 'header', 'capsule', 'hero'
   * @returns The relative path to the stored image
   */
  async downloadAndStore(
    url: string,
    platform: string,
    gameId: string,
    achievementId: string,
    imageType: ImageType,
    /** Optional HTTP headers to include in the download request (e.g. Xbox Live auth) */
    headers?: Record<string, string>,
    /** Per-request timeout in ms (default 60 000). Increase for large images. */
    timeoutMs?: number,
  ): Promise<string> {
    try {
      // Fast-path: check if ANY previously-saved version of this image already exists
      // (any extension) before doing any network I/O. This is especially important for
      // extension-less CDN URLs (e.g. Xbox: /image?url=...) where the URL-based pre-check
      // below would be skipped, causing unnecessary re-downloads every sync.
      const existingPath = await this.checkLocalFileAsync(platform, gameId, achievementId, imageType);
      if (existingPath) {
        logger.debug({ existingPath, platform, gameId, achievementId, imageType }, 'Image already cached locally, skipping download');
        return existingPath;
      }

      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      // Only treat the URL path extension as valid if it is a known image format.
      // CDN URLs like store-images.s-microsoft.com end in a GUID segment
      // (e.g. ".ed9482e8-90c6-4198-952b-9a084078cb92") which path.extname()
      // would otherwise extract as the extension, producing an unreadable
      // filename and bypassing Content-Type detection on every subsequent run.
      const rawUrlExt = path.extname(pathname).toLowerCase();
      const KNOWN_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']);
      const urlExt = KNOWN_IMAGE_EXTS.has(rawUrlExt) ? rawUrlExt : '';

      // URLs without a path extension (e.g. Xbox image CDN: /image?url=...)
      // are still valid — we resolve the extension from Content-Type after fetching.
      if (pathname.endsWith('/')) {
        logger.debug({ url, platform, gameId, imageType }, 'Invalid image URL - ends with /');
        throw new Error('Image not available (invalid URL - ends with /)');
      }

      // Create directory structure: images/{platform}/{gameId}/
      const gameDir = path.join(IMAGES_BASE_DIR, platform, gameId);
      await fs.promises.mkdir(gameDir, { recursive: true });

      // If the URL has an extension we can pre-check the cache before fetching.
      if (urlExt) {
        const filename = `${this.sanitizeFilename(achievementId)}_${imageType}${urlExt}`;
        const filePath = path.join(gameDir, filename);
        if (await this.fileExists(filePath)) {
          const relativePath = this.getRelativePath(filePath);
          logger.debug({ filePath, relativePath, platform, gameId, imageType }, 'Image already exists, returning cached path');
          return relativePath;
        }
      }

      // Download the image with up to 3 attempts (exponential backoff).
      // Transient CDN errors (5xx, connection resets, timeouts) should not
      // exhaust a fallback source — a quick retry resolves them reliably.
      // 4xx errors (403/404) are terminal and thrown immediately without retry.
      const defaultHeaders: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      };
      const MAX_ATTEMPTS = 3;
      const RETRY_BASE_MS = 500;
      let response!: Response;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        let fetchErr: unknown;
        try {
          response = await fetch(url, {
            headers: { ...defaultHeaders, ...(headers ?? {}) },
            signal: AbortSignal.timeout(timeoutMs ?? 60_000),
          });
          if (response.ok) break;
          // Terminal client errors — no point retrying.
          if (response.status === 404) {
            logger.debug({ url, platform, gameId, imageType }, 'Image not found (404)');
            throw new Error('Image not found');
          }
          if (response.status === 403) {
            throw new Error('Image not found (403 Forbidden)');
          }
          // Rate-limit or server error — retry with backoff.
          if ((response.status === 429 || response.status >= 500) && attempt < MAX_ATTEMPTS) {
            logger.warn({ url, platform, gameId, imageType, status: response.status, attempt }, 'Transient download error — retrying');
          } else {
            throw new Error(`Failed to download image: ${response.statusText}`);
          }
        } catch (err) {
          const msg = (err as any)?.message ?? String(err);
          // Re-throw terminal errors immediately (no retry).
          if (msg.includes('Image not found') || msg.includes('403') || msg.includes('invalid URL')) throw err;
          // Timeouts are terminal — retrying a 120s timeout wastes minutes
          // for images that are likely too slow to download right now.
          // They will be retried on the next sync instead.
          if (msg.includes('abort') || msg.includes('timeout') || (err as any)?.name === 'AbortError' || (err as any)?.name === 'TimeoutError') {
            logger.warn({ url, platform, gameId, imageType, attempt, err: msg }, 'Download timed out — skipping (will retry on next sync)');
            throw err;
          }
          if (attempt === MAX_ATTEMPTS) throw err;
          fetchErr = err;
          logger.warn({ url, platform, gameId, imageType, attempt, err: msg }, 'Fetch error — retrying');
        }
        if (fetchErr || !response.ok) {
          await new Promise((r) => setTimeout(r, RETRY_BASE_MS * 2 ** (attempt - 1)));
        }
      }

      // Determine extension: prefer URL path, fall back to Content-Type header.
      const contentType = response.headers.get('content-type') ?? '';
      let ext = urlExt ||
        (contentType.includes('png') ? '.png' :
         contentType.includes('jpeg') || contentType.includes('jpg') ? '.jpg' :
         contentType.includes('webp') ? '.webp' :
         contentType.includes('gif') ? '.gif' : '.png'); // default .png

      const buffer = await response.arrayBuffer();
      let fileBuffer: Buffer = Buffer.from(buffer) as Buffer;

      // Resize grid images to the standard 600×900 cover art size and normalise
      // to JPEG. Some sources can return originals up to 3000×4000+
      // (6+ MB); resizing here keeps storage and load times consistent.
      // Skip the resize step (but still normalise to JPEG) when the source is
      // already 600×900 — re-encoding an identically-sized image wastes CPU and
      // introduces unnecessary quality loss.
      if (imageType === 'grid') {
        try {
          const gridMeta = await (await getSharp())(fileBuffer).metadata();
          const alreadyCorrectSize = gridMeta.width === 600 && gridMeta.height === 900;
          const alreadyJpeg = gridMeta.format === 'jpeg';

          if (alreadyCorrectSize && alreadyJpeg) {
            // Already 600×900 JPEG — nothing to do.
            ext = '.jpg';
          } else {
            let pipeline = (await getSharp())(fileBuffer);
            if (!alreadyCorrectSize) {
              pipeline = pipeline.resize(600, 900, { fit: 'cover', position: 'centre' });
            }
            fileBuffer = await pipeline.jpeg({ quality: 90 }).toBuffer();
            ext = '.jpg';
          }
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, 'Failed to resize grid image, storing original');
        }
      }

      // Resize hero images to 1920×620 JPEG.
      if (imageType === 'hero') {
        try {
          const heroMeta = await (await getSharp())(fileBuffer).metadata();
          const alreadyCorrectSize = heroMeta.width === 1920 && heroMeta.height === 620;
          const alreadyJpeg = heroMeta.format === 'jpeg';

          if (alreadyCorrectSize && alreadyJpeg) {
            ext = '.jpg';
          } else {
            let pipeline = (await getSharp())(fileBuffer);
            if (!alreadyCorrectSize) {
              pipeline = pipeline.resize(1920, 620, { fit: 'cover', position: 'centre' });
            }
            fileBuffer = await pipeline.jpeg({ quality: 90 }).toBuffer();
            ext = '.jpg';
          }
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, 'Failed to resize hero image, storing original');
        }
      }

      // Resize game icon images to 64×64 JPEG.
      if (imageType === 'icon' && achievementId === 'game') {
        try {
          const iconMeta = await (await getSharp())(fileBuffer).metadata();
          const alreadyCorrectSize = iconMeta.width === 64 && iconMeta.height === 64;
          const alreadyJpeg = iconMeta.format === 'jpeg';

          if (alreadyCorrectSize && alreadyJpeg) {
            ext = '.jpg';
          } else {
            let pipeline = (await getSharp())(fileBuffer);
            if (!alreadyCorrectSize) {
              pipeline = pipeline.resize(64, 64, { fit: 'cover', position: 'centre' });
            }
            fileBuffer = await pipeline.jpeg({ quality: 90 }).toBuffer();
            ext = '.jpg';
          }
        } catch (resizeErr) {
          // ICO files (multi-resolution containers) cannot be processed by sharp.
          // Skip resize and store as-is — browsers can render .ico in <img> tags
          // and ICO files typically already contain appropriate icon sizes.
          if (url.toLowerCase().endsWith('.ico') || contentType.includes('microsoft.icon')) {
            ext = '.ico';
          } else {
            logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, 'Failed to resize game icon, storing original');
          }
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, 'Failed to resize game icon, storing original');
        }
      }

      // Generate filename: {achievementId}_{imageType}.{ext}
      const filename = `${this.sanitizeFilename(achievementId)}_${imageType}${ext}`;
      const filePath = path.join(gameDir, filename);

      // Check if file already exists (for the extension-less URL path, checked here after fetch)
      if (await this.fileExists(filePath)) {
        const relativePath = this.getRelativePath(filePath);
        logger.debug({ filePath, relativePath, platform, gameId, imageType }, 'Image already exists, returning cached path');
        return relativePath;
      }

      await fs.promises.writeFile(filePath, fileBuffer);

      const relativePath = this.getRelativePath(filePath);
      logger.debug({ url, filePath, relativePath }, 'Image downloaded and stored');
      return relativePath;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;

      // If the URL carried MS CDN size params (?w=...&h=...) and the download failed,
      // retry once without those params — some CDN edges don't honour resize params
      // and return a 4xx/empty body for the sized URL while serving the original fine.
      const strippedUrl = this.stripMSCDNSizeParams(url);
      if (strippedUrl !== url) {
        logger.warn({ url, strippedUrl, platform, gameId, imageType }, 'MS CDN sized URL failed — retrying without size params');
        return this.downloadAndStore(strippedUrl, platform, gameId, achievementId, imageType, headers);
      }

      // Transient network failures ("fetch failed", ECONNRESET, ETIMEDOUT, etc.)
      // are not actionable per-image — log at WARN, not ERROR.
      const isNetworkError = errorMessage.includes('fetch failed') ||
        errorMessage.includes('ECONNRESET') ||
        errorMessage.includes('ETIMEDOUT') ||
        errorMessage.includes('ENOTFOUND') ||
        errorMessage.includes('socket hang up') ||
        errorMessage.includes('aborted') ||
        errorMessage.includes('timed out') ||
        errorMessage.includes('timeout');

      // Don't log full error for common issues (404s, invalid URLs), just debug
      if (errorMessage.includes('not found') || errorMessage.includes('Not Found') || errorMessage.includes('not available')) {
        logger.debug({ url, platform, gameId, imageType }, 'Image not available');
      } else if (isNetworkError) {
        logger.warn({ url, platform, gameId, imageType, error: errorMessage }, 'Image download failed (network error, will retry on next sync)');
      } else {
        logger.error({ error: errorMessage, stack: errorStack, url, platform, gameId, imageType }, 'Failed to download image');
      }
      throw error;
    }
  }

  /**
   * Download an image using the system `wget` binary and store it locally.
   *
   * Use this instead of `downloadAndStore` when the target CDN blocks Node.js's
   * TLS fingerprint (JA3) but allows wget, or for large images that benefit from
   * streaming directly to disk.
   */
  async downloadAndStoreViaWget(
    url: string,
    platform: string,
    gameId: string,
    achievementId: string,
    imageType: ImageType,
    /** Optional extra HTTP headers (e.g. XBL auth) passed as wget --header args */
    headers?: Record<string, string>,
    /** Per-request timeout in seconds for wget -T flag (default 60) */
    timeoutSecs?: number,
  ): Promise<string | undefined> {
    // Cache hit — no download needed.
    const cached = await this.checkLocalFileAsync(platform, gameId, achievementId, imageType);
    if (cached) return cached;

    const gameDir = path.join(IMAGES_BASE_DIR, platform, gameId);
    await fs.promises.mkdir(gameDir, { recursive: true });

    // Determine extension from URL, defaulting to .jpg.
    const rawExt = path.extname(new URL(url).pathname).toLowerCase();
    const KNOWN = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
    const ext = KNOWN.has(rawExt) ? rawExt : '.jpg';

    const initFilename = `${this.sanitizeFilename(achievementId)}_${imageType}${ext}`;
    let destPath = path.join(gameDir, initFilename);

    try {
      // Retry up to 3 times on transient server errors (5xx) or 429 (rate limit).
      // Other 4xx errors (403, 404) are terminal and thrown immediately.
      const MAX_WGET_ATTEMPTS = 3;
      const WGET_RETRY_BASE_MS = 2_000;
      // image.xboxlive.com uses a legacy TLS certificate that fails verification
      // in modern TLS stacks (both Node.js and wget). Browsers show an "insecure"
      // warning but still serve the content. Scoped only to that host.
      const skipCertCheck = url.includes('image.xboxlive.com');
      const wgetBaseArgs = [
        '-q', '-T', String(timeoutSecs ?? 60),
        ...(skipCertCheck ? ['--no-check-certificate'] : []),
        // Inject any extra HTTP headers (e.g. Authorization for Xbox Live CDN)
        ...Object.entries(headers ?? {}).flatMap(([k, v]) => ['--header', `${k}: ${v}`]),
      ];
      let wgetErr: unknown;
      for (let attempt = 1; attempt <= MAX_WGET_ATTEMPTS; attempt++) {
        try {
          await execFileAsync('wget', [...wgetBaseArgs, '-O', destPath, url]);
          wgetErr = undefined;
          break;
        } catch (err) {
          const msg = String(err);
          const is5xx = /HTTP\/[\d.]+ 5\d\d/.test(msg);
          const is429 = /HTTP\/[\d.]+ 429/.test(msg);
          const isTimeout = msg.includes('download timed out') || msg.includes('timed out');
          const isRetryable = is5xx || is429 || isTimeout;
          if (!isRetryable || attempt === MAX_WGET_ATTEMPTS) {
            wgetErr = err;
            break;
          }
          // Clean up partial file before retry.
          await fs.promises.rm(destPath, { force: true });
          // Use longer backoff for 429 rate limits (3s base vs 2s).
          const retryBase = is429 ? 3_000 : WGET_RETRY_BASE_MS;
          logger.warn({ url, platform, gameId, imageType, attempt, err: msg }, `[wget] ${is429 ? 'Rate limited (429)' : isTimeout ? 'Timeout' : 'Server error (5xx)'} — retrying`);
          await new Promise((r) => setTimeout(r, retryBase * 2 ** (attempt - 1)));
        }
      }
      if (wgetErr) throw wgetErr;

      const downloadedStat = await fs.promises.stat(destPath).catch(() => null);
      if (!downloadedStat || downloadedStat.size === 0) {
        logger.warn({ url, platform, gameId, imageType }, '[wget] Downloaded file is empty or missing');
        await fs.promises.rm(destPath, { force: true });
        // Fallback: retry without MS CDN size params if they were present.
        const strippedUrl = this.stripMSCDNSizeParams(url);
        if (strippedUrl !== url) {
          logger.warn({ url, strippedUrl, platform, gameId, imageType }, '[wget] Retrying without MS CDN size params');
          return this.downloadAndStoreViaWget(strippedUrl, platform, gameId, achievementId, imageType);
        }
        return undefined;
      }

      // Resize grid images to 600×900 — same standard as downloadAndStore.
      if (imageType === 'grid') {
        try {
          const raw = await fs.promises.readFile(destPath);
          const resized = await (await getSharp())(raw)
            .resize(600, 900, { fit: 'cover', position: 'centre' })
            .jpeg({ quality: 90 })
            .toBuffer();
          await fs.promises.rm(destPath, { force: true });
          destPath = path.join(gameDir, `${this.sanitizeFilename(achievementId)}_${imageType}.jpg`);
          await fs.promises.writeFile(destPath, resized);
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, '[wget] Failed to resize grid image, keeping original');
        }
      }

      // Resize hero images to 1920×620 JPEG.
      if (imageType === 'hero') {
        try {
          const raw = await fs.promises.readFile(destPath);
          const resized = await (await getSharp())(raw)
            .resize(1920, 620, { fit: 'cover', position: 'centre' })
            .jpeg({ quality: 90 })
            .toBuffer();
          await fs.promises.rm(destPath, { force: true });
          destPath = path.join(gameDir, `${this.sanitizeFilename(achievementId)}_hero.jpg`);
          await fs.promises.writeFile(destPath, resized);
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, '[wget] Failed to resize hero image, keeping original');
        }
      }

      // Resize game icon images to 64×64 JPEG.
      if (imageType === 'icon' && achievementId === 'game') {
        try {
          const raw = await fs.promises.readFile(destPath);
          const resized = await (await getSharp())(raw)
            .resize(64, 64, { fit: 'cover', position: 'centre' })
            .jpeg({ quality: 90 })
            .toBuffer();
          await fs.promises.rm(destPath, { force: true });
          destPath = path.join(gameDir, `${this.sanitizeFilename(achievementId)}_icon.jpg`);
          await fs.promises.writeFile(destPath, resized);
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, '[wget] Failed to resize game icon, keeping original');
        }
      }

      // Xbox achievement icons: center-crop to square then resize to 512×512 WebP.
      // Modern Xbox icons are 1920×1080+ wide-canvas images (5-10 MB) with the
      // icon centered; this extracts the useful part and encodes it as WebP
      // (quality 85) which shrinks storage to ~15–30 KB vs ~100 KB for PNG.
      if ((imageType === 'icon' || imageType === 'iconGray') && platform === 'xbox') {
        try {
          const raw = await fs.promises.readFile(destPath);
          let pipeline = (await getSharp())(raw);
          const meta = await pipeline.metadata();
          const srcW = meta.width ?? 0;
          const srcH = meta.height ?? 0;
          const side = Math.min(srcW, srcH);
          if (side > 0) {
            pipeline = pipeline.extract({
              left: Math.floor((srcW - side) / 2),
              top: Math.floor((srcH - side) / 2),
              width: side,
              height: side,
            });
          }
          const resized = await pipeline
            .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85 })
            .toBuffer();
          await fs.promises.rm(destPath, { force: true });
          destPath = path.join(gameDir, `${this.sanitizeFilename(achievementId)}_${imageType}.webp`);
          await fs.promises.writeFile(destPath, resized);
        } catch (resizeErr) {
          logger.warn({ url, platform, gameId, imageType, err: String(resizeErr) }, '[wget] Failed to crop/resize Xbox icon, keeping original');
        }
      }

      const relativePath = this.getRelativePath(destPath);
      logger.debug({ url, platform, gameId, imageType, relativePath }, '[wget] Image downloaded successfully');
      return relativePath;
    } catch (err) {
      // Clean up partial file if wget failed.
      await fs.promises.rm(destPath, { force: true });
      logger.warn({ url, platform, gameId, imageType, err: String(err) }, '[wget] Download failed');
      // Fallback: retry without MS CDN size params if they were present.
      const strippedUrl = this.stripMSCDNSizeParams(url);
      if (strippedUrl !== url) {
        logger.warn({ url, strippedUrl, platform, gameId, imageType }, '[wget] Retrying without MS CDN size params');
        return this.downloadAndStoreViaWget(strippedUrl, platform, gameId, achievementId, imageType);
      }
      return undefined;
    }
  }

  /**
   * Strip `w` and `h` query params from a Microsoft CDN URL so the original
   * (un-resized) image is fetched. Returns the same string if no such params
   * are present, making it safe to use as a "changed?" guard.
   */
  private stripMSCDNSizeParams(url: string): string {
    try {
      const u = new URL(url);
      if (!u.searchParams.has('w') && !u.searchParams.has('h')) return url;
      u.searchParams.delete('w');
      u.searchParams.delete('h');
      return u.toString();
    } catch {
      return url;
    }
  }

  /**
   * Store an image buffer that was obtained locally (e.g. extracted from a
   * PS5 trophy backup) instead of downloading it. Game icons are resized to
   * 64×64 JPEG to match the download pipeline; trophy icons are stored as-is.
   */
  async storeBuffer(
    buffer: Buffer,
    platform: string,
    gameId: string,
    achievementId: string,
    imageType: ImageType,
  ): Promise<string> {
    const gameDir = path.join(IMAGES_BASE_DIR, platform, gameId);
    await fs.promises.mkdir(gameDir, { recursive: true });

    let ext = '.png';
    let data = buffer;

    const isGameIcon = imageType === 'icon' && achievementId === 'game';
    if (isGameIcon) {
      try {
        const meta = await (await getSharp())(buffer).metadata();
        if (!(meta.width === 64 && meta.height === 64 && meta.format === 'jpeg')) {
          data = await (await getSharp())(buffer)
            .resize(64, 64, { fit: 'cover', position: 'centre' })
            .jpeg({ quality: 90 })
            .toBuffer();
        }
        ext = '.jpg';
      } catch (err) {
        logger.warn({ platform, gameId, err: String(err) }, 'Failed to process game icon buffer, storing original');
        ext = '.png';
      }
    }

    const filePath = path.join(
      gameDir,
      `${this.sanitizeFilename(achievementId)}_${imageType}${ext}`,
    );
    await fs.promises.writeFile(filePath, data);
    return this.getRelativePath(filePath);
  }

  /**
   * Get the relative path from the base images directory
   */
  private getRelativePath(absolutePath: string): string {
    // Ensure forward slashes for cross-platform compatibility
    return path.relative(IMAGES_BASE_DIR, absolutePath).replace(/\\/g, '/');
  }

  /**
   * Sanitize a filename to remove invalid characters
   */
  private sanitizeFilename(filename: string): string {
    return filename.replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  /**
   * Get the absolute path for serving an image
   */
  getAbsolutePath(relativePath: string): string {
    return path.join(IMAGES_BASE_DIR, relativePath);
  }

  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.promises.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Async cache checks used by sync paths so large libraries do not block the
   * event loop with synchronous directory reads.
   */
  async checkLocalFilesAsync(
    platform: string,
    gameId: string,
    checks: Array<{ achievementId: string; imageType: ImageType }>,
  ): Promise<Array<string | undefined>> {
    const gameDir = path.join(IMAGES_BASE_DIR, platform, gameId);
    let entries: string[];
    try {
      entries = await fs.promises.readdir(gameDir);
    } catch {
      return checks.map(() => undefined);
    }

    return checks.map(({ achievementId, imageType }) => {
      const baseFilename = `${this.sanitizeFilename(achievementId)}_${imageType}`;
      const match = entries.find((entry) => entry === baseFilename || entry.startsWith(`${baseFilename}.`));
      return match ? this.getRelativePath(path.join(gameDir, match)) : undefined;
    });
  }

  async checkLocalFileAsync(
    platform: string,
    gameId: string,
    achievementId: string,
    imageType: ImageType,
  ): Promise<string | undefined> {
    return (await this.checkLocalFilesAsync(platform, gameId, [{ achievementId, imageType }]))[0];
  }

  async checkCachedGameImagesAsync(
    platform: string,
    gameId: string,
  ): Promise<{ capsuleImagePath?: string; iconImagePath?: string; heroImagePath?: string }> {
    const [grid, header, capsule, icon, hero] = await this.checkLocalFilesAsync(platform, gameId, [
      { achievementId: 'game', imageType: 'grid' },
      { achievementId: 'game', imageType: 'header' },
      { achievementId: 'game', imageType: 'capsule' },
      { achievementId: 'game', imageType: 'icon' },
      { achievementId: 'game', imageType: 'hero' },
    ]);

    return {
      capsuleImagePath: grid ?? header ?? capsule,
      iconImagePath: icon,
      heroImagePath: hero,
    };
  }

  /** Check which standard game images (cover/grid, icon, hero) are already
   * cached locally. Synchronous variant retained for callers outside sync.
   */
  checkCachedGameImages(
    platform: string,
    gameId: string,
  ): { capsuleImagePath?: string; iconImagePath?: string; heroImagePath?: string } {
    const [grid, header, capsule, icon, hero] = this.checkLocalFiles(platform, gameId, [
      { achievementId: 'game', imageType: 'grid' },
      { achievementId: 'game', imageType: 'header' },
      { achievementId: 'game', imageType: 'capsule' },
      { achievementId: 'game', imageType: 'icon' },
      { achievementId: 'game', imageType: 'hero' },
    ]);

    return {
      capsuleImagePath: grid ?? header ?? capsule,
      iconImagePath: icon,
      heroImagePath: hero,
    };
  }

  /**
   * Check multiple images for one game using a single directory read.
   * This is important for sync preflight, where checking thousands of
   * achievements one-by-one would otherwise cause thousands of redundant
   * `readdirSync` calls.
   */
  checkLocalFiles(
    platform: string,
    gameId: string,
    checks: Array<{ achievementId: string; imageType: ImageType }>,
  ): Array<string | undefined> {
    const gameDir = path.join(IMAGES_BASE_DIR, platform, gameId);
    if (!fs.existsSync(gameDir)) return checks.map(() => undefined);

    let entries: string[];
    try {
      entries = fs.readdirSync(gameDir);
    } catch {
      return checks.map(() => undefined);
    }

    return checks.map(({ achievementId, imageType }) => {
      const baseFilename = `${this.sanitizeFilename(achievementId)}_${imageType}`;
      const match = entries.find((entry) => entry === baseFilename || entry.startsWith(`${baseFilename}.`));
      return match ? this.getRelativePath(path.join(gameDir, match)) : undefined;
    });
  }

  /**
   * Check if an image file exists
   */
  exists(relativePath: string): boolean {
    const absolutePath = this.getAbsolutePath(relativePath);
    return fs.existsSync(absolutePath);
  }

  /**
   * Check if a local file exists and return its relative path
   * @param platform - The platform (steam, xbox, playstation)
   * @param gameId - The game identifier
   * @param achievementId - The achievement identifier (or 'game' for game images)
   * @param imageType - Image type: 'icon', 'iconGray', 'grid', 'header', 'capsule', 'hero'
   * @returns The relative path if file exists, undefined otherwise
   */
  checkLocalFile(
    platform: string,
    gameId: string,
    achievementId: string,
    imageType: ImageType
  ): string | undefined {
    return this.checkLocalFiles(platform, gameId, [{ achievementId, imageType }])[0];
  }
}

export const imageStorage = new ImageStorage();
