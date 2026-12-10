import { PreparedDownloadResponseSchema, type PreparedDownloadResponse } from '../schemas/media.js';
import type { DownloadDeliveryService } from './downloadDeliveryService.js';
import type { PlatformDetector } from './platformDetector.js';
import type { ProviderRegistry } from './providerRegistry.js';
import type { DownloadProgress } from '../providers/types.js';
import type { UrlValidator } from './urlValidator.js';

export class MediaProcessingService {
  constructor(
    private readonly urlValidator: UrlValidator,
    private readonly platformDetector: PlatformDetector,
    private readonly providerRegistry: ProviderRegistry,
    private readonly downloadDeliveryService: DownloadDeliveryService,
  ) {}

  public async prepare(
    rawUrl: string,
    formatId: string,
    signal?: AbortSignal,
    customFilename?: string,
    onProgress?: (progress: DownloadProgress) => void,
  ): Promise<PreparedDownloadResponse> {
    const validatedUrl = await this.urlValidator.validate(rawUrl);
    const detection = this.platformDetector.detect(validatedUrl);
    const provider = this.providerRegistry.resolve(validatedUrl, detection.platform);

    const prepared = await provider.prepareDownload(
      validatedUrl,
      formatId,
      signal,
      customFilename,
      onProgress,
    );
    const ticket = await this.downloadDeliveryService.register(prepared);

    return PreparedDownloadResponseSchema.parse(ticket);
  }
}
