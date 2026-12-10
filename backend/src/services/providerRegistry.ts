import { AppError } from '../errors/appError.js';
import type { MediaProvider } from '../providers/types.js';
import type { PlatformId, ProviderCapabilities } from '../schemas/media.js';

export class ProviderRegistry {
  private readonly providers: MediaProvider[] = [];

  public register(provider: MediaProvider): void {
    const existing = this.providers.find((p) => p.id === provider.id);
    if (existing) {
      throw new Error(`Provider with id "${provider.id}" is already registered.`);
    }
    this.providers.push(provider);
  }

  public resolve(url: URL, platform: PlatformId): MediaProvider {
    if (platform === 'unsupported') {
      throw new AppError(
        'UNSUPPORTED_PLATFORM',
        'This URL is not from a supported platform or direct media file.',
        422,
      );
    }

    const match = this.providers.find((provider) => provider.canHandle(url, platform));
    if (!match) {
      throw new AppError(
        'PROVIDER_NOT_IMPLEMENTED',
        `Platform "${platform}" is recognized, but no extraction provider is enabled for it.`,
        501,
      );
    }

    return match;
  }

  public listProviders(): ReadonlyArray<{
    id: string;
    name: string;
    configured: boolean;
    supportedPlatforms: ReadonlyArray<PlatformId>;
    capabilities: ProviderCapabilities;
  }> {
    return this.providers.map((p) => ({
      id: p.id,
      name: p.name,
      configured: p.isConfigured ? p.isConfigured() : true,
      supportedPlatforms: p.supportedPlatforms,
      capabilities: p.capabilities,
    }));
  }
}
