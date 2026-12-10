import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  MAX_REQUEST_BODY_BYTES: z.coerce.number().int().min(1024).default(32_768),
  MAX_FILE_SIZE_BYTES: z.coerce.number().int().min(1024).default(104_857_600),
  MAX_TEMP_STORAGE_BYTES: z.coerce.number().int().min(1024).default(524_288_000),
  DOWNLOAD_TTL_SECONDS: z.coerce.number().int().min(10).max(3600).default(300),
  FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  PROCESSING_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  MAX_REDIRECTS: z.coerce.number().int().min(0).max(10).default(3),
  ALLOWED_OUTBOUND_PORTS: z.string().default('80,443'),
  ENABLE_MOCK_PROVIDER: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => val !== false && val !== 'false'),
  // M2 Provider Credentials (server-side only; never exposed to frontend)
  YOUTUBE_API_KEY: z.string().optional(),
  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  YOUTUBE_REDIRECT_URI: z.string().optional(),
  PEXELS_API_KEY: z.string().optional(),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(overrides: Partial<Record<keyof AppConfig, unknown>> = {}): AppConfig {
  const parsed = EnvSchema.safeParse({
    ...process.env,
    ...overrides,
  });

  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }

  return parsed.data;
}
