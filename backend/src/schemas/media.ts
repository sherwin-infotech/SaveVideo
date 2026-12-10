import { z } from 'zod';

export const PlatformIdSchema = z.enum([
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
]);

export type PlatformId = z.infer<typeof PlatformIdSchema>;

export const ProviderCapabilitiesSchema = z.object({
  metadata: z.boolean(),
  preview: z.boolean(),
  download: z.boolean(),
  authentication: z.boolean(),
  batchInspection: z.boolean(),
});

export type ProviderCapabilities = z.infer<typeof ProviderCapabilitiesSchema>;

export const ProviderDescriptorSchema = z.object({
  provider: z.string().min(1),
  name: z.string().min(1),
  configured: z.boolean(),
  supportedPlatforms: z.array(PlatformIdSchema),
  capabilities: ProviderCapabilitiesSchema,
});

export type ProviderDescriptor = z.infer<typeof ProviderDescriptorSchema>;

export const LicenseInfoSchema = z.object({
  status: z.enum(['verified', 'unknown']),
  name: z.string().min(1),
  url: z.string().url().optional(),
  attribution: z.string().optional(),
  commercialUse: z.boolean().optional(),
  modificationsAllowed: z.boolean().optional(),
});

export type LicenseInfo = z.infer<typeof LicenseInfoSchema>;

export const MediaFormatSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  quality: z.string().min(1),
  container: z.string().min(1),
  mimeType: z.string().min(1),
  hasVideo: z.boolean(),
  hasAudio: z.boolean(),
  downloadable: z.boolean().default(true),
  fileSizeBytes: z.number().int().nonnegative().optional(),
  bitrateKbps: z.number().int().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  note: z.string().optional(),
});

export type MediaFormat = z.infer<typeof MediaFormatSchema>;

export const MediaMetadataSchema = z.object({
  requestId: z.string().min(1),
  normalizedUrl: z.string().url(),
  platform: PlatformIdSchema,
  providerId: z.string().min(1),
  isDemo: z.boolean(),
  mediaType: z.enum(['video', 'audio', 'image', 'manifest', 'unknown']).default('video'),
  downloadable: z.boolean().default(true),
  availabilityNote: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  author: z.string().optional(),
  durationSeconds: z.number().nonnegative().optional(),
  thumbnailUrl: z.string().url().optional(),
  license: LicenseInfoSchema.optional(),
  formats: z.array(MediaFormatSchema).min(1),
  extractedAt: z.string().datetime(),
});

export type MediaMetadata = z.infer<typeof MediaMetadataSchema>;

export const InspectRequestSchema = z.object({
  url: z.string().trim().min(1, 'Please enter a media URL.').max(2048, 'URL exceeds maximum allowed length.'),
});

export type InspectRequest = z.infer<typeof InspectRequestSchema>;

export const BatchInspectRequestSchema = z.object({
  urls: z
    .array(z.string().trim().min(1).max(2048))
    .min(1, 'Provide at least one URL.')
    .max(10, 'Maximum 10 URLs allowed per batch.'),
});

export type BatchInspectRequest = z.infer<typeof BatchInspectRequestSchema>;

export const BatchInspectItemResultSchema = z.object({
  url: z.string(),
  status: z.enum(['ready', 'error']),
  metadata: MediaMetadataSchema.optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      retryable: z.boolean(),
    })
    .optional(),
});

export const BatchInspectResponseSchema = z.object({
  results: z.array(BatchInspectItemResultSchema),
});

export const PrepareDownloadRequestSchema = z.object({
  url: z.string().trim().min(1, 'Media URL is required.').max(2048, 'URL exceeds maximum allowed length.'),
  formatId: z.string().trim().min(1, 'Format selection is required.').max(128),
  customFilename: z.string().trim().max(120).optional(),
});

export type PrepareDownloadRequest = z.infer<typeof PrepareDownloadRequestSchema>;

export const PreparedDownloadResponseSchema = z.object({
  assetId: z.string().min(1),
  token: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  fileSizeBytes: z.number().int().nonnegative().optional(),
  expiresAt: z.string().datetime(),
  downloadPath: z.string().min(1),
});

export type PreparedDownloadResponse = z.infer<typeof PreparedDownloadResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;
