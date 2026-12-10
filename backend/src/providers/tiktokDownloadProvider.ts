import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '../errors/appError.js';
import type {
  MediaFormat,
  MediaMetadata,
  PlatformId,
  ProviderCapabilities,
} from '../schemas/media.js';
import type { DownloadProgress, MediaProvider, PreparedDownloadStream } from './types.js';
import {
  collectProducedFile,
  estimateAudioSize,
  estimateVideoSize,
  hasVideo,
  sizeLimitNote,
} from './ytDlpMedia.js';
import {
  YtDlpRunner,
  isYtDlpAvailable,
  type YtDlpDownloadOptions,
  type YtDlpFormat,
  type YtDlpToolRunner,
} from './ytDlpRunner.js';

export type TikTokDownloadOptions = YtDlpDownloadOptions;
export type TikTokToolRunner = YtDlpToolRunner;

const POST_ID_REGEX = /^[A-Za-z0-9_-]{3,64}$/;
const BEST_FORMAT_ID = 'tiktok-best';
const AUDIO_FORMAT_ID = 'tiktok-audio-m4a';
const QUALITY_FORMAT_ID_REGEX = /^tiktok-video-(\d{2,4})p$/;

interface FormatProfile {
  selector: string;
  audioOnly: boolean;
  quality: string;
  sort?: string;
}

function isTikTokHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com') ||
    host === 'tiktokv.com' ||
    host.endsWith('.tiktokv.com')
  );
}

/**
 * TikTok links come in two shapes: full post URLs (/@user/video/<id>) and short
 * share links (vm.tiktok.com/<code>). yt-dlp resolves both, so we only need a
 * stable token for filenames and error messages.
 */
function extractPostId(url: URL): string {
  if (!isTikTokHost(url.hostname)) {
    throw new AppError('INVALID_URL', 'This is not a TikTok URL.', 400);
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const videoIndex = segments.indexOf('video');
  const candidate =
    videoIndex >= 0 ? segments[videoIndex + 1] : segments[segments.length - 1];

  if (!candidate || !POST_ID_REGEX.test(candidate)) {
    throw new AppError(
      'INVALID_URL',
      'Could not extract a valid TikTok video ID from this URL.',
      400,
    );
  }

  return candidate;
}

function shortSide(format: YtDlpFormat): number | undefined {
  if (format.width && format.height) {
    return Math.min(format.width, format.height);
  }
  return format.height;
}

function selectQualitySides(formats: YtDlpFormat[]): number[] {
  const available = Array.from(
    new Set(
      formats
        .filter(hasVideo)
        .map(shortSide)
        .filter((side): side is number => typeof side === 'number' && side > 0),
    ),
  ).sort((a, b) => b - a);

  if (available.length === 0) return [];

  const preferred = [available[0]!, 1080, 720, 540, 480, 360];
  const chosen: number[] = [];
  for (const side of preferred) {
    if (side >= available[0]!) continue;
    const match = available.find((candidate) => candidate <= side && candidate >= side - 60);
    if (match !== undefined && !chosen.includes(match)) {
      chosen.push(match);
    }
    if (chosen.length >= 3) break;
  }

  return chosen.sort((a, b) => b - a);
}

function estimateForSide(
  formats: YtDlpFormat[],
  side: number,
  durationSeconds?: number,
): number | undefined {
  const eligible = formats.filter(
    (format) => hasVideo(format) && (shortSide(format) ?? 0) <= side,
  );
  if (eligible.length === 0) return undefined;

  const maxLongSide = Math.max(...eligible.map((format) => format.height ?? 0));
  return estimateVideoSize(eligible, maxLongSide, durationSeconds);
}

function resolveFormatProfile(formatId: string): FormatProfile {
  if (formatId === BEST_FORMAT_ID) {
    return { selector: 'bv*+ba/b', audioOnly: false, quality: 'best' };
  }

  if (formatId === AUDIO_FORMAT_ID) {
    return { selector: 'ba/b', audioOnly: true, quality: 'audio' };
  }

  const qualityMatch = QUALITY_FORMAT_ID_REGEX.exec(formatId);
  if (qualityMatch?.[1]) {
    const side = Number.parseInt(qualityMatch[1], 10);
    return {
      selector: 'bv*+ba/b',
      sort: `res:${side}`,
      audioOnly: false,
      quality: `${side}p`,
    };
  }

  throw new AppError(
    'FORMAT_NOT_FOUND',
    `Format "${formatId}" is not available for this TikTok video.`,
    400,
  );
}

export class TikTokDownloadProvider implements MediaProvider {
  public readonly id = 'tiktok-download-provider';
  public readonly name = 'TikTok Download Provider (yt-dlp)';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['tiktok'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  constructor(
    private readonly maxFileSizeBytes: number,
    private readonly runner: TikTokToolRunner = new YtDlpRunner(),
  ) {}

  public isConfigured(): boolean {
    return isYtDlpAvailable();
  }

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'tiktok';
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const postId = extractPostId(url);
    const info = await this.runner.probe(url.toString(), signal);
    const formats = info.formats ?? [];

    if (!formats.some(hasVideo)) {
      throw new AppError(
        'MEDIA_NOT_FOUND',
        'This TikTok post does not contain a downloadable video. Photo slideshows are not supported.',
        404,
      );
    }

    const durationSeconds =
      typeof info.duration === 'number' && info.duration > 0 ? info.duration : undefined;
    const limitNote = (size?: number): string | undefined =>
      sizeLimitNote(this.maxFileSizeBytes, size);

    const bestSize = estimateVideoSize(formats, undefined, durationSeconds);
    const mediaFormats: MediaFormat[] = [
      {
        id: BEST_FORMAT_ID,
        label: 'MP4 — Best available quality',
        quality: 'Best',
        container: 'mp4',
        mimeType: 'video/mp4',
        hasVideo: true,
        hasAudio: true,
        downloadable: true,
        fileSizeBytes: bestSize,
        note: [
          'Merged with ffmpeg when separate video and audio streams are needed.',
          limitNote(bestSize),
        ]
          .filter(Boolean)
          .join(' '),
      },
    ];

    for (const side of selectQualitySides(formats)) {
      const estimatedSize = estimateForSide(formats, side, durationSeconds);
      const note = limitNote(estimatedSize);
      const format: MediaFormat = {
        id: `tiktok-video-${side}p`,
        label: `MP4 — ${side}p`,
        quality: `${side}p`,
        container: 'mp4',
        mimeType: 'video/mp4',
        hasVideo: true,
        hasAudio: true,
        downloadable: true,
      };
      if (estimatedSize !== undefined) {
        format.fileSizeBytes = estimatedSize;
      }
      if (note) {
        format.note = note;
      }
      mediaFormats.push(format);
    }

    const audioSize = estimateAudioSize(formats, durationSeconds);
    const audioFormat: MediaFormat = {
      id: AUDIO_FORMAT_ID,
      label: 'M4A — Audio only',
      quality: 'Audio',
      container: 'm4a',
      mimeType: 'audio/mp4',
      hasVideo: false,
      hasAudio: true,
      downloadable: true,
      note: 'Extracted with ffmpeg.',
    };
    if (audioSize !== undefined) {
      audioFormat.fileSizeBytes = audioSize;
      const note = limitNote(audioSize);
      if (note) {
        audioFormat.note = `${audioFormat.note} ${note}`;
      }
    }
    mediaFormats.push(audioFormat);

    const thumbnailUrl =
      info.thumbnail ??
      info.thumbnails
        ?.slice()
        .sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0))
        .find((thumb) => Boolean(thumb.url))?.url;

    const author = info.uploader ?? info.channel;
    const caption = info.description?.trim();
    const firstCaptionLine = caption
      ?.split('\n')
      .map((line) => line.trim())
      .find(Boolean);
    const title =
      firstCaptionLine?.slice(0, 120) || info.title?.trim() || `TikTok video ${postId}`;

    const metadata: MediaMetadata = {
      requestId,
      normalizedUrl: info.webpage_url ?? url.toString(),
      platform: 'tiktok',
      providerId: this.id,
      isDemo: false,
      mediaType: 'video',
      downloadable: true,
      availabilityNote:
        'Downloaded with yt-dlp. Only download content you own or are otherwise authorized to save.',
      title,
      author,
      durationSeconds,
      formats: mediaFormats,
      extractedAt: new Date().toISOString(),
    };

    if (caption) {
      metadata.description = caption.slice(0, 300);
    }
    if (thumbnailUrl) {
      metadata.thumbnailUrl = thumbnailUrl;
    }
    if (author) {
      metadata.license = {
        status: 'unknown',
        name: 'TikTok content',
        attribution: author,
      };
    }

    return metadata;
  }

  public async prepareDownload(
    url: URL,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
    onProgress?: (progress: DownloadProgress) => void,
  ): Promise<PreparedDownloadStream> {
    const postId = extractPostId(url);
    const profile = resolveFormatProfile(formatId);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-tiktok-'));
    const outputTemplate = path.join(tempDir, 'media.%(ext)s');
    const cleanup = async () => {
      await fs.rm(tempDir, { recursive: true, force: true });
    };

    try {
      await this.runner.download({
        url: url.toString(),
        selector: profile.selector,
        outputTemplate,
        audioOnly: profile.audioOnly,
        maxFileSizeBytes: this.maxFileSizeBytes,
        sort: profile.sort,
        signal,
        onProgress,
      });

      const file = await collectProducedFile(tempDir, this.maxFileSizeBytes, {
        fallbackName: (extension) => `tiktok-${postId}-${profile.quality}.${extension}`,
        platformLabel: 'TikTok',
        customFilename,
      });

      return {
        filename: file.filename,
        mimeType: file.mimeType,
        fileSizeBytes: file.fileSizeBytes,
        tempFilePath: file.tempFilePath,
        cleanup,
      };
    } catch (error) {
      await cleanup();
      throw error;
    }
  }
}
