import { AppError } from '../errors/appError.js';
import type { MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import type { UrlValidator } from '../services/urlValidator.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';

interface YouTubeVideoApiResponse {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      description?: string;
      channelTitle?: string;
      thumbnails?: {
        maxres?: { url?: string };
        high?: { url?: string };
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
    contentDetails?: {
      duration?: string;
      licensedContent?: boolean;
    };
    status?: {
      privacyStatus?: string;
      license?: string;
      embeddable?: boolean;
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{ reason?: string }>;
  };
}

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

function parseIsoDurationSeconds(iso?: string): number | undefined {
  if (!iso) return undefined;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return undefined;
  const h = Number.parseInt(match[1] ?? '0', 10);
  const m = Number.parseInt(match[2] ?? '0', 10);
  const s = Number.parseInt(match[3] ?? '0', 10);
  return h * 3600 + m * 60 + s;
}

export class YouTubeAuthorizedProvider implements MediaProvider {
  public readonly id = 'youtube-authorized-provider';
  public readonly name = 'YouTube Authorized Metadata Provider';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = ['youtube'];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: false,
    authentication: false,
    batchInspection: false,
  };

  constructor(
    private readonly urlValidator: UrlValidator,
    private readonly apiKey?: string,
  ) {}

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public canHandle(_url: URL, platform: PlatformId): boolean {
    return platform === 'youtube';
  }

  public extractVideoId(url: URL): string {
    const host = url.hostname.toLowerCase();
    let candidate: string | null = null;

    if (host === 'youtu.be') {
      candidate = url.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (url.pathname.startsWith('/shorts/')) {
      candidate = url.pathname.split('/')[2] ?? null;
    } else if (url.pathname.startsWith('/embed/')) {
      candidate = url.pathname.split('/')[2] ?? null;
    } else {
      candidate = url.searchParams.get('v');
    }

    if (!candidate || !VIDEO_ID_REGEX.test(candidate)) {
      throw new AppError('INVALID_URL', 'Could not extract a valid 11-character YouTube video ID.', 400);
    }

    return candidate;
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const videoId = this.extractVideoId(url);

    if (!this.isConfigured()) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        'YouTube metadata inspection requires YOUTUBE_API_KEY to be configured on the backend. Official YouTube Data API v3 provides metadata only (no video downloads).',
        503,
      );
    }

    const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    apiUrl.searchParams.set('part', 'snippet,contentDetails,status');
    apiUrl.searchParams.set('id', videoId);
    apiUrl.searchParams.set('key', this.apiKey!.trim());

    const { response } = await this.urlValidator.safeFetch(apiUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (response.status === 403 || response.status === 429) {
      const body = (await response.json().catch(() => ({}))) as YouTubeVideoApiResponse;
      const reason = body.error?.errors?.[0]?.reason ?? '';
      if (reason === 'quotaExceeded' || reason === 'rateLimitExceeded' || response.status === 429) {
        throw new AppError('RATE_LIMITED', 'YouTube Data API quota exceeded. Please try again later.', 429, true);
      }
      throw new AppError('ACCESS_DENIED', 'YouTube API access was denied for this request.', 403);
    }

    if (!response.ok) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        `YouTube Data API returned status ${response.status}.`,
        502,
        response.status >= 500,
      );
    }

    const data = (await response.json()) as YouTubeVideoApiResponse;
    const item = data.items?.[0];
    if (!item || !item.snippet) {
      throw new AppError(
        'MEDIA_NOT_FOUND',
        'Video not found, deleted, or marked private on YouTube.',
        404,
      );
    }

    if (item.status?.privacyStatus === 'private') {
      throw new AppError('ACCESS_DENIED', 'This YouTube video is private.', 403);
    }

    const thumbs = item.snippet.thumbnails;
    const thumbnailUrl =
      thumbs?.maxres?.url ?? thumbs?.high?.url ?? thumbs?.medium?.url ?? thumbs?.default?.url;

    const isCc = item.status?.license === 'creativeCommon';

    return {
      requestId,
      normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
      platform: 'youtube',
      providerId: this.id,
      isDemo: false,
      mediaType: 'video',
      downloadable: false,
      availabilityNote:
        'Metadata retrieved via official YouTube Data API v3. Direct video downloading is not supported.',
      title: item.snippet.title ?? `YouTube Video (${videoId})`,
      description: item.snippet.description?.slice(0, 300),
      author: item.snippet.channelTitle,
      durationSeconds: parseIsoDurationSeconds(item.contentDetails?.duration),
      thumbnailUrl,
      license: isCc
        ? {
            status: 'verified',
            name: 'Creative Commons Attribution (YouTube)',
            url: 'https://creativecommons.org/licenses/by/3.0/',
            attribution: item.snippet.channelTitle,
          }
        : {
            status: 'unknown',
            name: 'Standard YouTube License',
            attribution: item.snippet.channelTitle,
          },
      formats: [
        {
          id: 'youtube-metadata-only',
          label: 'Metadata Inspection Only',
          quality: 'Info',
          container: 'metadata',
          mimeType: 'application/json',
          hasVideo: true,
          hasAudio: true,
          downloadable: false,
          note: 'YouTube Data API v3 does not authorize or provide video file downloads.',
        },
      ],
      extractedAt: new Date().toISOString(),
    };
  }

  public async prepareDownload(): Promise<PreparedDownloadStream> {
    throw new AppError(
      'DOWNLOAD_NOT_AVAILABLE',
      'YouTube Data API v3 provides metadata inspection only. Video downloading is not supported.',
      400,
    );
  }
}
