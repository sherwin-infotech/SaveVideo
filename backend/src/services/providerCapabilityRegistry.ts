import type { MediaProvider } from '../providers/types.js';
import type { ProviderCapabilities, ProviderDescriptor } from '../schemas/media.js';

export class ProviderCapabilityRegistry {
  private readonly providers = new Map<string, MediaProvider>();

  public register(provider: MediaProvider): void {
    this.providers.set(provider.id, provider);
  }

  public getCapabilities(providerId: string): ProviderCapabilities | null {
    const provider = this.providers.get(providerId);
    return provider ? provider.capabilities : null;
  }

  public listDescriptors(): ProviderDescriptor[] {
    return Array.from(this.providers.values()).map((provider) => ({
      provider: provider.id,
      name: provider.name,
      configured: provider.isConfigured ? provider.isConfigured() : true,
      supportedPlatforms: [...provider.supportedPlatforms],
      capabilities: { ...provider.capabilities },
    }));
  }
}
