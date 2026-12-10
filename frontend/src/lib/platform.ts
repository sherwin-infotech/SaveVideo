export type PlatformId =
  | 'direct'
  | 'hls'
  | 'dash'
  | 'youtube'
  | 'wikimedia'
  | 'internet-archive'
  | 'pexels'
  | 'instagram'
  | 'tiktok'
  | 'twitter'
  | 'vimeo'
  | 'mock'
  | 'unsupported';

export interface ClientPlatformMatch {
  isValidUrl: boolean;
  validationMessage?: string;
  platform: PlatformId;
  displayName: string;
  statusLabel: 'Downloadable' | 'Inspect Only' | 'Unsupported';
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

const DISPLAY_NAMES: Record<PlatformId, string> = {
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
  unsupported: 'Unrecognized Source',
};

function matchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function detectPlatformFromInput(rawInput: string): ClientPlatformMatch | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      isValidUrl: false,
      validationMessage: 'Enter a valid URL starting with https:// or http://',
      platform: 'unsupported',
      displayName: 'Invalid URL',
      statusLabel: 'Unsupported',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      isValidUrl: false,
      validationMessage: 'Only http:// and https:// URLs are supported.',
      platform: 'unsupported',
      displayName: 'Unsupported Scheme',
      statusLabel: 'Unsupported',
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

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

  const isDownloadable =
    platform === 'mock' ||
    platform === 'direct' ||
    platform === 'youtube' ||
    platform === 'instagram' ||
    platform === 'tiktok' ||
    platform === 'wikimedia' ||
    platform === 'internet-archive' ||
    platform === 'pexels';

  const isInspectOnly = platform === 'hls' || platform === 'dash';

  return {
    isValidUrl: true,
    platform,
    displayName: DISPLAY_NAMES[platform],
    statusLabel: isDownloadable ? 'Downloadable' : isInspectOnly ? 'Inspect Only' : 'Unsupported',
  };
}
