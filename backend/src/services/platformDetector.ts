import type { PlatformId } from '../schemas/media.js';

export interface PlatformDetectionResult {
  platform: PlatformId;
  displayName: string;
  isSupportedInM2: boolean;
}

const DIRECT_MEDIA_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.mp3',
  '.m4a',
  '.wav',
  '.ogg',
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
]);

const PLATFORM_DISPLAY_NAMES: Record<PlatformId, string> = {
  mock: 'SaveVideo Demo',
  direct: 'Direct Media',
  hls: 'HLS Manifest (.m3u8)',
  dash: 'DASH Manifest (.mpd)',
  youtube: 'YouTube',
  wikimedia: 'Wikimedia Commons',
  'internet-archive': 'Internet Archive',
  pexels: 'Pexels',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  twitter: 'X (Twitter)',
  vimeo: 'Vimeo',
  unsupported: 'Unsupported',
};

function matchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export class PlatformDetector {
  public detect(url: URL): PlatformDetectionResult {
    const hostname = url.hostname.toLowerCase();
    const pathname = url.pathname.toLowerCase();

    let platform: PlatformId = 'unsupported';

    if (hostname === 'demo.savevideo.dev') {
      platform = 'mock';
    } else if (matchesDomain(hostname, 'youtube.com') || hostname === 'youtu.be') {
      platform = 'youtube';
    } else if (hostname === 'commons.wikimedia.org') {
      platform = 'wikimedia';
    } else if (matchesDomain(hostname, 'archive.org')) {
      platform = 'internet-archive';
    } else if (matchesDomain(hostname, 'pexels.com')) {
      platform = 'pexels';
    } else if (matchesDomain(hostname, 'instagram.com') || hostname === 'instagr.am') {
      platform = 'instagram';
    } else if (matchesDomain(hostname, 'tiktok.com')) {
      platform = 'tiktok';
    } else if (matchesDomain(hostname, 'twitter.com') || matchesDomain(hostname, 'x.com')) {
      platform = 'twitter';
    } else if (matchesDomain(hostname, 'vimeo.com')) {
      platform = 'vimeo';
    } else if (pathname.endsWith('.m3u8')) {
      platform = 'hls';
    } else if (pathname.endsWith('.mpd')) {
      platform = 'dash';
    } else {
      const extIndex = pathname.lastIndexOf('.');
      const ext = extIndex >= 0 ? pathname.slice(extIndex) : '';
      if (DIRECT_MEDIA_EXTENSIONS.has(ext)) {
        platform = 'direct';
      }
    }

    const supportedInM2 =
      platform === 'mock' ||
      platform === 'direct' ||
      platform === 'hls' ||
      platform === 'dash' ||
      platform === 'youtube' ||
      platform === 'wikimedia' ||
      platform === 'internet-archive' ||
      platform === 'pexels' ||
      platform === 'instagram' ||
      platform === 'tiktok';

    return {
      platform,
      displayName: PLATFORM_DISPLAY_NAMES[platform],
      isSupportedInM2: supportedInM2,
    };
  }
}
