import { AppError } from '../../errors/appError.js';
import type { NetworkSecurityGuard } from '../../services/networkSecurityGuard.js';

export interface HlsVariant {
  id: string;
  uri: string;
  bandwidth?: number;
  width?: number;
  height?: number;
  codecs?: string;
}

export interface HlsParseResult {
  kind: 'master' | 'media';
  drmProtected: boolean;
  variants: HlsVariant[];
  segmentCount: number;
  totalDurationSeconds?: number;
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const key = match[1];
    const value = match[3] ?? match[4] ?? '';
    if (key) {
      attrs[key] = value.trim();
    }
  }
  return attrs;
}

export async function parseHlsManifest(
  content: string,
  baseUrl: URL,
  guard: NetworkSecurityGuard,
): Promise<HlsParseResult> {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines[0] !== '#EXTM3U') {
    throw new AppError('MANIFEST_INVALID', 'Invalid HLS manifest: missing #EXTM3U header.', 422);
  }

  let drmProtected = false;
  const variants: HlsVariant[] = [];
  let segmentCount = 0;
  let totalDurationSeconds = 0;
  let hasDuration = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;

    if (line.startsWith('#EXT-X-KEY:') || line.startsWith('#EXT-X-SESSION-KEY:')) {
      const attrs = parseAttributes(line.slice(line.indexOf(':') + 1));
      const method = (attrs['METHOD'] ?? '').toUpperCase();
      if (method && method !== 'NONE') {
        drmProtected = true;
      }
      if (attrs['URI']) {
        const keyUrl = new URL(attrs['URI'], baseUrl).toString();
        await guard.validateUrl(keyUrl);
      }
      continue;
    }

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const attrs = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
      const nextLine = lines[i + 1];
      if (!nextLine || nextLine.startsWith('#')) {
        throw new AppError(
          'MANIFEST_INVALID',
          'Invalid HLS master playlist: #EXT-X-STREAM-INF missing variant URI.',
          422,
        );
      }

      const resolvedUri = new URL(nextLine, baseUrl).toString();
      await guard.validateUrl(resolvedUri);

      const bandwidth = attrs['BANDWIDTH'] ? Number.parseInt(attrs['BANDWIDTH'], 10) : undefined;
      let width: number | undefined;
      let height: number | undefined;
      if (attrs['RESOLUTION']) {
        const [wRaw, hRaw] = attrs['RESOLUTION'].toLowerCase().split('x');
        const w = Number.parseInt(wRaw ?? '', 10);
        const h = Number.parseInt(hRaw ?? '', 10);
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
          width = w;
          height = h;
        }
      }

      variants.push({
        id: `hls-${variants.length + 1}-${height ? `${height}p` : 'stream'}`,
        uri: resolvedUri,
        bandwidth: Number.isFinite(bandwidth) ? bandwidth : undefined,
        width,
        height,
        codecs: attrs['CODECS'],
      });
      i += 1;
      continue;
    }

    if (line.startsWith('#EXTINF:')) {
      const rawDur = line.slice('#EXTINF:'.length).split(',')[0] ?? '';
      const dur = Number.parseFloat(rawDur);
      if (Number.isFinite(dur) && dur >= 0) {
        totalDurationSeconds += dur;
        hasDuration = true;
      }
      continue;
    }

    if (!line.startsWith('#')) {
      const segmentUrl = new URL(line, baseUrl).toString();
      await guard.validateUrl(segmentUrl);
      segmentCount += 1;
    }
  }

  if (variants.length === 0 && segmentCount === 0) {
    throw new AppError(
      'MANIFEST_INVALID',
      'HLS manifest contains neither stream variants nor media segments.',
      422,
    );
  }

  return {
    kind: variants.length > 0 ? 'master' : 'media',
    drmProtected,
    variants,
    segmentCount,
    totalDurationSeconds: hasDuration ? Math.round(totalDurationSeconds) : undefined,
  };
}
