import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { LicenseInfo, MediaFormat, MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { UrlValidator } from '../services/urlValidator.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

interface ArchiveFileEntry {
  name: string;
  format?: string;
  size?: string;
  length?: string;
  private?: string;
}

interface ArchiveMetadataResponse {
  metadata?: {
    identifier?: string;
    title?: string | string[];
    creator?: string | string[];
    description?: string | string[];
    licenseurl?: string;
    rights?: string;
    'access-restricted-item'?: string;
    mediatype?: string;
  };
  files?: ArchiveFileEntry[];
}

function firstString(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

const ARCHIVE_MEDIA_EXTENSIONS = new Map<string, { mime: string; hasVideo: boolean; hasAudio: boolean }>([
  ['.mp4', { mime: 'video/mp4', hasVideo: true, hasAudio: true }],
  ['.webm', { mime: 'video/webm', hasVideo: true, hasAudio: true }],
  ['.mp3', { mime: 'audio/mpeg', hasVideo: false, hasAudio: true }],
  ['.ogg', { mime: 'audio/ogg', hasVideo: false, hasAudio: true }],
  ['.wav', { mime: 'audio/wav', hasVideo: false, hasAudio: true }],
  ['.jpg', { mime: 'image/jpeg', hasVideo: false, hasAudio: false }],
  ['.png', { mime: 'image/png', hasVideo: false, hasAudio: false }],
]);

export class InternetArchiveProvider implements MediaProvider {
  public readonly id = 'internet-archive-provider';
  public readonly name = 'Internet Archive Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['internet-archive'];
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
    return platform === 'internet-archive';
  }

  private extractIdentifier(url: URL): string {
    const match = /^\/details\/([^/?#]+)/i.exec(url.pathname);
    if (!match?.[1]) {
      throw new AppError(
        'INVALID_URL',
        'Internet Archive URL must follow https://archive.org/details/{identifier}.',
        400,
      );
    }
    return decodeURIComponent(match[1]);
  }

  private async fetchItemMetadata(identifier: string, signal?: AbortSignal) {
    const apiUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;
    const { response } = await this.urlValidator.safeFetch(apiUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        `Internet Archive metadata API returned status ${response.status}.`,
        502,
        response.status >= 500,
      );
    }

    const data = (await response.json()) as ArchiveMetadataResponse;
    if (!data.metadata || !data.files) {
      throw new AppError('MEDIA_NOT_FOUND', `Item "${identifier}" not found on Internet Archive.`, 404);
    }

    if (data.metadata['access-restricted-item'] === 'true') {
      throw new AppError(
        'LICENSE_RESTRICTED',
        'This Internet Archive item is access-restricted (e.g., controlled lending) and cannot be downloaded.',
        403,
      );
    }

    return data;
  }

  private buildFormats(files: ArchiveFileEntry[]): Array<{ format: MediaFormat; fileName: string }> {
    const results: Array<{ format: MediaFormat; fileName: string }> = [];
    for (const file of files) {
      if (file.private === 'true') continue;
      const ext = path.posix.extname(file.name).toLowerCase();
      const info = ARCHIVE_MEDIA_EXTENSIONS.get(ext);
      if (!info) continue;

      const parsedSize = file.size ? Number.parseInt(file.size, 10) : undefined;
      const sizeBytes = parsedSize !== undefined && Number.isFinite(parsedSize) ? parsedSize : undefined;
      const withinLimit = sizeBytes === undefined || sizeBytes <= this.maxFileSizeBytes;

      results.push({
        fileName: file.name,
        format: {
          id: `ia-${results.length + 1}`,
          label: `${file.format ?? ext.slice(1).toUpperCase()} — ${path.posix.basename(file.name)}`,
          quality: ext.slice(1).toUpperCase(),
          container: ext.slice(1),
          mimeType: info.mime,
          hasVideo: info.hasVideo,
          hasAudio: info.hasAudio,
          downloadable: withinLimit,
          fileSizeBytes: sizeBytes,
          note: withinLimit ? undefined : 'Exceeds server max file size limit.',
        },
      });
      if (results.length >= 8) break;
    }
    return results;
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const identifier = this.extractIdentifier(url);
    const data = await this.fetchItemMetadata(identifier, signal);
    const mapped = this.buildFormats(data.files ?? []);

    if (mapped.length === 0) {
      throw new AppError(
        'MEDIA_NOT_FOUND',
        'No supported public media files found in this Internet Archive item.',
        404,
      );
    }

    const licenseUrl = data.metadata?.licenseurl;
    const license: LicenseInfo = licenseUrl
      ? {
          status: 'verified',
          name: data.metadata?.rights ?? 'Creative Commons / Public License',
          url: /^https?:\/\//i.test(licenseUrl) ? licenseUrl : undefined,
          attribution: firstString(data.metadata?.creator),
        }
      : {
          status: 'unknown',
          name: data.metadata?.rights ?? 'Unknown License — Check Item Rights',
          attribution: firstString(data.metadata?.creator),
        };

    return {
      requestId,
      normalizedUrl: url.toString(),
      platform: 'internet-archive',
      providerId: this.id,
      isDemo: false,
      mediaType: data.metadata?.mediatype === 'audio' ? 'audio' : 'video',
      downloadable: mapped.some((m) => m.format.downloadable),
      title: firstString(data.metadata?.title) ?? identifier,
      description: firstString(data.metadata?.description),
      author: firstString(data.metadata?.creator),
      thumbnailUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      license,
      formats: mapped.map((m) => m.format),
      extractedAt: new Date().toISOString(),
    };
  }

  public async prepareDownload(
    url: URL,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
  ): Promise<PreparedDownloadStream> {
    const identifier = this.extractIdentifier(url);
    const data = await this.fetchItemMetadata(identifier, signal);
    const mapped = this.buildFormats(data.files ?? []);
    const selected = mapped.find((m) => m.format.id === formatId);

    if (!selected) {
      throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
    }
    if (!selected.format.downloadable) {
      throw new AppError('FILE_TOO_LARGE', 'Selected file exceeds maximum server size limit.', 413);
    }

    const fileUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${selected.fileName
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;

    const { response } = await this.urlValidator.safeFetch(fileUrl, { method: 'GET', signal });
    if (!response.ok || !response.body) {
      throw new AppError('UPSTREAM_ERROR', 'Failed to stream file from Internet Archive.', 502, true);
    }

    const ext = selected.format.container;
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

      const defaultName = path.posix.basename(selected.fileName);
      const filename = customFilename
        ? sanitizeFilename(customFilename.endsWith(`.${ext}`) ? customFilename : `${customFilename}.${ext}`, ext)
        : sanitizeFilename(defaultName, ext);

      return {
        filename,
        mimeType: selected.format.mimeType,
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
