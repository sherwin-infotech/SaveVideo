import { describe, expect, it } from 'vitest';
import { PlatformDetector } from '../src/services/platformDetector.js';

describe('PlatformDetector', () => {
  const detector = new PlatformDetector();

  it('detects demo URLs as mock', () => {
    const res = detector.detect(new URL('https://demo.savevideo.dev/video/ocean-timelapse'));
    expect(res.platform).toBe('mock');
    expect(res.isSupportedInM2).toBe(true);
  });

  it('detects HLS, DASH, and open-license platforms', () => {
    expect(detector.detect(new URL('https://cdn.example.com/live/master.m3u8')).platform).toBe('hls');
    expect(detector.detect(new URL('https://cdn.example.com/vod/stream.mpd')).platform).toBe('dash');
    expect(detector.detect(new URL('https://commons.wikimedia.org/wiki/File:Earth.jpg')).platform).toBe('wikimedia');
    expect(detector.detect(new URL('https://archive.org/details/nasa-apollo')).platform).toBe('internet-archive');
    expect(detector.detect(new URL('https://www.pexels.com/video/waves-1234/')).platform).toBe('pexels');
  });

  it('detects direct media URLs by extension', () => {
    expect(detector.detect(new URL('https://cdn.example.com/clip.mp4')).platform).toBe('direct');
    expect(detector.detect(new URL('https://cdn.example.com/audio.mp3')).platform).toBe('direct');
    expect(detector.detect(new URL('https://cdn.example.com/photo.webp')).platform).toBe('direct');
  });

  it('detects major social platforms', () => {
    expect(detector.detect(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).platform).toBe('youtube');
    expect(detector.detect(new URL('https://youtu.be/dQw4w9WgXcQ')).platform).toBe('youtube');
    expect(detector.detect(new URL('https://www.instagram.com/reel/abc123/')).platform).toBe('instagram');
    expect(detector.detect(new URL('https://www.tiktok.com/@user/video/123')).platform).toBe('tiktok');
    expect(detector.detect(new URL('https://x.com/user/status/123')).platform).toBe('twitter');
    expect(detector.detect(new URL('https://vimeo.com/123456')).platform).toBe('vimeo');
  });

  it('returns unsupported for unknown non-media URLs', () => {
    const res = detector.detect(new URL('https://example.com/about'));
    expect(res.platform).toBe('unsupported');
    expect(res.isSupportedInM2).toBe(false);
  });
});
