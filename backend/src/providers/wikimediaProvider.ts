import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { LicenseInfo, MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { UrlValidator } from '../services/urlValidator.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

function stripHtmlTags(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/<[^>]*>/g, '').trim();
  return cleaned || undefined;
}

function parseWikimediaLicense(extmetadata?: Record<string, { value?: string }>): LicenseInfo {
  const shortName = stripHtmlTags(extmetadata?.['LicenseShortName']?.value);
  const licenseUrl = stripHtmlTags(extmetadata?.['LicenseUrl']?.value);
  const artist = stripHtmlTags(extmetadata?.['Artist']?.value);

  if (!shortName) {
    return {
      status: 'unknown',
      name: 'Unknown License — Verify Before Reuse',
      attribution: artist,
    };
  }

  const lower = shortName.toLowerCase();
  const isPdOrCc =
    lower.includes('cc') ||
    lower.includes('public domain') ||
    lower.includes('pd') ||
    lower.includes('cc0');

  return {
    status: isPdOrCc ? 'verified' : 'unknown',
    name: shortName,
    url: licenseUrl && /^https?:\/\//i.test(licenseUrl) ? licenseUrl : undefined,
    attribution: artist,
    commercialUse: !lower.includes('-nc'),
    modificationsAllowed: !lower.includes('-nd'),
  };
}

export class WikimediaProvider implements MediaProvider {
  public readonly id = 'wikimedia-provider';
  public readonly name = 'Wikimedia Commons Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['wikimedia'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  constructor(
    private readonly urlValidator: UrlValidator,
    private readonly maxFileSizeBytes: number,
  ) {}

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'wikimedia';
  }

  private extractFileTitle(url: URL): string {
    const decodedPath = decodeURIComponent(url.pathname);
    const wikiMatch = /\/wiki\/(File:.+)$/i.exec(decodedPath);
    if (wikiMatch?.[1]) return wikiMatch[1];

    const titleParam = url.searchParams.get('title');
    if (titleParam && /^File:/i.test(titleParam)) return titleParam;

    throw new AppError(
      'INVALID_URL',
      'Wikimedia Commons URL must point to a /wiki/File:... page.',
      400,
    );
  }

  private async fetchImageInfo(url: URL, signal?: AbortSignal) {
    const title = this.extractFileTitle(url);
    const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('titles', title);
    apiUrl.searchParams.set('prop', 'imageinfo');
    apiUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata|mediatype');
    apiUrl.searchParams.set('format', 'json');

    const { response } = await this.urlValidator.safeFetch(apiUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'SaveVideo/2.0' },
      signal,
    });

    if (!response.ok) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        `Wikimedia Commons API returned status ${response.status}.`,
        502,
        response.status >= 500,
      );
    }

    const data = (await response.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            missing?: string;
            title?: string;
            imageinfo?: Array<{
              url?: string;
              size?: number;
              width?: number;
              height?: number;
              mime?: string;
              mediatype?: string;
              extmetadata?: Record<string, { value?: string }>;
            }>;
          }
        >;
      };
    };

    const pages = data.query?.pages ? Object.values(data.query.pages) : [];
    const page = pages[0];
    if (!page || page.missing !== undefined || !page.imageinfo?.[0]?.url) {
      throw new AppError('MEDIA_NOT_FOUND', 'File not found on Wikimedia Commons.', 404);
    }

    return { title: page.title ?? title, info: page.imageinfo[0] };
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const { title, info } = await this.fetchImageInfo(url, signal);
    const mimeType = info.mime ?? 'application/octet-stream';
    const ext = path.posix.extname(new URL(info.url!).pathname).replace('.', '') || 'bin';
    const license = parseWikimediaLicense(info.extmetadata);
    const mediaType = mimeType.startsWith('video/')
      ? 'video'
      : mimeType.startsWith('audio/')
        ? 'audio'
        : mimeType.startsWith('image/')
          ? 'image'
          : 'unknown';

    const withinLimit = info.size === undefined || info.size <= this.maxFileSizeBytes;

    return {
      requestId,
      normalizedUrl: url.toString(),
      platform: 'wikimedia',
      providerId: this.id,
      isDemo: false,
      mediaType,
      downloadable: withinLimit,
      availabilityNote: withinLimit
        ? undefined
        : 'Original file exceeds the server maximum download size limit.',
      title: title.replace(/^File:/i, ''),
      description: stripHtmlTags(info.extmetadata?.['ImageDescription']?.value),
      author: license.attribution,
      thumbnailUrl: mediaType === 'image' ? info.url : undefined,
      license,
      formats: [
        {
          id: 'wikimedia-original',
          label: `Original ${ext.toUpperCase()}`,
          quality: info.width && info.height ? `${info.width}×${info.height}` : 'Original',
          container: ext,
          mimeType,
          hasVideo: mediaType === 'video',
          hasAudio: mediaType === 'video' || mediaType === 'audio',
          downloadable: withinLimit,
          fileSizeBytes: info.size,
          width: info.width,
          height: info.height,
        },
      ],
      extractedAt: new Date().toISOString(),
    };
  }

  public async prepareDownload(
    url: URL,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
  ): Promise<PreparedDownloadStream> {
    if (formatId !== 'wikimedia-original') {
      throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
    }

    const { title, info } = await this.fetchImageInfo(url, signal);
    if (info.size !== undefined && info.size > this.maxFileSizeBytes) {
      throw new AppError('FILE_TOO_LARGE', 'Wikimedia file exceeds server size limit.', 413);
    }

    const { response, finalUrl } = await this.urlValidator.safeFetch(info.url!, {
      method: 'GET',
      headers: { 'User-Agent': 'SaveVideo/2.0' },
      signal,
    });

    if (!response.ok || !response.body) {
      throw new AppError('UPSTREAM_ERROR', 'Failed to stream file from Wikimedia Commons.', 502, true);
    }

    const ext = path.posix.extname(finalUrl.pathname).replace('.', '') || 'bin';
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-'));
    const tempFilePath = path.join(tempDir, `${crypto.randomUUID()}.${ext}`);
    const cleanup = async () => {
      await fs.rm(tempDir, { recursive: true, force: true });
    };

    try {
      let totalBytes = 0;
      const writer = createWriteStream(tempFilePath);
      const reader = response.body.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > this.maxFileSizeBytes) {
            await reader.cancel();
            writer.destroy();
            throw new AppError('FILE_TOO_LARGE', 'File exceeds maximum allowed size.', 413);
          }
          await new Promise<void>((resolve, reject) => {
            writer.write(value, (err) => (err ? reject(err) : resolve()));
          });
        }
      }
      await new Promise<void>((resolve, reject) => {
        writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });

      const baseName = customFilename ?? title.replace(/^File:/i, '');
      const filename = sanitizeFilename(
        baseName.endsWith(`.${ext}`) ? baseName : `${baseName}.${ext}`,
        ext,
      );

      return {
        filename,
        mimeType: info.mime ?? 'application/octet-stream',
        fileSizeBytes: totalBytes,
        tempFilePath,
        cleanup,
      };
    } catch (error) {
      await cleanup();
      throw error;
    }
  }
}
