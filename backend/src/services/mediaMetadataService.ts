import crypto from 'node:crypto';
import { MediaMetadataSchema, type MediaMetadata } from '../schemas/media.js';
import type { PlatformDetector } from './platformDetector.js';
import type { ProviderRegistry } from './providerRegistry.js';
import type { UrlValidator } from './urlValidator.js';

export class MediaMetadataService {
  constructor(
    private readonly urlValidator: UrlValidator,
    private readonly platformDetector: PlatformDetector,
    private readonly providerRegistry: ProviderRegistry,
  ) {}

  public async inspect(rawUrl: string, signal?: AbortSignal): Promise<MediaMetadata> {
    const requestId = crypto.randomUUID();
    const validatedUrl = await this.urlValidator.validate(rawUrl);
    const detection = this.platformDetector.detect(validatedUrl);
    const provider = this.providerRegistry.resolve(validatedUrl, detection.platform);

    const metadata = await provider.extractMetadata(validatedUrl, requestId, signal);
    return MediaMetadataSchema.parse(metadata);
  }
}
