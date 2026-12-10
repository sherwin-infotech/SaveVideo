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
import type { MediaProvider, DownloadProgress, PreparedDownloadStream } from './types.js';
import {
  collectProducedFile,
  estimateAudioSize,
  estimateVideoSize,
  hasVideo,
  sizeLimitNote as buildSizeLimitNote,
} from './ytDlpMedia.js';
import {
  YtDlpRunner,
  isYtDlpAvailable,
  type YtDlpDownloadOptions,
  type YtDlpFormat,
  type YtDlpInfo,
  type YtDlpToolRunner,
} from './ytDlpRunner.js';

export type { YtDlpFormat, YtDlpInfo } from './ytDlpRunner.js';
export type YouTubeDownloadOptions = YtDlpDownloadOptions;
export type YouTubeToolRunner = YtDlpToolRunner;

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const AUDIO_FORMAT_ID = 'youtube-audio-m4a';
const BEST_FORMAT_ID = 'youtube-best';
const QUALITY_FORMAT_ID_REGEX = /^youtube-video-(\d{2,4})p$/;

function extractVideoId(url: URL): string {
  const host = url.hostname.toLowerCase();
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    candidate = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (url.pathname.startsWith('/shorts/')) {
    candidate = url.pathname.split('/')[2] ?? null;
  } else if (url.pathname.startsWith('/embed/')) {
    candidate = url.pathname.split('/')[2] ?? null;
  } else if (url.pathname.startsWith('/live/')) {
    candidate = url.pathname.split('/')[2] ?? null;
  } else {
    candidate = url.searchParams.get('v');
  }

  if (!candidate || !VIDEO_ID_REGEX.test(candidate)) {
    throw new AppError(
      'INVALID_URL',
      'Could not extract a valid 11-character YouTube video ID.',
      400,
    );
  }

  return candidate;
}

function selectQualityHeights(formats: YtDlpFormat[]): number[] {
  const available = Array.from(
    new Set(
      formats
        .filter(hasVideo)
        .map((format) => format.height)
        .filter((height): height is number => typeof height === 'number' && height > 0),
    ),
  ).sort((a, b) => b - a);

  if (available.length === 0) return [];

  const preferred = [available[0]!, 1080, 720, 480, 360];
  const chosen: number[] = [];
  for (const height of preferred) {
    if (height > available[0]!) continue;
    const match = available.find((candidate) => candidate <= height && candidate >= height - 60);
    if (match !== undefined && !chosen.includes(match)) {
      chosen.push(match);
    }
    if (chosen.length >= 4) break;
  }

  if (chosen.length === 0) {
    chosen.push(available[0]!);
  }
  return chosen.sort((a, b) => b - a);
}

interface FormatProfile {
  selector: string;
  audioOnly: boolean;
  quality: string;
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
    const height = Number.parseInt(qualityMatch[1], 10);
    return {
      selector: `bv*[height<=${height}]+ba/b[height<=${height}]/b`,
      audioOnly: false,
      quality: `${height}p`,
    };
  }

  throw new AppError(
    'FORMAT_NOT_FOUND',
    `Format "${formatId}" is not available for this YouTube video.`,
    400,
  );
}

export class YouTubeDownloadProvider implements MediaProvider {
  public readonly id = 'youtube-download-provider';
  public readonly name = 'YouTube Download Provider (yt-dlp)';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['youtube'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  constructor(
    private readonly maxFileSizeBytes: number,
    private readonly runner: YouTubeToolRunner = new YtDlpRunner(),
  ) {}

  public isConfigured(): boolean {
    return isYtDlpAvailable();
  }

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'youtube';
  }

  public extractVideoId(url: URL): string {
    return extractVideoId(url);
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const videoId = extractVideoId(url);
    const info = await this.runner.probe(
      `https://www.youtube.com/watch?v=${videoId}`,
      signal,
    );
    const formats = info.formats ?? [];
    const durationSeconds =
      typeof info.duration === 'number' && info.duration > 0 ? info.duration : undefined;
    const sizeLimitNote = (size?: number): string | undefined =>
      buildSizeLimitNote(this.maxFileSizeBytes, size);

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
          sizeLimitNote(bestSize),
        ]
          .filter(Boolean)
          .join(' '),
      },
    ];

    for (const height of selectQualityHeights(formats)) {
      const estimatedSize = estimateVideoSize(formats, height, durationSeconds);
      const limitNote = sizeLimitNote(estimatedSize);
      const format: MediaFormat = {
        id: `youtube-video-${height}p`,
        label: `MP4 — ${height}p`,
        quality: `${height}p`,
        container: 'mp4',
        mimeType: 'video/mp4',
        hasVideo: true,
        hasAudio: true,
        downloadable: true,
      };
      if (estimatedSize !== undefined) {
        format.fileSizeBytes = estimatedSize;
      }
      if (limitNote) {
        format.note = limitNote;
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
      const limitNote = sizeLimitNote(audioSize);
      if (limitNote) {
        audioFormat.note = `${audioFormat.note} ${limitNote}`;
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

    const metadata: MediaMetadata = {
      requestId,
      normalizedUrl: `https://www.youtube.com/watch?v=${info.id || videoId}`,
      platform: 'youtube',
      providerId: this.id,
      isDemo: false,
      mediaType: 'video',
      downloadable: true,
      availabilityNote:
        'Downloaded with yt-dlp. Only download content you own or are otherwise authorized to save.',
      title: info.title?.trim() || `YouTube Video (${videoId})`,
      author,
      durationSeconds,
      formats: mediaFormats,
      extractedAt: new Date().toISOString(),
    };

    if (info.description) {
      metadata.description = info.description.slice(0, 300);
    }
    if (thumbnailUrl) {
      metadata.thumbnailUrl = thumbnailUrl;
    }
    if (author) {
      metadata.license = {
        status: 'unknown',
        name: 'Standard YouTube License',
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
    const videoId = extractVideoId(url);
    const profile = resolveFormatProfile(formatId);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-youtube-'));
    const outputTemplate = path.join(tempDir, 'media.%(ext)s');
    const cleanup = async () => {
      await fs.rm(tempDir, { recursive: true, force: true });
    };

    try {
      await this.runner.download({
        url: `https://www.youtube.com/watch?v=${videoId}`,
        selector: profile.selector,
        outputTemplate,
        audioOnly: profile.audioOnly,
        maxFileSizeBytes: this.maxFileSizeBytes,
        signal,
        onProgress,
      });

      const file = await collectProducedFile(tempDir, this.maxFileSizeBytes, {
        fallbackName: (extension) =>
          `youtube-${videoId}-${profile.quality}.${extension}`,
        platformLabel: 'YouTube',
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
