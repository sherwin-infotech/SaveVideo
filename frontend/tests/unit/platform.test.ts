import { describe, expect, it } from 'vitest';
import { detectPlatformFromInput } from '@/lib/platform';

describe('detectPlatformFromInput', () => {
  it('returns null for empty input', () => {
    expect(detectPlatformFromInput('   ')).toBeNull();
  });

  it('flags malformed URLs and non-http schemes', () => {
    const invalid = detectPlatformFromInput('not-a-url');
    expect(invalid?.isValidUrl).toBe(false);

    const ftp = detectPlatformFromInput('ftp://example.com/file.mp4');
    expect(ftp?.isValidUrl).toBe(false);
  });

  it('identifies demo, direct, open-license, manifest, and downloadable platforms', () => {
    expect(detectPlatformFromInput('https://demo.savevideo.dev/video/ocean-timelapse')).toMatchObject({
      isValidUrl: true,
      platform: 'mock',
      statusLabel: 'Downloadable',
    });

    expect(detectPlatformFromInput('https://cdn.example.com/clip.mp4')).toMatchObject({
      isValidUrl: true,
      platform: 'direct',
      statusLabel: 'Downloadable',
    });

    expect(detectPlatformFromInput('https://commons.wikimedia.org/wiki/File:Earth.jpg')).toMatchObject({
      isValidUrl: true,
      platform: 'wikimedia',
      statusLabel: 'Downloadable',
    });

    expect(detectPlatformFromInput('https://cdn.example.com/master.m3u8')).toMatchObject({
      isValidUrl: true,
      platform: 'hls',
      statusLabel: 'Inspect Only',
    });

    expect(detectPlatformFromInput('https://www.youtube.com/watch?v=123')).toMatchObject({
      isValidUrl: true,
      platform: 'youtube',
      statusLabel: 'Downloadable',
    });

    expect(detectPlatformFromInput('https://www.instagram.com/reel/abc123/')).toMatchObject({
      isValidUrl: true,
      platform: 'instagram',
      statusLabel: 'Downloadable',
    });

    expect(detectPlatformFromInput('https://www.tiktok.com/@user/video/123')).toMatchObject({
      isValidUrl: true,
      platform: 'tiktok',
      statusLabel: 'Downloadable',
    });
  });
});
