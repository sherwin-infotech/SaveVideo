import { AppError } from '../errors/appError.js';
import { parseDashManifest } from '../providers/parsers/dashManifestParser.js';
import { parseHlsManifest } from '../providers/parsers/hlsManifestParser.js';
import type { MediaFormat } from '../schemas/media.js';
import type { NetworkSecurityGuard } from './networkSecurityGuard.js';

export interface ManifestInspectionResult {
  kind: 'hls' | 'dash';
  finalUrl: URL;
  durationSeconds?: number;
  formats: MediaFormat[];
  availabilityNote: string;
}

export class ManifestInspectionService {
  constructor(private readonly guard: NetworkSecurityGuard) {}

  public async inspectHls(url: URL, signal?: AbortSignal): Promise<ManifestInspectionResult> {
    const { response, finalUrl } = await this.guard.safeFetch(url.toString(), {
      method: 'GET',
      signal,
    });

    if (!response.ok) {
      throw new AppError(
        'UPSTREAM_ERROR',
        `Failed to fetch HLS manifest (status ${response.status}).`,
        502,
        response.status >= 500,
      );
    }

    const text = await this.guard.readTextWithLimit(response, 2 * 1024 * 1024);
    const parsed = await parseHlsManifest(text, finalUrl, this.guard);

    if (parsed.drmProtected) {
      throw new AppError(
        'LICENSE_RESTRICTED',
        'This HLS stream uses encryption/DRM and cannot be downloaded.',
        403,
      );
    }

    const formats: MediaFormat[] =
      parsed.kind === 'master'
        ? parsed.variants.map((v) => ({
            id: v.id,
            label: v.height ? `HLS Stream — ${v.height}p` : `HLS Stream (${v.id})`,
            quality: v.height ? `${v.height}p` : v.bandwidth ? `${Math.round(v.bandwidth / 1000)}kbps` : 'Adaptive',
            container: 'm3u8',
            mimeType: 'application/vnd.apple.mpegurl',
            hasVideo: true,
            hasAudio: true,
            downloadable: false,
            bitrateKbps: v.bandwidth ? Math.round(v.bandwidth / 1000) : undefined,
            width: v.width,
            height: v.height,
            note: 'Manifest inspection only; segmented HLS muxing is not enabled.',
          }))
        : [
            {
              id: 'hls-media-playlist',
              label: `HLS Media Playlist (${parsed.segmentCount} segments)`,
              quality: 'Playlist',
              container: 'm3u8',
              mimeType: 'application/vnd.apple.mpegurl',
              hasVideo: true,
              hasAudio: true,
              downloadable: false,
              note: 'Manifest inspection only; segmented HLS muxing is not enabled.',
            },
          ];

    return {
      kind: 'hls',
      finalUrl,
      durationSeconds: parsed.totalDurationSeconds,
      formats,
      availabilityNote: 'HLS manifest inspected safely. Segmented stream download is disabled unless a single-file direct source is provided.',
    };
  }

  public async inspectDash(url: URL, signal?: AbortSignal): Promise<ManifestInspectionResult> {
    const { response, finalUrl } = await this.guard.safeFetch(url.toString(), {
      method: 'GET',
      signal,
    });

    if (!response.ok) {
      throw new AppError(
        'UPSTREAM_ERROR',
        `Failed to fetch DASH manifest (status ${response.status}).`,
        502,
        response.status >= 500,
      );
    }

    const xml = await this.guard.readTextWithLimit(response, 2 * 1024 * 1024);
    const parsed = await parseDashManifest(xml, finalUrl, this.guard);

    if (parsed.drmProtected) {
      throw new AppError(
        'LICENSE_RESTRICTED',
        'This DASH manifest indicates DRM ContentProtection and cannot be downloaded.',
        403,
      );
    }

    const formats: MediaFormat[] = parsed.representations.map((rep) => {
      const isAudio = rep.mimeType.startsWith('audio/');
      return {
        id: `dash-${rep.id}`,
        label: rep.height
          ? `DASH ${isAudio ? 'Audio' : 'Video'} — ${rep.height}p`
          : `DASH ${isAudio ? 'Audio' : 'Video'} (${rep.id})`,
        quality: rep.height
          ? `${rep.height}p`
          : rep.bandwidth
            ? `${Math.round(rep.bandwidth / 1000)}kbps`
            : 'Adaptive',
        container: 'mpd',
        mimeType: rep.mimeType,
        hasVideo: !isAudio,
        hasAudio: true,
        downloadable: false,
        bitrateKbps: rep.bandwidth ? Math.round(rep.bandwidth / 1000) : undefined,
        width: rep.width,
        height: rep.height,
        note: 'Manifest inspection only; segmented DASH muxing is not enabled.',
      };
    });

    return {
      kind: 'dash',
      finalUrl,
      durationSeconds: parsed.durationSeconds,
      formats,
      availabilityNote: 'DASH MPD inspected safely. Segmented stream download is disabled unless a single-file direct source is provided.',
    };
  }
}
