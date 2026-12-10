import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/errors/appError.js';
import { DownloadJobService } from '../src/services/downloadJobService.js';
import type { MediaProcessingService } from '../src/services/mediaProcessingService.js';
import type { DownloadProgress } from '../src/providers/types.js';

describe('DownloadJobService', () => {
  it('reports progress and cancels an in-flight job', async () => {
    const prepare = vi.fn(
      (
        _url: string,
        _formatId: string,
        signal?: AbortSignal,
        _customFilename?: string,
        onProgress?: (progress: DownloadProgress) => void,
      ) =>
        new Promise<never>((_resolve, reject) => {
          onProgress?.({ percent: 42, stage: 'Downloading video' });
          signal?.addEventListener('abort', () => {
            reject(new AppError('PROCESSING_TIMEOUT', 'cancelled', 499, true));
          });
        }),
    );

    const service = new DownloadJobService({
      prepare,
    } as unknown as MediaProcessingService);

    const started = service.start('https://example.com/video.mp4', 'direct');
    expect(started.status).toBe('preparing');

    await new Promise((resolve) => setTimeout(resolve, 10));
    const progress = service.get(started.jobId);
    expect(progress?.progress).toBe(42);
    expect(progress?.stage).toBe('Downloading video');

    const cancelled = service.cancel(started.jobId);
    expect(cancelled?.status).toBe('cancelled');

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(service.get(started.jobId)?.status).toBe('cancelled');

    await service.dispose();
  });

  it('returns the prepared ticket when the job completes', async () => {
    const ticket = {
      assetId: 'asset-1',
      token: 'token-1',
      filename: 'clip.mp4',
      mimeType: 'video/mp4',
      fileSizeBytes: 16,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      downloadPath: '/api/v1/downloads/token-1',
    };
    const prepare = vi.fn(
      async (
        _url: string,
        _formatId: string,
        _signal?: AbortSignal,
        _customFilename?: string,
        onProgress?: (progress: DownloadProgress) => void,
      ) => {
        onProgress?.({ percent: 60, stage: 'Downloading video' });
        onProgress?.({ percent: 95, stage: 'Merging audio and video' });
        return ticket;
      },
    );

    const service = new DownloadJobService({
      prepare,
    } as unknown as MediaProcessingService);

    const started = service.start('https://example.com/video.mp4', 'direct');
    await new Promise((resolve) => setTimeout(resolve, 10));

    const finished = service.get(started.jobId);
    expect(finished?.status).toBe('ready');
    expect(finished?.progress).toBe(100);
    expect(finished?.ticket).toEqual(ticket);

    await service.dispose();
  });
});
