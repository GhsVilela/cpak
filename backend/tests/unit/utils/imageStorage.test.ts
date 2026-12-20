import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import { PassThrough } from 'stream';
import sharp from 'sharp';
import { ImageStorage } from '../../../src/utils/imageStorage.js';

const { httpsRequestMock } = vi.hoisted(() => ({ httpsRequestMock: vi.fn() }));

vi.mock('https', async (importOriginal) => {
  const actual = await importOriginal<typeof import('https')>();
  return { ...actual, request: httpsRequestMock };
});

// Mock sharp
vi.mock('sharp', () => {
  const mockMetadata = vi.fn().mockResolvedValue({ width: 800, height: 600, format: 'png' });
  const mockToBuffer = vi.fn().mockResolvedValue(Buffer.from('resized-image'));
  const mockJpeg = vi.fn().mockReturnValue({ toBuffer: mockToBuffer });
  const mockWebp = vi.fn().mockReturnValue({ toBuffer: mockToBuffer });
  const mockResize = vi.fn().mockReturnValue({ jpeg: mockJpeg, webp: mockWebp });
  const mockExtract = vi.fn().mockReturnValue({ resize: vi.fn().mockReturnValue({ webp: mockWebp }) });

  const sharpInstance = {
    metadata: mockMetadata,
    resize: mockResize,
    jpeg: mockJpeg,
    webp: mockWebp,
    extract: mockExtract,
    toBuffer: mockToBuffer,
  };

  const mockSharp = vi.fn().mockReturnValue(sharpInstance);
  return { default: mockSharp, __esModule: true };
});

vi.mock('../../../src/utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock fs
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs');
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(false),
    readdirSync: vi.fn().mockReturnValue([]),
    rmSync: vi.fn(),
    promises: {
      mkdir: vi.fn().mockResolvedValue(undefined),
      writeFile: vi.fn().mockResolvedValue(undefined),
      readFile: vi.fn().mockResolvedValue(Buffer.from('raw-image-data')),
      readdir: vi.fn().mockResolvedValue([]),
      rm: vi.fn().mockResolvedValue(undefined),
    },
  };
});

// Mock fetch
const mockFetchResponse = {
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: new Map([['content-type', 'image/jpeg']]) as any,
  arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
};
vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockFetchResponse));

describe('ImageStorage', () => {
  let storage: ImageStorage;

  beforeEach(() => {
    vi.clearAllMocks();
    httpsRequestMock.mockReset();
    storage = new ImageStorage();
    // Reset fetch mock
    vi.mocked(fetch).mockResolvedValue({
      ...mockFetchResponse,
      headers: { get: (name: string) => name === 'content-type' ? 'image/jpeg' : null } as any,
    } as any);
  });

  describe('downloadAndStore - hero resize', () => {
    it('resizes hero images to 1920x620 JPEG', async () => {
      const result = await storage.downloadAndStore(
        'https://example.com/hero.png',
        'steam', '12345', 'game', 'hero',
      );

      expect(sharp).toHaveBeenCalled();
      const sharpInstance = vi.mocked(sharp).mock.results[0]?.value;
      expect(sharpInstance.resize).toHaveBeenCalledWith(1920, 620, { fit: 'cover', position: 'centre' });
      expect(result).toContain('game_hero');
    });

    it('skips resize for already-correct hero dimensions', async () => {
      const sharpMock = vi.mocked(sharp);
      sharpMock.mockReturnValueOnce({
        metadata: vi.fn().mockResolvedValue({ width: 1920, height: 620, format: 'jpeg' }),
        resize: vi.fn(),
        jpeg: vi.fn().mockReturnValue({ toBuffer: vi.fn() }),
        toBuffer: vi.fn(),
      } as any);

      const result = await storage.downloadAndStore(
        'https://example.com/hero.jpg',
        'steam', '12345', 'game', 'hero',
      );

      const instance = sharpMock.mock.results[0]?.value;
      expect(instance.resize).not.toHaveBeenCalled();
    });
  });

  describe('downloadAndStore - game icon resize', () => {
    it('resizes game icons to 64x64 JPEG when achievementId is game', async () => {
      const result = await storage.downloadAndStore(
        'https://example.com/icon.png',
        'steam', '12345', 'game', 'icon',
      );

      expect(sharp).toHaveBeenCalled();
      const sharpInstance = vi.mocked(sharp).mock.results[0]?.value;
      expect(sharpInstance.resize).toHaveBeenCalledWith(64, 64, { fit: 'cover', position: 'centre' });
      expect(result).toContain('game_icon');
    });

    it('does NOT resize achievement icons to 64x64', async () => {
      const result = await storage.downloadAndStore(
        'https://example.com/icon.png',
        'steam', '12345', 'some-achievement', 'icon',
      );

      // Achievement icons (achievementId !== 'game') should not trigger sharp resize at all
      const sharpInstance = vi.mocked(sharp).mock.results[0]?.value;
      if (sharpInstance) {
        expect(sharpInstance.resize).not.toHaveBeenCalledWith(64, 64, expect.anything());
      }
      // If sharp was never called, that also means no resize happened — test passes
    });
  });

  describe('downloadAndStore - grid resize', () => {
    it('resizes grid images to 600x900 JPEG', async () => {
      const result = await storage.downloadAndStore(
        'https://example.com/grid.png',
        'steam', '12345', 'game', 'grid',
      );

      expect(sharp).toHaveBeenCalled();
      const sharpInstance = vi.mocked(sharp).mock.results[0]?.value;
      expect(sharpInstance.resize).toHaveBeenCalledWith(600, 900, { fit: 'cover', position: 'centre' });
    });
  });

  describe('downloadAndStore - Xbox achievement icon resize', () => {
    it('center-crops and stores Xbox achievement icons as 512x512 WebP with auth headers', async () => {
      const result = await storage.downloadAndStore(
        'https://images-eds-ssl.xboxlive.com/image?url=test',
        'xbox', '12345', 'ach-1', 'icon',
        { Authorization: 'XBL3.0 x=user-hash;xsts-token' },
        120_000,
      );

      expect(fetch).toHaveBeenCalledWith(
        'https://images-eds-ssl.xboxlive.com/image?url=test',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'XBL3.0 x=user-hash;xsts-token',
          }),
        }),
      );
      const sharpInstance = vi.mocked(sharp).mock.results[0]?.value;
      expect(sharpInstance.extract).toHaveBeenCalledWith({
        left: 100, top: 0, width: 600, height: 600,
      });
      const extractResult = sharpInstance.extract.mock.results[0]?.value;
      expect(extractResult.resize).toHaveBeenCalledWith(512, 512, {
        fit: 'inside', withoutEnlargement: true,
      });
      expect(extractResult.resize.mock.results[0]?.value.webp).toHaveBeenCalledWith({ quality: 85 });
      expect(result).toContain('ach-1_icon_v6.webp');
    });

    it('cleans up older versioned and unversioned Xbox icon cache files', async () => {
      vi.mocked(fs.promises.readdir)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          'ach-1_icon.webp',
          'ach-1_icon_v2.webp',
          'ach-1_icon_v3.webp',
          'ach-1_icon_v4.webp',
          'ach-1_icon_v5.webp',
          'ach-1_icon_v6.webp',
          'ach-1_iconGray_v2.webp',
          'ach-2_icon_v2.webp',
          'other.webp',
        ] as any);

      await storage.downloadAndStore(
        'https://images-eds-ssl.xboxlive.com/image?url=test',
        'xbox', '12345', 'ach-1', 'icon',
      );

      const removedPaths = vi.mocked(fs.promises.rm).mock.calls.map(([filePath]) => String(filePath));
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon.webp'))).toBe(true);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon_v2.webp'))).toBe(true);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon_v3.webp'))).toBe(true);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon_v4.webp'))).toBe(true);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon_v5.webp'))).toBe(true);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_icon_v6.webp'))).toBe(false);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-1_iconGray_v2.webp'))).toBe(false);
      expect(removedPaths.some((filePath) => filePath.endsWith('ach-2_icon_v2.webp'))).toBe(false);
      expect(removedPaths.some((filePath) => filePath.endsWith('other.webp'))).toBe(false);
    });

    it('bypasses legacy TLS verification only for image.xboxlive.com icons', async () => {
      httpsRequestMock.mockImplementation((_url: unknown, _options: unknown, callback: any) => {
        const res = new PassThrough() as any;
        res.statusCode = 200;
        res.statusMessage = 'OK';
        res.headers = { 'content-type': 'image/png' };
        const req = {
          setTimeout: vi.fn(),
          on: vi.fn().mockReturnThis(),
          end: vi.fn(() => {
            callback(res);
            res.end(Buffer.from('legacy-icon'));
          }),
          destroy: vi.fn(),
        };
        return req;
      });

      const result = await storage.downloadAndStore(
        'https://image.xboxlive.com/global/t.4d5307e6/ach/0/25',
        'xbox', '1297580006', 'ach-360', 'icon',
      );

      expect(httpsRequestMock).toHaveBeenCalledTimes(1);
      const [, options] = httpsRequestMock.mock.calls[0];
      expect(options.rejectUnauthorized).toBe(false);
      expect(options.headers['User-Agent']).toContain('Mozilla');
      expect(fetch).not.toHaveBeenCalled();
      expect(result).toContain('ach-360_icon_v6.webp');
    });
  });

  describe('downloadAndStoreViaWget compatibility', () => {
    it('downloads through Node without spawning wget', async () => {
      const result = await storage.downloadAndStoreViaWget(
        'https://example.com/icon.png',
        'xbox', '12345', 'ach-2', 'icon',
      );

      expect(fetch).toHaveBeenCalled();
      expect(result).toContain('ach-2_icon_v6.webp');
    });
  });

  describe('checkLocalFile', () => {
    it('returns undefined when directory does not exist', () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      const result = storage.checkLocalFile('steam', '12345', 'game', 'hero');
      expect(result).toBeUndefined();
    });

    it('finds existing hero file', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readdirSync).mockReturnValue(['game_hero.jpg'] as any);
      const result = storage.checkLocalFile('steam', '12345', 'game', 'hero');
      expect(result).toContain('game_hero.jpg');
    });

    it('finds existing icon file', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readdirSync).mockReturnValue(['game_icon.jpg'] as any);
      const result = storage.checkLocalFile('steam', '12345', 'game', 'icon');
      expect(result).toContain('game_icon.jpg');
    });

    it('ignores legacy unversioned Xbox achievement icon caches', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readdirSync).mockReturnValue(['ach-1_icon.webp'] as any);
      expect(storage.checkLocalFile('xbox', '12345', 'ach-1', 'icon')).toBeUndefined();

      vi.mocked(fs.readdirSync).mockReturnValue(['ach-1_icon_v6.webp'] as any);
      const result = storage.checkLocalFile('xbox', '12345', 'ach-1', 'icon');
      expect(result).toContain('ach-1_icon_v6.webp');
    });

    it('reports all cached game images for sync planning', () => {
      vi.mocked(fs.existsSync).mockReturnValue(true);
      vi.mocked(fs.readdirSync).mockReturnValue([
        'game_grid.jpg',
        'game_icon.jpg',
        'game_hero.jpg',
      ] as any);

      const result = storage.checkCachedGameImages('steam', '12345');

      expect(result.capsuleImagePath).toContain('game_grid.jpg');
      expect(result.iconImagePath).toContain('game_icon.jpg');
      expect(result.heroImagePath).toContain('game_hero.jpg');
    });
  });
});
