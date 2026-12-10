import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { MediaFormat, MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { UrlValidator } from '../services/urlValidator.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

interface PexelsVideoResponse {
  id: number;
  width: number;
  height: number;
  duration: number;
  image?: string;
  url?: string;
  user?: { name?: string };
  video_files?: Array<{
    id: number;
    quality?: string;
    file_type?: string;
    width?: number;
    height?: number;
    link?: string;
  }>;
}

interface PexelsPhotoResponse {
  id: number;
  width: number;
  height: number;
  alt?: string;
  photographer?: string;
  src?: Record<string, string>;
}

export class PexelsProvider implements MediaProvider {
  public readonly id = 'pexels-provider';
  public readonly name = 'Pexels Open-License Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['pexels'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: true,
    batchInspection: true,
  };

  constructor(
    private readonly urlValidator: UrlValidator,
    private readonly maxFileSizeBytes: number,
    private readonly apiKey?: string,
  ) {}

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'pexels';
  }

  private parsePexelsTarget(url: URL): { kind: 'video' | 'photo'; id: string } {
    const videoMatch = /\/video\/[^/]*-(\d+)\/?$/i.exec(url.pathname) ?? /\/video\/(\d+)\/?$/i.exec(url.pathname);
    if (videoMatch?.[1]) {
      return { kind: 'video', id: videoMatch[1] };
    }
    const photoMatch = /\/photo\/[^/]*-(\d+)\/?$/i.exec(url.pathname) ?? /\/photo\/(\d+)\/?$/i.exec(url.pathname);
    if (photoMatch?.[1]) {
      return { kind: 'photo', id: photoMatch[1] };
    }
    throw new AppError(
      'INVALID_URL',
      'Pexels URL must point to a /video/...-{id}/ or /photo/...-{id}/ page.',
      400,
    );
  }

  private requireApiKey(): string {
    if (!this.isConfigured()) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        'Pexels provider requires PEXELS_API_KEY to be configured on the backend.',
        503,
      );
    }
    return this.apiKey!.trim();
  }

  private async fetchVideo(id: string, signal?: AbortSignal): Promise<PexelsVideoResponse> {
    const apiKey = this.requireApiKey();
    const { response } = await this.urlValidator.guard.safeFetch(
      `https://api.pexels.com/videos/videos/${id}`,
      {
        method: 'GET',
        headers: { Authorization: apiKey, Accept: 'application/json' },
        preserveAuthOnSameOrigin: true,
        signal,
      },
    );

    if (response.status === 404) {
      throw new AppError('MEDIA_NOT_FOUND', 'Video not found on Pexels.', 404);
    }
    if (response.status === 429) {
      throw new AppError('RATE_LIMITED', 'Pexels API rate limit exceeded.', 429, true);
    }
    if (!response.ok) {
      throw new AppError('PROVIDER_UNAVAILABLE', `Pexels API returned status ${response.status}.`, 502, true);
    }

    return (await response.json()) as PexelsVideoResponse;
  }

  private async fetchPhoto(id: string, signal?: AbortSignal): Promise<PexelsPhotoResponse> {
    const apiKey = this.requireApiKey();
    const { response } = await this.urlValidator.guard.safeFetch(
      `https://api.pexels.com/v1/photos/${id}`,
      {
        method: 'GET',
        headers: { Authorization: apiKey, Accept: 'application/json' },
        preserveAuthOnSameOrigin: true,
        signal,
      },
    );

    if (response.status === 404) {
      throw new AppError('MEDIA_NOT_FOUND', 'Photo not found on Pexels.', 404);
    }
    if (response.status === 429) {
      throw new AppError('RATE_LIMITED', 'Pexels API rate limit exceeded.', 429, true);
    }
    if (!response.ok) {
      throw new AppError('PROVIDER_UNAVAILABLE', `Pexels API returned status ${response.status}.`, 502, true);
    }

    return (await response.json()) as PexelsPhotoResponse;
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const target = this.parsePexelsTarget(url);

    if (target.kind === 'video') {
      const video = await this.fetchVideo(target.id, signal);
      const formats: MediaFormat[] = (video.video_files ?? [])
        .filter((vf) => Boolean(vf.link))
        .map((vf) => ({
          id: `pexels-video-${vf.id}`,
          label: `MP4 Video — ${vf.quality?.toUpperCase() ?? 'HD'} (${vf.width ?? '?'}×${vf.height ?? '?'})`,
          quality: vf.height ? `${vf.height}p` : (vf.quality ?? 'HD'),
          container: 'mp4',
          mimeType: vf.file_type ?? 'video/mp4',
          hasVideo: true,
          hasAudio: true,
          downloadable: true,
          width: vf.width,
          height: vf.height,
        }));

      if (formats.length === 0) {
        throw new AppError('MEDIA_NOT_FOUND', 'No video streams returned by Pexels API.', 404);
      }

      return {
        requestId,
        normalizedUrl: url.toString(),
        platform: 'pexels',
        providerId: this.id,
        isDemo: false,
        mediaType: 'video',
        downloadable: true,
        title: `Pexels Video #${video.id}`,
        author: video.user?.name,
        durationSeconds: video.duration,
        thumbnailUrl: video.image,
        license: {
          status: 'verified',
          name: 'Pexels License',
          url: 'https://www.pexels.com/license/',
          attribution: video.user?.name ? `Video by ${video.user.name} on Pexels` : 'Pexels Creator',
          commercialUse: true,
          modificationsAllowed: true,
        },
        formats,
        extractedAt: new Date().toISOString(),
      };
    }

    const photo = await this.fetchPhoto(target.id, signal);
    const originalUrl = photo.src?.['original'] ?? photo.src?.['large2x'];
    if (!originalUrl) {
      throw new AppError('MEDIA_NOT_FOUND', 'No downloadable image URL returned by Pexels API.', 404);
    }

    return {
      requestId,
      normalizedUrl: url.toString(),
      platform: 'pexels',
      providerId: this.id,
      isDemo: false,
      mediaType: 'image',
      downloadable: true,
      title: photo.alt || `Pexels Photo #${photo.id}`,
      author: photo.photographer,
      thumbnailUrl: photo.src?.['medium'] ?? originalUrl,
      license: {
        status: 'verified',
        name: 'Pexels License',
        url: 'https://www.pexels.com/license/',
        attribution: photo.photographer ? `Photo by ${photo.photographer} on Pexels` : 'Pexels Creator',
        commercialUse: true,
        modificationsAllowed: true,
      },
      formats: [
        {
          id: 'pexels-photo-original',
          label: `Original JPEG (${photo.width}×${photo.height})`,
          quality: `${photo.width}×${photo.height}`,
          container: 'jpg',
          mimeType: 'image/jpeg',
          hasVideo: false,
          hasAudio: false,
          downloadable: true,
          width: photo.width,
          height: photo.height,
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
    const target = this.parsePexelsTarget(url);
    let downloadUrl: string | undefined;
    let mimeType = 'video/mp4';
    let ext = 'mp4';

    if (target.kind === 'video') {
      const video = await this.fetchVideo(target.id, signal);
      const match = (video.video_files ?? []).find((vf) => `pexels-video-${vf.id}` === formatId);
      if (!match?.link) {
        throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
      }
      downloadUrl = match.link;
      mimeType = match.file_type ?? 'video/mp4';
    } else {
      if (formatId !== 'pexels-photo-original') {
        throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
      }
      const photo = await this.fetchPhoto(target.id, signal);
      downloadUrl = photo.src?.['original'] ?? photo.src?.['large2x'];
      mimeType = 'image/jpeg';
      ext = 'jpg';
    }

    if (!downloadUrl) {
      throw new AppError('MEDIA_NOT_FOUND', 'Media download URL is unavailable.', 404);
    }

    const { response } = await this.urlValidator.safeFetch(downloadUrl, { method: 'GET', signal });
    if (!response.ok || !response.body) {
      throw new AppError('UPSTREAM_ERROR', 'Failed to stream media from Pexels CDN.', 502, true);
    }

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

      const baseName = customFilename ?? `pexels-${target.kind}-${target.id}`;
      const filename = sanitizeFilename(
        baseName.endsWith(`.${ext}`) ? baseName : `${baseName}.${ext}`,
        ext,
      );

      return {
        filename,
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
