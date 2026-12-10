import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { MediaFormat, MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import { sanitizeFilename } from '../services/networkSecurityGuard.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

function createThumbnailDataUri(title: string, accent: string): string {
  const safeTitle = title.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0b1120"/>
        <stop offset="55%" stop-color="#1e293b"/>
        <stop offset="100%" stop-color="${accent}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    <circle cx="320" cy="155" r="42" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.35)" stroke-width="2"/>
    <polygon points="308,136 308,174 342,155" fill="#f8fafc"/>
    <text x="320" y="245" text-anchor="middle" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="20" font-weight="600">${safeTitle}</text>
    <text x="320" y="275" text-anchor="middle" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="13">SaveVideo Demo Preview</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

interface MockPreset {
  title: string;
  author: string;
  durationSeconds: number;
  accent: string;
  formats: MediaFormat[];
}

const VIDEO_PRESET: MockPreset = {
  title: 'Pacific Coast Aerial Timelapse (4K Master)',
  author: 'SaveVideo Studio Demos',
  durationSeconds: 148,
  accent: '#1d4ed8',
  formats: [
    {
      id: 'mp4-1080p',
      label: 'MP4 Video — 1080p Full HD',
      quality: '1080p',
      container: 'mp4',
      mimeType: 'video/mp4',
      hasVideo: true,
      hasAudio: true,
      downloadable: true,
      fileSizeBytes: 24_580_000,
      width: 1920,
      height: 1080,
      bitrateKbps: 4200,
    },
    {
      id: 'mp4-720p',
      label: 'MP4 Video — 720p HD',
      quality: '720p',
      container: 'mp4',
      mimeType: 'video/mp4',
      hasVideo: true,
      hasAudio: true,
      downloadable: true,
      fileSizeBytes: 12_140_000,
      width: 1280,
      height: 720,
      bitrateKbps: 2100,
    },
    {
      id: 'mp3-320',
      label: 'MP3 Audio — 320 kbps',
      quality: '320kbps',
      container: 'mp3',
      mimeType: 'audio/mpeg',
      hasVideo: false,
      hasAudio: true,
      downloadable: true,
      fileSizeBytes: 5_920_000,
      bitrateKbps: 320,
    },
  ],
};

const AUDIO_PRESET: MockPreset = {
  title: 'Midnight Synthwave Session (Royalty-Free)',
  author: 'SaveVideo Audio Lab',
  durationSeconds: 214,
  accent: '#6d28d9',
  formats: [
    {
      id: 'mp3-320',
      label: 'MP3 Audio — 320 kbps',
      quality: '320kbps',
      container: 'mp3',
      mimeType: 'audio/mpeg',
      hasVideo: false,
      hasAudio: true,
      downloadable: true,
      fileSizeBytes: 8_560_000,
      bitrateKbps: 320,
    },
    {
      id: 'm4a-256',
      label: 'M4A Audio — 256 kbps AAC',
      quality: '256kbps',
      container: 'm4a',
      mimeType: 'audio/mp4',
      hasVideo: false,
      hasAudio: true,
      downloadable: true,
      fileSizeBytes: 6_840_000,
      bitrateKbps: 256,
    },
  ],
};

// Minimal valid ftyp/moov header bytes for demo MP4/MP3 sample downloads
function buildDemoSamplePayload(format: MediaFormat): Buffer {
  if (format.container === 'mp3') {
    // ID3v2 header + silent MPEG frame padding
    const header = Buffer.from('49443303000000000000', 'hex');
    const frame = Buffer.alloc(1024, 0xff);
    return Buffer.concat([header, frame]);
  }
  if (format.container === 'm4a' || format.container === 'mp4') {
    const ftyp = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
    const free = Buffer.from('0000040066726565', 'hex');
    const pad = Buffer.alloc(1016, 0x00);
    return Buffer.concat([ftyp, free, pad]);
  }
  return Buffer.from(`SaveVideo Demo Sample (${format.label})\n`, 'utf8');
}

function pathnameIsAudio(url: URL): boolean {
  return url.pathname.toLowerCase().includes('audio');
}

export class MockMediaProvider implements MediaProvider {
  public readonly id = 'mock-provider';
  public readonly name = 'SaveVideo Demo Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['mock'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'mock';
  }

  private getPreset(url: URL): MockPreset {
    const pathname = url.pathname.toLowerCase();
    if (pathname.includes('unavailable') || pathname.includes('error')) {
      throw new AppError(
        'UPSTREAM_ERROR',
        'Demo error simulation: the requested media item could not be retrieved from upstream.',
        404,
        true,
      );
    }
    if (pathname.includes('audio')) {
      return AUDIO_PRESET;
    }
    return VIDEO_PRESET;
  }

  public async extractMetadata(url: URL, requestId: string): Promise<MediaMetadata> {
    const preset = this.getPreset(url);
    return {
      requestId,
      normalizedUrl: url.toString(),
      platform: 'mock',
      providerId: this.id,
      isDemo: true,
      mediaType: pathnameIsAudio(url) ? 'audio' : 'video',
      downloadable: true,
      title: preset.title,
      author: preset.author,
      durationSeconds: preset.durationSeconds,
      thumbnailUrl: createThumbnailDataUri(preset.title, preset.accent),
      formats: preset.formats,
      extractedAt: new Date().toISOString(),
    };
  }

  public async prepareDownload(
    url: URL,
    formatId: string,
    _signal?: AbortSignal,
    customFilename?: string,
  ): Promise<PreparedDownloadStream> {
    const preset = this.getPreset(url);
    const format = preset.formats.find((f) => f.id === formatId);
    if (!format) {
      throw new AppError('FORMAT_NOT_FOUND', `Format "${formatId}" is not available.`, 400);
    }

    const payload = buildDemoSamplePayload(format);
    const safeSlug = preset.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-'));
    const tempFilePath = path.join(tempDir, `${crypto.randomUUID()}.${format.container}`);
    await fs.writeFile(tempFilePath, payload);

    const baseName = customFilename
      ? sanitizeFilename(customFilename, format.container)
      : `${safeSlug}-${format.quality}.${format.container}`;
    const finalName = baseName.endsWith(`.${format.container}`)
      ? baseName
      : `${baseName}.${format.container}`;

    return {
      filename: finalName,
      mimeType: format.mimeType,
      fileSizeBytes: payload.byteLength,
      tempFilePath,
      cleanup: async () => {
        await fs.rm(tempDir, { recursive: true, force: true });
      },
    };
  }
}
