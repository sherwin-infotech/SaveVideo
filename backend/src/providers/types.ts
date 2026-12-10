import type {
  MediaMetadata,
  PlatformId,
  ProviderCapabilities,
} from '../schemas/media.js';

export interface PreparedDownloadStream {
  filename: string;
  mimeType: string;
  fileSizeBytes?: number;
  tempFilePath?: string;
  buffer?: Buffer;
  cleanup?: () => Promise<void>;
}

export interface MediaProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedPlatforms: ReadonlyArray<PlatformId>;
  readonly capabilities: ProviderCapabilities;
  isConfigured?(): boolean;
  canHandle(url: URL, platform: PlatformId): boolean;
  extractMetadata(url: URL, requestId: string, signal?: AbortSignal): Promise<MediaMetadata>;
  prepareDownload(
    url: URL,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
  ): Promise<PreparedDownloadStream>;
}
