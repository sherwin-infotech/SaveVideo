import type { MediaMetadata, PlatformId, ProviderCapabilities } from '../schemas/media.js';
import type { UrlValidator } from '../services/urlValidator.js';
import { InternetArchiveProvider } from './internetArchiveProvider.js';
import { PexelsProvider } from './pexelsProvider.js';
import type { MediaProvider, PreparedDownloadStream } from './types.js';
import { WikimediaProvider } from './wikimediaProvider.js';

/**
 * Shared orchestration layer for open-license media adapters
 * (Wikimedia Commons, Internet Archive, Pexels).
 */
export class OpenMediaProvider implements MediaProvider {
  public readonly id = 'open-media-provider';
  public readonly name = 'Open-License Media Orchestrator';
  public readonly supportedPlatforms: ReadonlyArray<PlatformId> = [
    'wikimedia',
    'internet-archive',
    'pexels',
  ];
  public readonly capabilities: ProviderCapabilities = {
    metadata: true,
    preview: true,
    download: true,
    authentication: false,
    batchInspection: true,
  };

  private readonly adapters: MediaProvider[];

  constructor(urlValidator: UrlValidator, maxFileSizeBytes: number, pexelsApiKey?: string) {
    this.adapters = [
      new WikimediaProvider(urlValidator, maxFileSizeBytes),
      new InternetArchiveProvider(urlValidator, maxFileSizeBytes),
      new PexelsProvider(urlValidator, maxFileSizeBytes, pexelsApiKey),
    ];
  }

  public canHandle(url: URL, platform: PlatformId): boolean {
    return this.adapters.some((adapter) => adapter.canHandle(url, platform));
  }

  private resolveAdapter(url: URL, platform: PlatformId): MediaProvider {
    const adapter = this.adapters.find((a) => a.canHandle(url, platform));
    if (!adapter) {
      throw new Error(`No open-media adapter found for platform "${platform}".`);
    }
    return adapter;
  }

  public async extractMetadata(
    url: URL,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<MediaMetadata> {
    const platform: PlatformId = url.hostname.toLowerCase().includes('wikimedia')
      ? 'wikimedia'
      : url.hostname.toLowerCase().includes('archive.org')
        ? 'internet-archive'
        : 'pexels';
    return this.resolveAdapter(url, platform).extractMetadata(url, requestId, signal);
  }

  public async prepareDownload(
    url: URL,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
  ): Promise<PreparedDownloadStream> {
    const platform: PlatformId = url.hostname.toLowerCase().includes('wikimedia')
      ? 'wikimedia'
      : url.hostname.toLowerCase().includes('archive.org')
        ? 'internet-archive'
        : 'pexels';
    return this.resolveAdapter(url, platform).prepareDownload(url, formatId, signal, customFilename);
  }
}
