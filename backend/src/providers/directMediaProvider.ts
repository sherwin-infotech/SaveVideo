import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import { ManifestInspectionService } from '../services/manifestInspectionService.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { UrlValidator } from '../services/urlValidator.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

export const ALLOWED_MEDIA_MIME_TYPES = new Map<
  string,
  { container: string; hasVideo: boolean; hasAudio: boolean; mediaType: 'video' | 'audio' | 'image' }
>([
  ['video/mp4', { container: 'mp4', hasVideo: true, hasAudio: true, mediaType: 'video' }],
  ['video/webm', { container: 'webm', hasVideo: true, hasAudio: true, mediaType: 'video' }],
  ['video/quicktime', { container: 'mov', hasVideo: true, hasAudio: true, mediaType: 'video' }],
  ['audio/mpeg', { container: 'mp3', hasVideo: false, hasAudio: true, mediaType: 'audio' }],
  ['audio/mp4', { container: 'm4a', hasVideo: false, hasAudio: true, mediaType: 'audio' }],
  ['audio/wav', { container: 'wav', hasVideo: false, hasAudio: true, mediaType: 'audio' }],
  ['audio/ogg', { container: 'ogg', hasVideo: false, hasAudio: true, mediaType: 'audio' }],
  ['image/jpeg', { container: 'jpg', hasVideo: false, hasAudio: false, mediaType: 'image' }],
  ['image/png', { container: 'png', hasVideo: false, hasAudio: false, mediaType: 'image' }],
  ['image/gif', { container: 'gif', hasVideo: false, hasAudio: false, mediaType: 'image' }],
  ['image/webp', { container: 'webp', hasVideo: false, hasAudio: false, mediaType: 'image' }],
]);

function normalizeMimeType(contentTypeHeader: string | null): string {
  if (!contentTypeHeader) return '';
  return (contentTypeHeader.split(';')[0] ?? '').trim().toLowerCase();
}

function extractFilenameFromUrl(url: URL, fallbackExt: string): string {
  const base = path.posix.basename(url.pathname) || `media.${fallbackExt}`;
  return sanitizeFilename(base, fallbackExt);
}

export class DirectMediaProvider implements MediaProvider {
  public readonly id = 'direct-media-provider';
  public readonly name = 'Direct Media & Manifest Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['direct', 'hls', 'dash'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  private readonly urlValidator: UrlValidator;
  private readonly maxFileSizeBytes: number;
  private readonly manifestService: ManifestInspectionService;

  constructor(urlValidator: UrlValidator, maxFileSizeBytes: number) {
    this.urlValidator = urlValidator;
    this.maxFileSizeBytes = maxFileSizeBytes;
    this.manifestService = new ManifestInspectionService(urlValidator.guard);
  }

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'direct' || platform === 'hls' || platform === 'dash';
  }

  private async probeHeaders(
    url: URL,
    signal?: AbortSignal,
  ): Promise<{ mimeType: string; sizeBytes?: number; finalUrl: URL }> {
    let { response, finalUrl } = await this.urlValidator.safeFetch(url.toString(), {
      method: 'HEAD',
      signal,
    });

    if (response.status === 405 || response.status === 501) {
      ({ response, finalUrl } = await this.urlValidator.safeFetch(url.toString(), {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        signal,
      }));
    }

    if (!response.ok && response.status !== 206) {
      throw new AppError(
        'UPSTREAM_ERROR',
        `Remote media server returned status ${response.status}.`,
        502,
        response.status >= 500,
      );
    }

    const mimeType = normalizeMimeType(response.headers.get('content-type'));
    if (!ALLOWED_MEDIA_MIME_TYPES.has(mimeType)) {
      throw new AppError(
        'UNSUPPORTED_MIME_TYPE',
        `Unsupported or disallowed media MIME type: "${mimeType || 'unknown'}".`,
        415,
      );
    }

    const contentLengthRaw = response.headers.get('content-length');
    const parsedLength = contentLengthRaw ? Number.parseInt(contentLengthRaw, 10) : Number.NaN;
    const sizeBytes = Number.isFinite(parsedLength) && parsedLength >= 0 ? parsedLength : undefined;

    if (sizeBytes !== undefined && sizeBytes > this.maxFileSizeBytes) {
      throw new AppError(
        'FILE_TOO_LARGE',
        `Media file exceeds the maximum allowed size of ${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB.`,
        413,
      );
    }

    return { mimeType, sizeBytes, finalUrl };
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const pathname = url.pathname.toLowerCase();

    if (pathname.endsWith('.m3u8')) {
      const hls = await this.manifestService.inspectHls(url, signal);
      return {
        requestId,
        normalizedUrl: hls.finalUrl.toString(),
        platform: 'hls',
        providerId: this.id,
        isDemo: false,
        mediaType: 'manifest',
        downloadable: false,
        availabilityNote: hls.availabilityNote,
        title: extractFilenameFromUrl(hls.finalUrl, 'm3u8'),
        author: hls.finalUrl.hostname,
        durationSeconds: hls.durationSeconds,
        formats: hls.formats,
        extractedAt: new Date().toISOString(),
      };
    }

    if (pathname.endsWith('.mpd')) {
      const dash = await this.manifestService.inspectDash(url, signal);
      return {
        requestId,
        normalizedUrl: dash.finalUrl.toString(),
        platform: 'dash',
        providerId: this.id,
        isDemo: false,
        mediaType: 'manifest',
        downloadable: false,
        availabilityNote: dash.availabilityNote,
        title: extractFilenameFromUrl(dash.finalUrl, 'mpd'),
        author: dash.finalUrl.hostname,
        durationSeconds: dash.durationSeconds,
        formats: dash.formats,
        extractedAt: new Date().toISOString(),
      };
    }

    const { mimeType, sizeBytes, finalUrl } = await this.probeHeaders(url, signal);
    const info = ALLOWED_MEDIA_MIME_TYPES.get(mimeType)!;
    const filename = extractFilenameFromUrl(finalUrl, info.container);

    return {
      requestId,
      normalizedUrl: finalUrl.toString(),
      platform: 'direct',
      providerId: this.id,
      isDemo: false,
      mediaType: info.mediaType,
      downloadable: true,
      title: filename,
      author: finalUrl.hostname,
      thumbnailUrl: info.mediaType === 'image' ? finalUrl.toString() : undefined,
      formats: [
        {
          id: `direct-${info.container}`,
          label: `Original ${info.container.toUpperCase()}`,
          quality: 'Original',
          container: info.container,
          mimeType,
          hasVideo: info.hasVideo,
          hasAudio: info.hasAudio,
          downloadable: true,
          fileSizeBytes: sizeBytes,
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
    const pathname = url.pathname.toLowerCase();
    if (pathname.endsWith('.m3u8') || pathname.endsWith('.mpd')) {
      throw new AppError(
        'DOWNLOAD_NOT_AVAILABLE',
        'Segmented HLS/DASH manifests support inspection only. Provide a direct single-file media URL for download.',
        400,
      );
    }

    const { response, finalUrl } = await this.urlValidator.safeFetch(url.toString(), {
      method: 'GET',
      signal,
    });

    if (!response.ok) {
      throw new AppError(
        'UPSTREAM_ERROR',
        `Failed to fetch remote media (status ${response.status}).`,
        502,
        response.status >= 500,
      );
    }

    const mimeType = normalizeMimeType(response.headers.get('content-type'));
    const info = ALLOWED_MEDIA_MIME_TYPES.get(mimeType);
    if (!info) {
      throw new AppError(
        'UNSUPPORTED_MIME_TYPE',
        `Unsupported or disallowed media MIME type: "${mimeType || 'unknown'}".`,
        415,
      );
    }

    if (formatId !== `direct-${info.container}`) {
      throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
    }

    if (!response.body) {
      throw new AppError('UPSTREAM_ERROR', 'Remote server returned an empty response body.', 502, true);
    }

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-'));
    const tempFilePath = path.join(tempDir, `${crypto.randomUUID()}.${info.container}`);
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
            throw new AppError(
              'FILE_TOO_LARGE',
              `Media file exceeds the maximum allowed size of ${Math.round(this.maxFileSizeBytes / (1024 * 1024))} MB.`,
              413,
            );
          }
          await new Promise<void>((resolve, reject) => {
            writer.write(value, (err) => (err ? reject(err) : resolve()));
          });
        }
      }

      await new Promise<void>((resolve, reject) => {
        writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });

      const defaultName = extractFilenameFromUrl(finalUrl, info.container);
      const finalFilename = customFilename
        ? sanitizeFilename(
            customFilename.endsWith(`.${info.container}`)
              ? customFilename
              : `${customFilename}.${info.container}`,
            info.container,
          )
        : defaultName;

      return {
        filename: finalFilename,
        mimeType,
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
