import {
  NetworkSecurityGuard,
  isBlockedHostname,
  isPrivateOrReservedIp,
  type NetworkSecurityGuardOptions,
} from './networkSecurityGuard.js';

export { isBlockedHostname, isPrivateOrReservedIp };
export type UrlValidatorOptions = NetworkSecurityGuardOptions;

export class UrlValidator {
  public readonly guard: NetworkSecurityGuard;

  constructor(options: UrlValidatorOptions = {}) {
    this.guard = new NetworkSecurityGuard(options);
  }

  public validateSyntax(rawUrl: string): URL {
    return this.guard.validateSyntax(rawUrl);
  }

  public async validate(rawUrl: string): Promise<URL> {
    return this.guard.validateUrl(rawUrl);
  }

  public async safeFetch(
    rawUrl: string,
    init: RequestInit = {},
  ): Promise<{ response: Response; finalUrl: URL }> {
    return this.guard.safeFetch(rawUrl, init);
  }
}
