import fs from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  InstagramDownloadProvider,
  type InstagramDownloadOptions,
  type InstagramToolRunner,
} from '../src/providers/instagramDownloadProvider.js';
import { InternetArchiveProvider } from '../src/providers/internetArchiveProvider.js';
import { PexelsProvider } from '../src/providers/pexelsProvider.js';
import {
  TikTokDownloadProvider,
  type TikTokDownloadOptions,
  type TikTokToolRunner,
} from '../src/providers/tiktokDownloadProvider.js';
import { WikimediaProvider } from '../src/providers/wikimediaProvider.js';
import {
  YouTubeDownloadProvider,
  type YouTubeDownloadOptions,
  type YouTubeToolRunner,
} from '../src/providers/youtubeDownloadProvider.js';
import { sanitizeFilename } from '../src/services/networkSecurityGuard.js';
import { TemporaryAssetManager } from '../src/services/temporaryAssetManager.js';
import { UrlValidator } from '../src/services/urlValidator.js';

describe('M2 Providers, Asset Manager & Security Helpers', () => {
  const validator = new UrlValidator({
    dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes filenames against path traversal', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('my video (final)?.mp4')).toBe('my_video__final__.mp4');
  });

  it('YouTubeDownloadProvider exposes downloadable formats from yt-dlp metadata', async () => {
    const runner: YouTubeToolRunner = {
      probe: vi.fn(async () => ({
        id: 'dQw4w9WgXcQ',
        title: 'Sample Video',
        description: 'A sample description',
        uploader: 'Sample Channel',
        duration: 213,
        thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        formats: [
          { format_id: '137', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 1080, filesize: 9000 },
          { format_id: '136', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 720, filesize: 5000 },
          { format_id: '135', ext: 'mp4', vcodec: 'avc1', acodec: 'none', height: 480, filesize: 3000 },
          { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', filesize: 1200, abr: 128 },
        ],
      })),
      download: vi.fn(async () => undefined),
    };

    const provider = new YouTubeDownloadProvider(10_000_000, runner);
    const meta = await provider.extractMetadata(
      new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ'),
      'req-1',
    );

    expect(meta.platform).toBe('youtube');
    expect(meta.normalizedUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(meta.downloadable).toBe(true);
    expect(meta.durationSeconds).toBe(213);
    expect(meta.license?.status).toBe('unknown');
    expect(meta.license?.attribution).toBe('Sample Channel');
    expect(meta.formats.map((format) => format.id)).toContain('youtube-best');
    expect(meta.formats.map((format) => format.id)).toContain('youtube-video-720p');
    expect(meta.formats.map((format) => format.id)).toContain('youtube-audio-m4a');
    expect(meta.formats.every((format) => format.downloadable)).toBe(true);
  });

  it('YouTubeDownloadProvider downloads a selected format to a temp file', async () => {
    const runner: YouTubeToolRunner = {
      probe: vi.fn(async () => {
        throw new Error('probe should not be called during prepare');
      }),
      download: vi.fn(async (options: YouTubeDownloadOptions) => {
        const target = options.outputTemplate.replace(
          '%(ext)s',
          options.audioOnly ? 'm4a' : 'mp4',
        );
        await fs.writeFile(target, 'fake-media-bytes');
      }),
    };

    const provider = new YouTubeDownloadProvider(10_000_000, runner);
    const prepared = await provider.prepareDownload(
      new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      'youtube-video-720p',
    );

    expect(prepared.filename).toBe('youtube-dQw4w9WgXcQ-720p.mp4');
    expect(prepared.mimeType).toBe('video/mp4');
    expect(prepared.fileSizeBytes).toBe(Buffer.byteLength('fake-media-bytes'));
    expect(prepared.tempFilePath).toBeDefined();
    expect(await fs.readFile(prepared.tempFilePath!, 'utf8')).toBe('fake-media-bytes');

    await prepared.cleanup?.();
    await expect(fs.access(prepared.tempFilePath!)).rejects.toBeTruthy();
    expect(runner.download).toHaveBeenCalledWith(
      expect.objectContaining({
        selector: 'bv*[height<=720]+ba/b[height<=720]/b',
        audioOnly: false,
      }),
    );
  });

  it('YouTubeDownloadProvider rejects unknown formats and malformed video IDs', async () => {
    const runner: YouTubeToolRunner = {
      probe: vi.fn(async () => {
        throw new Error('not used');
      }),
      download: vi.fn(async () => undefined),
    };
    const provider = new YouTubeDownloadProvider(10_000_000, runner);

    await expect(
      provider.extractMetadata(new URL('https://www.youtube.com/watch?v=short'), 'req-2'),
    ).rejects.toMatchObject({ code: 'INVALID_URL' });

    await expect(
      provider.prepareDownload(
        new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
        'unknown-format',
      ),
    ).rejects.toMatchObject({ code: 'FORMAT_NOT_FOUND' });
  });

  it('TikTokDownloadProvider exposes downloadable formats for a video', async () => {
    const runner: TikTokToolRunner = {
      probe: vi.fn(async () => ({
        id: '7234567890123456789',
        title: 'TikTok video',
        description: 'A sample TikTok caption',
        uploader: 'Sample Creator',
        duration: 15,
        webpage_url: 'https://www.tiktok.com/@sample/video/7234567890123456789',
        thumbnail: 'https://p16-sign.tiktokcdn.com/thumb.jpg',
        formats: [
          { format_id: 'v1080', ext: 'mp4', vcodec: 'h264', acodec: 'none', width: 1080, height: 1920, tbr: 1200 },
          { format_id: 'v720', ext: 'mp4', vcodec: 'h264', acodec: 'none', width: 720, height: 1280, tbr: 700 },
          { format_id: 'a1', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', abr: 128 },
        ],
      })),
      download: vi.fn(async () => undefined),
    };

    const provider = new TikTokDownloadProvider(10_000_000, runner);
    const meta = await provider.extractMetadata(
      new URL('https://www.tiktok.com/@sample/video/7234567890123456789'),
      'req-tt-1',
    );

    expect(meta.platform).toBe('tiktok');
    expect(meta.title).toBe('A sample TikTok caption');
    expect(meta.downloadable).toBe(true);
    expect(meta.license?.attribution).toBe('Sample Creator');
    expect(meta.formats.map((format) => format.id)).toEqual([
      'tiktok-best',
      'tiktok-video-720p',
      'tiktok-audio-m4a',
    ]);
    expect(meta.formats.every((format) => format.downloadable)).toBe(true);
  });

  it('TikTokDownloadProvider downloads a quality and rejects slideshows', async () => {
    const runner: TikTokToolRunner = {
      probe: vi.fn(async () => ({
        id: 'photo123',
        title: 'Photo slideshow',
        formats: [{ format_id: 'img', ext: 'webp', vcodec: 'none', acodec: 'none' }],
      })),
      download: vi.fn(async (options: TikTokDownloadOptions) => {
        const target = options.outputTemplate.replace(
          '%(ext)s',
          options.audioOnly ? 'm4a' : 'mp4',
        );
        await fs.writeFile(target, 'fake-tiktok-bytes');
      }),
    };

    const provider = new TikTokDownloadProvider(10_000_000, runner);

    await expect(
      provider.extractMetadata(
        new URL('https://www.tiktok.com/@sample/photo/7234567890123456789'),
        'req-tt-2',
      ),
    ).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND' });

    await expect(
      provider.extractMetadata(new URL('https://www.tiktok.com/@sample/video/x'), 'req-tt-3'),
    ).rejects.toMatchObject({ code: 'INVALID_URL' });

    const prepared = await provider.prepareDownload(
      new URL('https://www.tiktok.com/@sample/video/7234567890123456789'),
      'tiktok-video-720p',
    );

    expect(prepared.filename).toBe('tiktok-7234567890123456789-720p.mp4');
    expect(prepared.fileSizeBytes).toBe(Buffer.byteLength('fake-tiktok-bytes'));
    expect(await fs.readFile(prepared.tempFilePath!, 'utf8')).toBe('fake-tiktok-bytes');
    expect(runner.download).toHaveBeenCalledWith(
      expect.objectContaining({ selector: 'bv*+ba/b', sort: 'res:720', audioOnly: false }),
    );

    await prepared.cleanup?.();
  });

  it('InstagramDownloadProvider exposes downloadable formats for a reel', async () => {
    const runner: InstagramToolRunner = {
      probe: vi.fn(async () => ({
        id: 'DgosNuMK6SK',
        title: 'Video by briefonlive',
        description: 'A sample reel caption',
        uploader: 'Brief On Live',
        duration: 39,
        thumbnail: 'https://instagram.fbcdn.net/thumb.jpg',
        formats: [
          { format_id: 'v1088', ext: 'mp4', vcodec: 'vp09', acodec: 'none', width: 1088, height: 1936, tbr: 834 },
          { format_id: 'v716', ext: 'mp4', vcodec: 'vp09', acodec: 'none', width: 716, height: 1274, tbr: 420 },
          { format_id: 'v540', ext: 'mp4', vcodec: 'vp09', acodec: 'none', width: 540, height: 960, tbr: 172 },
          { format_id: 'a1', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.5', abr: 61 },
        ],
      })),
      download: vi.fn(async () => undefined),
    };

    const provider = new InstagramDownloadProvider(10_000_000, runner);
    const meta = await provider.extractMetadata(
      new URL('https://www.instagram.com/share/reel/DgosNuMK6SK/?cnvx=abc'),
      'req-ig-1',
    );

    expect(meta.platform).toBe('instagram');
    expect(meta.normalizedUrl).toBe('https://www.instagram.com/reel/DgosNuMK6SK/');
    expect(meta.downloadable).toBe(true);
    expect(meta.title).toBe('A sample reel caption');
    expect(meta.durationSeconds).toBe(39);
    expect(meta.license?.attribution).toBe('Brief On Live');
    expect(meta.formats.map((format) => format.id)).toEqual([
      'instagram-best',
      'instagram-video-716p',
      'instagram-video-540p',
      'instagram-audio-m4a',
    ]);
    expect(meta.formats.every((format) => format.downloadable)).toBe(true);
  });

  it('InstagramDownloadProvider downloads a selected quality to a temp file', async () => {
    const runner: InstagramToolRunner = {
      probe: vi.fn(async () => {
        throw new Error('probe should not be called during prepare');
      }),
      download: vi.fn(async (options: InstagramDownloadOptions) => {
        const target = options.outputTemplate.replace(
          '%(ext)s',
          options.audioOnly ? 'm4a' : 'mp4',
        );
        await fs.writeFile(target, 'fake-reel-bytes');
      }),
    };

    const provider = new InstagramDownloadProvider(10_000_000, runner);
    const prepared = await provider.prepareDownload(
      new URL('https://www.instagram.com/reel/DgosNuMK6SK/'),
      'instagram-video-716p',
    );

    expect(prepared.filename).toBe('instagram-DgosNuMK6SK-716p.mp4');
    expect(prepared.mimeType).toBe('video/mp4');
    expect(prepared.fileSizeBytes).toBe(Buffer.byteLength('fake-reel-bytes'));
    expect(await fs.readFile(prepared.tempFilePath!, 'utf8')).toBe('fake-reel-bytes');
    expect(runner.download).toHaveBeenCalledWith(
      expect.objectContaining({
        selector: 'bv*+ba/b',
        sort: 'res:716',
        audioOnly: false,
      }),
    );

    await prepared.cleanup?.();
    await expect(fs.access(prepared.tempFilePath!)).rejects.toBeTruthy();
  });

  it('InstagramDownloadProvider rejects photo-only posts and bad URLs', async () => {
    const runner: InstagramToolRunner = {
      probe: vi.fn(async () => ({
        id: 'photo123',
        title: 'Photo post',
        formats: [
          { format_id: 'img', ext: 'jpg', vcodec: 'none', acodec: 'none' },
        ],
      })),
      download: vi.fn(async () => undefined),
    };
    const provider = new InstagramDownloadProvider(10_000_000, runner);

    await expect(
      provider.extractMetadata(
        new URL('https://www.instagram.com/p/Dphoto123/'),
        'req-ig-2',
      ),
    ).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND' });

    await expect(
      provider.extractMetadata(new URL('https://www.instagram.com/reel/x/'), 'req-ig-3'),
    ).rejects.toMatchObject({ code: 'INVALID_URL' });

    await expect(
      provider.prepareDownload(
        new URL('https://www.instagram.com/reel/DgosNuMK6SK/'),
        'instagram-unknown',
      ),
    ).rejects.toMatchObject({ code: 'FORMAT_NOT_FOUND' });
  });

  it('WikimediaProvider maps verified license and attribution', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            query: {
              pages: {
                '123': {
                  title: 'File:Example_Earth.jpg',
                  imageinfo: [
                    {
                      url: 'https://upload.wikimedia.org/wikipedia/commons/e/e0/Example_Earth.jpg',
                      size: 204800,
                      width: 1200,
                      height: 800,
                      mime: 'image/jpeg',
                      extmetadata: {
                        LicenseShortName: { value: 'CC BY-SA 4.0' },
                        LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' },
                        Artist: { value: '<a href="#">NASA</a>' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const provider = new WikimediaProvider(validator, 10_000_000);
    const meta = await provider.extractMetadata(
      new URL('https://commons.wikimedia.org/wiki/File:Example_Earth.jpg'),
      'req-2',
    );

    expect(meta.platform).toBe('wikimedia');
    expect(meta.downloadable).toBe(true);
    expect(meta.license?.status).toBe('verified');
    expect(meta.license?.name).toBe('CC BY-SA 4.0');
    expect(meta.license?.attribution).toBe('NASA');
  });

  it('InternetArchiveProvider blocks access-restricted items', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            metadata: {
              identifier: 'restricted-book',
              'access-restricted-item': 'true',
            },
            files: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const provider = new InternetArchiveProvider(validator, 10_000_000);
    await expect(
      provider.extractMetadata(new URL('https://archive.org/details/restricted-book'), 'req-3'),
    ).rejects.toMatchObject({ code: 'LICENSE_RESTRICTED' });
  });

  it('PexelsProvider extracts video metadata and verified Pexels License', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: 5555,
            width: 1920,
            height: 1080,
            duration: 15,
            image: 'https://images.pexels.com/videos/5555/thumb.jpg',
            user: { name: 'Jane Creator' },
            video_files: [
              {
                id: 1,
                quality: 'hd',
                file_type: 'video/mp4',
                width: 1920,
                height: 1080,
                link: 'https://player.vimeo.com/external/5555.hd.mp4',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const provider = new PexelsProvider(validator, 10_000_000, 'test-pexels-key');
    const meta = await provider.extractMetadata(
      new URL('https://www.pexels.com/video/ocean-waves-5555/'),
      'req-4',
    );

    expect(meta.platform).toBe('pexels');
    expect(meta.downloadable).toBe(true);
    expect(meta.license?.name).toBe('Pexels License');
    expect(meta.formats[0]?.height).toBe(1080);
  });

  it('TemporaryAssetManager expires assets and invokes cleanup', async () => {
    const manager = new TemporaryAssetManager({
      ttlSeconds: 1,
      maxFileSizeBytes: 10_000,
      maxTotalStorageBytes: 50_000,
    });

    const cleanup = vi.fn(async () => undefined);
    const asset = manager.register({
      filename: 'clip.mp4',
      mimeType: 'video/mp4',
      fileSizeBytes: 128,
      buffer: Buffer.alloc(128, 1),
      cleanup,
    });

    // Force expiry
    asset.expiresAtMs = Date.now() - 10;
    await expect(manager.consume(asset.assetId)).rejects.toMatchObject({
      code: 'DOWNLOAD_EXPIRED',
    });
    expect(cleanup).toHaveBeenCalledTimes(1);
    await manager.dispose();
  });
});
