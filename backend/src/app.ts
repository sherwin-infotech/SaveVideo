import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { loadConfig, type AppConfig } from './config/env.js';
import { AppError } from './errors/appError.js';
import { DirectMediaProvider } from './providers/directMediaProvider.js';
import { InstagramDownloadProvider } from './providers/instagramDownloadProvider.js';
import { MockMediaProvider } from './providers/mockMediaProvider.js';
import { OpenMediaProvider } from './providers/openMediaProvider.js';
import { TikTokDownloadProvider } from './providers/tiktokDownloadProvider.js';
import { YouTubeDownloadProvider } from './providers/youtubeDownloadProvider.js';
import { registerMediaRoutes } from './routes/mediaRoutes.js';
import { DownloadDeliveryService } from './services/downloadDeliveryService.js';
import { DownloadJobService } from './services/downloadJobService.js';
import { MediaMetadataService } from './services/mediaMetadataService.js';
import { MediaProcessingService } from './services/mediaProcessingService.js';
import { PlatformDetector } from './services/platformDetector.js';
import { ProviderCapabilityRegistry } from './services/providerCapabilityRegistry.js';
import { ProviderRegistry } from './services/providerRegistry.js';
import { UrlValidator, type UrlValidatorOptions } from './services/urlValidator.js';

export interface BuildAppOptions {
  config?: Partial<AppConfig>;
  urlValidatorOptions?: UrlValidatorOptions;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = loadConfig(options.config);

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
    },
    bodyLimit: config.MAX_REQUEST_BODY_BYTES,
  });

  await app.register(helmet, {
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  const allowedOrigins = config.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
  });

  const allowedPorts = new Set(
    config.ALLOWED_OUTBOUND_PORTS.split(',')
      .map((p) => Number.parseInt(p.trim(), 10))
      .filter((p) => Number.isFinite(p) && p > 0 && p <= 65535),
  );

  const urlValidator = new UrlValidator({
    fetchTimeoutMs: config.FETCH_TIMEOUT_MS,
    maxRedirects: config.MAX_REDIRECTS,
    allowedPorts: allowedPorts.size > 0 ? allowedPorts : new Set([80, 443]),
    ...options.urlValidatorOptions,
  });

  const platformDetector = new PlatformDetector();
  const providerRegistry = new ProviderRegistry();
  const capabilityRegistry = new ProviderCapabilityRegistry();

  const registerProvider = (provider: Parameters<ProviderRegistry['register']>[0]) => {
    providerRegistry.register(provider);
    capabilityRegistry.register(provider);
  };

  if (config.ENABLE_MOCK_PROVIDER) {
    registerProvider(new MockMediaProvider());
  }
  registerProvider(new DirectMediaProvider(urlValidator, config.MAX_FILE_SIZE_BYTES));
  registerProvider(
    new OpenMediaProvider(urlValidator, config.MAX_FILE_SIZE_BYTES, config.PEXELS_API_KEY),
  );
  registerProvider(new YouTubeDownloadProvider(config.MAX_FILE_SIZE_BYTES));
  registerProvider(new InstagramDownloadProvider(config.MAX_FILE_SIZE_BYTES));
  registerProvider(new TikTokDownloadProvider(config.MAX_FILE_SIZE_BYTES));

  const downloadDeliveryService = new DownloadDeliveryService(
    config.DOWNLOAD_TTL_SECONDS,
    config.MAX_FILE_SIZE_BYTES,
    config.MAX_TEMP_STORAGE_BYTES,
  );
  const mediaMetadataService = new MediaMetadataService(
    urlValidator,
    platformDetector,
    providerRegistry,
  );
  const mediaProcessingService = new MediaProcessingService(
    urlValidator,
    platformDetector,
    providerRegistry,
    downloadDeliveryService,
  );
  const downloadJobService = new DownloadJobService(mediaProcessingService);

  app.addHook('onClose', async () => {
    await downloadJobService.dispose();
    await downloadDeliveryService.dispose();
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
        },
      });
    }

    if (error instanceof ZodError) {
      const firstIssue = error.issues[0];
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: firstIssue?.message ?? 'Invalid request payload.',
          retryable: false,
        },
      });
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    if (fastifyErr.statusCode === 429) {
      return reply.status(429).send({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
          retryable: true,
        },
      });
    }

    if (fastifyErr.statusCode === 413) {
      return reply.status(413).send({
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Request body exceeds the maximum allowed size.',
          retryable: false,
        },
      });
    }

    app.log.error({ err: error }, 'unhandled server error');
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred while processing your request.',
        retryable: true,
      },
    });
  });

  await registerMediaRoutes(app, {
    mediaMetadataService,
    mediaProcessingService,
    downloadDeliveryService,
    downloadJobService,
    providerRegistry,
    capabilityRegistry,
  });

  return app;
}
