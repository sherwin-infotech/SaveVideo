import { z } from 'zod';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export const LicenseInfoSchema = z.object({
  status: z.enum(['verified', 'unknown']),
  name: z.string(),
  url: z.string().optional(),
  attribution: z.string().optional(),
  commercialUse: z.boolean().optional(),
  modificationsAllowed: z.boolean().optional(),
});

export type LicenseInfo = z.infer<typeof LicenseInfoSchema>;

export const MediaFormatSchema = z.object({
  id: z.string(),
  label: z.string(),
  quality: z.string(),
  container: z.string(),
  mimeType: z.string(),
  hasVideo: z.boolean(),
  hasAudio: z.boolean(),
  downloadable: z.boolean().default(true),
  fileSizeBytes: z.number().optional(),
  bitrateKbps: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  note: z.string().optional(),
});

export type MediaFormat = z.infer<typeof MediaFormatSchema>;

export const MediaMetadataSchema = z.object({
  requestId: z.string(),
  normalizedUrl: z.string(),
  platform: z.enum([
    'direct',
    'hls',
    'dash',
    'youtube',
    'wikimedia',
    'internet-archive',
    'pexels',
    'instagram',
    'tiktok',
    'twitter',
    'vimeo',
    'mock',
    'unsupported',
  ]),
  providerId: z.string(),
  isDemo: z.boolean(),
  mediaType: z.enum(['video', 'audio', 'image', 'manifest', 'unknown']).default('video'),
  downloadable: z.boolean().default(true),
  availabilityNote: z.string().optional(),
  title: z.string(),
  description: z.string().optional(),
  author: z.string().optional(),
  durationSeconds: z.number().optional(),
  thumbnailUrl: z.string().optional(),
  license: LicenseInfoSchema.optional(),
  formats: z.array(MediaFormatSchema),
  extractedAt: z.string(),
});

export type MediaMetadata = z.infer<typeof MediaMetadataSchema>;

export const PreparedDownloadSchema = z.object({
  assetId: z.string(),
  token: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  fileSizeBytes: z.number().optional(),
  expiresAt: z.string(),
  downloadPath: z.string(),
});

export type PreparedDownload = z.infer<typeof PreparedDownloadSchema>;

export const DownloadJobSchema = z.object({
  jobId: z.string(),
  status: z.enum(['preparing', 'ready', 'error', 'cancelled']),
  progress: z.number(),
  stage: z.string(),
  createdAt: z.string(),
  ticket: PreparedDownloadSchema.optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean(),
    })
    .optional(),
});

export type DownloadJob = z.infer<typeof DownloadJobSchema>;

const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    retryable: z.boolean(),
  }),
});

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly retryable: boolean;
  public readonly status: number;

  constructor(code: string, message: string, retryable: boolean, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

export function getFriendlyErrorMessage(code: string, fallbackMessage: string): string {
  const messages: Record<string, string> = {
    INVALID_URL: 'Please enter a valid HTTP or HTTPS media URL.',
    UNSUPPORTED_SCHEME: 'Only http:// and https:// URLs are supported.',
    SSRF_BLOCKED: 'That destination is blocked for security reasons (internal or private network).',
    ACCESS_DENIED: 'Access to this media or port is restricted.',
    UNSUPPORTED_PLATFORM: 'This URL is not from a currently supported source.',
    PROVIDER_NOT_IMPLEMENTED:
      'This platform is recognized, but downloading from it is not supported here.',
    MEDIA_NOT_FOUND: 'The requested media could not be found or is no longer available.',
    DOWNLOAD_NOT_AVAILABLE: 'This source supports metadata inspection only; direct download is unavailable.',
    LICENSE_RESTRICTED: 'This media has DRM or licensing restrictions that prevent downloading.',
    FILE_TOO_LARGE: 'This media file exceeds the maximum allowed size limit.',
    MANIFEST_INVALID: 'The HLS or DASH manifest could not be parsed safely.',
    RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
    PROVIDER_UNAVAILABLE: fallbackMessage,
    PROCESSING_TIMEOUT: 'The remote server took too long to respond. Please retry.',
    JOB_NOT_FOUND: 'This download expired before it finished. Please try again.',
    DOWNLOAD_FAILED: 'The file transfer failed. Please retry.',
    CANCELLED: 'The download was cancelled.',
  };

  return messages[code] ?? fallbackMessage;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const json: unknown = await response.json();
    const parsed = ApiErrorSchema.safeParse(json);
    if (parsed.success) {
      return new ApiClientError(
        parsed.data.error.code,
        getFriendlyErrorMessage(parsed.data.error.code, parsed.data.error.message),
        parsed.data.error.retryable,
        response.status,
      );
    }
  } catch {
    // ignore JSON parse errors
  }

  return new ApiClientError(
    'HTTP_ERROR',
    `Request failed with status ${response.status}.`,
    response.status >= 500,
    response.status,
  );
}

export async function inspectMediaUrl(url: string, signal?: AbortSignal): Promise<MediaMetadata> {
  const response = await fetch(`${API_BASE_URL}/api/v1/media/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json: unknown = await response.json();
  return MediaMetadataSchema.parse(json);
}

export async function prepareMediaDownload(
  url: string,
  formatId: string,
  signal?: AbortSignal,
): Promise<PreparedDownload> {
  const response = await fetch(`${API_BASE_URL}/api/v1/media/prepare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formatId }),
    signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json: unknown = await response.json();
  return PreparedDownloadSchema.parse(json);
}

export async function startDownloadJob(
  url: string,
  formatId: string,
  signal?: AbortSignal,
): Promise<DownloadJob> {
  const response = await fetch(`${API_BASE_URL}/api/v1/media/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formatId }),
    signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json: unknown = await response.json();
  return DownloadJobSchema.parse(json);
}

export async function getDownloadJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<DownloadJob> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/media/jobs/${encodeURIComponent(jobId)}`,
    { signal },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json: unknown = await response.json();
  return DownloadJobSchema.parse(json);
}

export async function cancelDownloadJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<DownloadJob> {
  const response = await fetch(
    `${API_BASE_URL}/api/v1/media/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: 'POST', signal },
  );

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json: unknown = await response.json();
  return DownloadJobSchema.parse(json);
}

export function resolveDownloadUrl(downloadPath: string): string {
  if (downloadPath.startsWith('http://') || downloadPath.startsWith('https://')) {
    return downloadPath;
  }
  return `${API_BASE_URL}${downloadPath}`;
}
