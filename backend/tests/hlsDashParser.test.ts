import { describe, expect, it } from 'vitest';
import { parseDashManifest } from '../src/providers/parsers/dashManifestParser.js';
import { parseHlsManifest } from '../src/providers/parsers/hlsManifestParser.js';
import { NetworkSecurityGuard } from '../src/services/networkSecurityGuard.js';

describe('HLS & DASH Manifest Parsers with SSRF & DRM guards', () => {
  const guard = new NetworkSecurityGuard({
    dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
  });

  it('parses valid HLS master playlist variants', async () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,CODECS="avc1.4d401f"',
      'https://cdn.example.com/720p.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
      '360p/index.m3u8',
    ].join('\n');

    const result = await parseHlsManifest(m3u8, new URL('https://cdn.example.com/master.m3u8'), guard);
    expect(result.kind).toBe('master');
    expect(result.drmProtected).toBe(false);
    expect(result.variants).toHaveLength(2);
    expect(result.variants[0]?.height).toBe(720);
    expect(result.variants[1]?.uri).toBe('https://cdn.example.com/360p/index.m3u8');
  });

  it('flags DRM-encrypted HLS playlists', async () => {
    const m3u8 = [
      '#EXTM3U',
      '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="https://cdn.example.com/key"',
      '#EXTINF:6.0,',
      'seg1.ts',
    ].join('\n');

    const result = await parseHlsManifest(m3u8, new URL('https://cdn.example.com/prog.m3u8'), guard);
    expect(result.drmProtected).toBe(true);
  });

  it('rejects HLS playlists containing SSRF private IP segment URLs', async () => {
    const malicious = [
      '#EXTM3U',
      '#EXTINF:5.0,',
      'http://169.254.169.254/latest/meta-data/',
    ].join('\n');

    await expect(
      parseHlsManifest(malicious, new URL('https://cdn.example.com/evil.m3u8'), guard),
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });

  it('parses valid DASH MPD representations', async () => {
    const mpd = `<?xml version="1.0" encoding="UTF-8"?>
      <MPD mediaPresentationDuration="PT1M30S">
        <Period>
          <AdaptationSet mimeType="video/mp4">
            <Representation id="1" bandwidth="3200000" width="1920" height="1080" />
          </AdaptationSet>
          <AdaptationSet mimeType="audio/mp4">
            <Representation id="2" bandwidth="128000" />
          </AdaptationSet>
        </Period>
      </MPD>`;

    const result = await parseDashManifest(mpd, new URL('https://cdn.example.com/stream.mpd'), guard);
    expect(result.drmProtected).toBe(false);
    expect(result.durationSeconds).toBe(90);
    expect(result.representations).toHaveLength(2);
    expect(result.representations[0]?.height).toBe(1080);
  });

  it('rejects DASH XML with DOCTYPE/ENTITY (XXE protection)', async () => {
    const xxe = `<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><MPD></MPD>`;
    await expect(
      parseDashManifest(xxe, new URL('https://cdn.example.com/xxe.mpd'), guard),
    ).rejects.toMatchObject({ code: 'MANIFEST_INVALID' });
  });

  it('rejects DASH manifests with SSRF BaseURL targets', async () => {
    const ssrfMpd = `<MPD><BaseURL>http://127.0.0.1:8080/internal</BaseURL><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1000"/></AdaptationSet></Period></MPD>`;
    await expect(
      parseDashManifest(ssrfMpd, new URL('https://cdn.example.com/ssrf.mpd'), guard),
    ).rejects.toMatchObject({ code: 'SSRF_BLOCKED' });
  });
});
