import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

describe('SaveVideo API', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({
      config: { LOG_LEVEL: 'silent', ENABLE_MOCK_PROVIDER: true },
      urlValidatorOptions: {
        dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns registered providers', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.providers.length).toBeGreaterThanOrEqual(2);
  });

  it('GET /api/v1/media/providers returns provider capabilities', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/media/providers' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.providers)).toBe(true);
    expect(body.providers.length).toBeGreaterThanOrEqual(4);
  });

  it('POST /api/v1/media/inspect returns realistic mock metadata and supports Range download', async () => {
    const inspectRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/inspect',
      payload: { url: 'https://demo.savevideo.dev/video/ocean-timelapse' },
    });

    expect(inspectRes.statusCode).toBe(200);
    const metadata = inspectRes.json();
    expect(metadata.platform).toBe('mock');
    expect(metadata.isDemo).toBe(true);
    expect(metadata.formats.length).toBeGreaterThanOrEqual(2);

    const prepareRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/prepare',
      payload: {
        url: metadata.normalizedUrl,
        formatId: metadata.formats[0].id,
      },
    });

    expect(prepareRes.statusCode).toBe(200);
    const ticket = prepareRes.json();
    expect(ticket.downloadPath).toMatch(/^\/api\/v1\/media\/download\//);

    const downloadRes = await app.inject({
      method: 'GET',
      url: ticket.downloadPath,
      headers: { range: 'bytes=0-15' },
    });
    expect(downloadRes.statusCode).toBe(206);
    expect(downloadRes.headers['content-disposition']).toContain('attachment');
    expect(downloadRes.headers['content-range']).toMatch(/^bytes 0-15\//);
    expect(downloadRes.rawPayload.byteLength).toBe(16);

    // Single-use token should not be reusable
    const secondRes = await app.inject({
      method: 'GET',
      url: ticket.downloadPath,
    });
    expect(secondRes.statusCode).toBe(404);
  });

  it('runs prepare as a pollable job and returns the ticket', async () => {
    const startRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/jobs',
      payload: {
        url: 'https://demo.savevideo.dev/video/ocean-timelapse',
        formatId: 'mp4-1080p',
      },
    });

    expect(startRes.statusCode).toBe(202);
    const started = startRes.json();
    expect(started.jobId).toBeTruthy();
    expect(started.status).toBe('preparing');

    let job = started;
    for (let attempt = 0; attempt < 50 && job.status === 'preparing'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const pollRes = await app.inject({
        method: 'GET',
        url: `/api/v1/media/jobs/${started.jobId}`,
      });
      expect(pollRes.statusCode).toBe(200);
      job = pollRes.json();
    }

    expect(job.status).toBe('ready');
    expect(job.progress).toBe(100);
    expect(job.ticket.downloadPath).toMatch(/^\/api\/v1\/media\/download\//);

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/media/jobs/${started.jobId}/cancel`,
    });
    expect(cancelRes.statusCode).toBe(200);

    const missingRes = await app.inject({
      method: 'GET',
      url: '/api/v1/media/jobs/does-not-exist',
    });
    expect(missingRes.statusCode).toBe(404);
  });

  it('blocks SSRF targets on /api/v1/media/inspect', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/media/inspect',
      payload: { url: 'http://127.0.0.1:4000/api/v1/health' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('SSRF_BLOCKED');
  });

  it('registers downloadable YouTube, Instagram and TikTok providers and returns 501 for unimplemented platforms', async () => {
    const providersRes = await app.inject({ method: 'GET', url: '/api/v1/media/providers' });
    const providers = providersRes.json().providers as Array<{
      supportedPlatforms: string[];
      capabilities: { download: boolean };
    }>;
    const youtubeProvider = providers.find((provider) =>
      provider.supportedPlatforms.includes('youtube'),
    );
    expect(youtubeProvider?.capabilities.download).toBe(true);

    const instagramProvider = providers.find((provider) =>
      provider.supportedPlatforms.includes('instagram'),
    );
    expect(instagramProvider?.capabilities.download).toBe(true);

    const tiktokProvider = providers.find((provider) =>
      provider.supportedPlatforms.includes('tiktok'),
    );
    expect(tiktokProvider?.capabilities.download).toBe(true);

    const invalidYtRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/inspect',
      payload: { url: 'https://www.youtube.com/watch?v=short' },
    });
    expect(invalidYtRes.statusCode).toBe(400);
    expect(invalidYtRes.json().error.code).toBe('INVALID_URL');

    const unimplementedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/media/inspect',
      payload: { url: 'https://vimeo.com/123456' },
    });
    expect(unimplementedRes.statusCode).toBe(501);
    expect(unimplementedRes.json().error.code).toBe('PROVIDER_NOT_IMPLEMENTED');
  });
});
