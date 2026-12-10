import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  InspectRequestSchema,
  PrepareDownloadRequestSchema,
} from '../schemas/media.js';
import type { DownloadDeliveryService } from '../services/downloadDeliveryService.js';
import type { MediaMetadataService } from '../services/mediaMetadataService.js';
import type { MediaProcessingService } from '../services/mediaProcessingService.js';
import type { ProviderCapabilityRegistry } from '../services/providerCapabilityRegistry.js';
import type { ProviderRegistry } from '../services/providerRegistry.js';

export interface MediaRoutesDeps {
  mediaMetadataService: MediaMetadataService;
  mediaProcessingService: MediaProcessingService;
  downloadDeliveryService: DownloadDeliveryService;
  providerRegistry: ProviderRegistry;
  capabilityRegistry: ProviderCapabilityRegistry;
}

/**
 * Abort upstream work only when the client actually disconnects.
 * `request.raw` emits "close" as soon as the request body is complete, so
 * listening to it directly cancels every in-flight upstream call. Instead,
 * piggyback on the response stream closing before it finished writing.
 */
function bindAbortOnClientDisconnect(
  request: FastifyRequest,
  reply: FastifyReply,
  controller: AbortController,
): void {
  const onRequestAborted = () => controller.abort();
  const onResponseClose = () => {
    if (!reply.raw.writableFinished) {
      controller.abort();
    }
  };
  const detach = () => {
    request.raw.off('aborted', onRequestAborted);
    reply.raw.off('close', onResponseClose);
  };

  request.raw.on('aborted', onRequestAborted);
  reply.raw.on('close', onResponseClose);
  reply.raw.once('finish', detach);
}

async function handleAssetDownload(
  assetId: string,
  request: FastifyRequest,
  reply: FastifyReply,
  deliveryService: DownloadDeliveryService,
) {
  const rangeHeader = typeof request.headers.range === 'string' ? request.headers.range : undefined;
  const delivery = await deliveryService.acquire(assetId, rangeHeader);

  const safeFilename = delivery.filename.replace(/["\r\n]/g, '_');
  reply
    .header('Content-Type', delivery.mimeType)
    .header('Content-Disposition', `attachment; filename="${safeFilename}"`)
    .header('Accept-Ranges', 'bytes')
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'no-store');

  if (delivery.range) {
    reply
      .status(206)
      .header(
        'Content-Range',
        `bytes ${delivery.range.start}-${delivery.range.end}/${delivery.range.total}`,
      );
  }

  if (delivery.fileSizeBytes !== undefined) {
    reply.header('Content-Length', String(delivery.fileSizeBytes));
  }

  if (delivery.stream) {
    delivery.stream.on('close', () => {
      void delivery.onComplete();
    });
    delivery.stream.on('error', () => {
      void delivery.onComplete();
    });
    return reply.send(delivery.stream);
  }

  try {
    return reply.send(delivery.buffer);
  } finally {
    await delivery.onComplete();
  }
}

export async function registerMediaRoutes(
  app: FastifyInstance,
  deps: MediaRoutesDeps,
): Promise<void> {
  app.get('/api/v1/health', async () => {
    return {
      status: 'ok',
      service: 'savevideo-api',
      providers: deps.providerRegistry.listProviders(),
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/api/v1/media/providers', async () => {
    return {
      providers: deps.capabilityRegistry.listDescriptors(),
    };
  });

  app.post('/api/v1/media/inspect', async (request, reply) => {
    const body = InspectRequestSchema.parse(request.body);
    const controller = new AbortController();
    bindAbortOnClientDisconnect(request, reply, controller);

    const metadata = await deps.mediaMetadataService.inspect(body.url, controller.signal);
    request.log.info(
      { requestId: metadata.requestId, platform: metadata.platform, providerId: metadata.providerId },
      'media inspection succeeded',
    );
    return reply.status(200).send(metadata);
  });

  app.post('/api/v1/media/prepare', async (request, reply) => {
    const body = PrepareDownloadRequestSchema.parse(request.body);
    const controller = new AbortController();
    bindAbortOnClientDisconnect(request, reply, controller);

    const ticket = await deps.mediaProcessingService.prepare(
      body.url,
      body.formatId,
      controller.signal,
      body.customFilename,
    );
    request.log.info(
      { assetId: ticket.assetId, filename: ticket.filename, mimeType: ticket.mimeType },
      'download prepared',
    );
    return reply.status(200).send(ticket);
  });

  app.get<{ Params: { assetId: string } }>('/api/v1/media/download/:assetId', async (request, reply) => {
    return handleAssetDownload(request.params.assetId, request, reply, deps.downloadDeliveryService);
  });

  app.get<{ Params: { token: string } }>('/api/v1/downloads/:token', async (request, reply) => {
    return handleAssetDownload(request.params.token, request, reply, deps.downloadDeliveryService);
  });
}
