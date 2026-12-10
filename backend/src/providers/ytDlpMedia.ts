import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../errors/appError.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { YtDlpFormat } from './ytDlpRunner.js';

export const MIME_BY_EXTENSION: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mov: 'video/quicktime',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
};

export function formatSize(
  format: YtDlpFormat,
  durationSeconds?: number,
): number | undefined {
  const known = format.filesize ?? format.filesize_approx;
  if (known !== undefined && known > 0) return known;

  const bitrateKbps = format.tbr ?? format.abr;
  if (
    bitrateKbps !== undefined &&
    bitrateKbps > 0 &&
    durationSeconds !== undefined &&
    durationSeconds > 0
  ) {
    return Math.round((bitrateKbps * 1000 * durationSeconds) / 8);
  }

  return undefined;
}

export function hasVideo(format: YtDlpFormat): boolean {
  return Boolean(format.vcodec && format.vcodec !== 'none');
}

export function hasAudio(format: YtDlpFormat): boolean {
  return Boolean(format.acodec && format.acodec !== 'none');
}

export function estimateAudioSize(
  formats: YtDlpFormat[],
  durationSeconds?: number,
): number | undefined {
  const audio = formats
    .filter((format) => hasAudio(format) && !hasVideo(format))
    .sort((a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0))[0];

  return audio ? formatSize(audio, durationSeconds) : undefined;
}

export function estimateVideoSize(
  formats: YtDlpFormat[],
  maxHeight?: number,
  durationSeconds?: number,
): number | undefined {
  const candidates = formats.filter(
    (format) =>
      hasVideo(format) &&
      (maxHeight === undefined || (format.height ?? 0) <= maxHeight),
  );
  if (candidates.length === 0) return undefined;

  candidates.sort(
    (a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0),
  );
  const video = candidates[0];

  const audioSize = estimateAudioSize(formats, durationSeconds);
  const videoSize = video ? formatSize(video, durationSeconds) : undefined;
  if (videoSize === undefined) return undefined;
  return videoSize + (audioSize ?? 0);
}

export function sizeLimitNote(
  maxFileSizeBytes: number,
  size?: number,
): string | undefined {
  if (size === undefined || size <= maxFileSizeBytes) return undefined;

  return `Estimated size exceeds the ${Math.round(
    maxFileSizeBytes / (1024 * 1024),
  )} MB limit.`;
}

/**
 * Pick the media file yt-dlp produced inside a temporary directory, enforce the
 * size cap, and derive its filename metadata.
 */
export async function collectProducedFile(
  tempDir: string,
  maxFileSizeBytes: number,
  options: {
    fallbackName: string | ((extension: string) => string);
    platformLabel: string;
    customFilename?: string;
  },
): Promise<{
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  tempFilePath: string;
  extension: string;
}> {
  const entries = await fs.readdir(tempDir);
  const produced = entries.find(
    (entry) =>
      !entry.endsWith('.part') &&
      !entry.endsWith('.ytdl') &&
      !entry.endsWith('.temp') &&
      !entry.startsWith('.'),
  );

  if (!produced) {
    throw new AppError(
      'UPSTREAM_ERROR',
      `${options.platformLabel} finished downloading but produced no media file.`,
      502,
      true,
    );
  }

  const filePath = path.join(tempDir, produced);
  const stat = await fs.stat(filePath);

  if (stat.size > maxFileSizeBytes) {
    throw new AppError(
      'FILE_TOO_LARGE',
      `This media exceeds the maximum allowed size of ${Math.round(
        maxFileSizeBytes / (1024 * 1024),
      )} MB.`,
      413,
    );
  }

  const extension = path.extname(produced).slice(1).toLowerCase() || 'mp4';
  const mimeType = MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
  const fallbackName =
    typeof options.fallbackName === 'function'
      ? options.fallbackName(extension)
      : options.fallbackName;
  const filename = options.customFilename
    ? sanitizeWithExtension(options.customFilename, extension)
    : sanitizeFilename(fallbackName, extension);

  return {
    filename,
    mimeType,
    fileSizeBytes: stat.size,
    tempFilePath: filePath,
    extension,
  };
}

function sanitizeWithExtension(customFilename: string, extension: string): string {
  return sanitizeFilename(
    customFilename.endsWith(`.${extension}`)
      ? customFilename
      : `${customFilename}.${extension}`,
    extension,
  );
}
