import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { AppError } from '../errors/appError.js';

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({ address: entry.address, family: entry.family }));
};

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa'];

const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'x-api-key', 'proxy-authorization']);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return -1;
  }
  return (((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0);
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt < 0 || ipInt < 0) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? '';

  if (net.isIPv4(ip)) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt < 0) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '10.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '100.64.0.0', 10) ||
      inIpv4Cidr(ipInt, '127.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '169.254.0.0', 16) ||
      inIpv4Cidr(ipInt, '172.16.0.0', 12) ||
      inIpv4Cidr(ipInt, '192.0.0.0', 24) ||
      inIpv4Cidr(ipInt, '192.0.2.0', 24) ||
      inIpv4Cidr(ipInt, '192.168.0.0', 16) ||
      inIpv4Cidr(ipInt, '198.18.0.0', 15) ||
      inIpv4Cidr(ipInt, '198.51.100.0', 24) ||
      inIpv4Cidr(ipInt, '203.0.113.0', 24) ||
      inIpv4Cidr(ipInt, '224.0.0.0', 4) ||
      inIpv4Cidr(ipInt, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIp(mapped);
      }
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0] ?? '', 16);
        const lo = Number.parseInt(hexParts[1] ?? '', 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrReservedIp(ipv4);
        }
      }
      return true;
    }

    const firstHextet = Number.parseInt(ip.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8
    return false;
  }

  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) return true;
  if (BLOCKED_HOSTNAMES.has(normalized)) return true;
  return BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

export function sanitizeFilename(rawName: string, fallbackExt = 'bin'): string {
  const base = path.posix.basename(rawName.replace(/\\/g, '/'));
  const stripped = base
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^[._-]+/, '');

  if (!stripped) {
    return `savevideo-media.${fallbackExt}`;
  }
  return stripped.slice(0, 120);
}

export function stripSensitiveHeaders(headers?: RequestInit['headers']): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!headers) return clean;
  const entries = headers instanceof Headers ? Array.from(headers.entries()) : Object.entries(headers);
  for (const [key, value] of entries) {
    if (!SENSITIVE_HEADERS.has(key.toLowerCase()) && typeof value === 'string') {
      clean[key] = value;
    }
  }
  return clean;
}

export interface NetworkSecurityGuardOptions {
  dnsLookup?: DnsLookupFn;
  skipDnsCheckForHosts?: Set<string>;
  maxUrlLength?: number;
  fetchTimeoutMs?: number;
  maxRedirects?: number;
  allowedPorts?: Set<number>;
  maxResponseBytes?: number;
}

export class NetworkSecurityGuard {
  private readonly dnsLookup: DnsLookupFn;
  private readonly skipDnsCheckForHosts: Set<string>;
  private readonly maxUrlLength: number;
  private readonly fetchTimeoutMs: number;
  private readonly maxRedirects: number;
  private readonly allowedPorts: Set<number>;
  private readonly maxResponseBytes: number;

  constructor(options: NetworkSecurityGuardOptions = {}) {
    this.dnsLookup = options.dnsLookup ?? defaultDnsLookup;
    this.skipDnsCheckForHosts = options.skipDnsCheckForHosts ?? new Set(['demo.savevideo.dev']);
    this.maxUrlLength = options.maxUrlLength ?? 2048;
    this.fetchTimeoutMs = options.fetchTimeoutMs ?? 10_000;
    this.maxRedirects = options.maxRedirects ?? 3;
    this.allowedPorts = options.allowedPorts ?? new Set([80, 443]);
    this.maxResponseBytes = options.maxResponseBytes ?? 5 * 1024 * 1024;
  }

  public validateSyntax(rawUrl: string): URL {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > this.maxUrlLength) {
      throw new AppError(
        'INVALID_URL',
        'Please provide a valid HTTP or HTTPS URL within 2048 characters.',
        400,
      );
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new AppError('INVALID_URL', 'The provided URL is malformed.', 400);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AppError(
        'UNSUPPORTED_SCHEME',
        'Only http:// and https:// URLs are supported.',
        400,
      );
    }

    if (parsed.username || parsed.password) {
      throw new AppError(
        'INVALID_URL',
        'URLs containing embedded credentials are not allowed.',
        400,
      );
    }

    if (!parsed.hostname) {
      throw new AppError('INVALID_URL', 'URL must include a valid hostname.', 400);
    }

    return parsed;
  }

  public async validateUrl(rawUrl: string): Promise<URL> {
    const parsed = this.validateSyntax(rawUrl);
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    if (isBlockedHostname(hostname)) {
      throw new AppError(
        'SSRF_BLOCKED',
        'Access to localhost or internal network hostnames is blocked.',
        403,
      );
    }

    if (net.isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) {
        throw new AppError(
          'SSRF_BLOCKED',
          'Access to private, loopback, or reserved IP addresses is blocked.',
          403,
        );
      }
    }

    const effectivePort = parsed.port
      ? Number.parseInt(parsed.port, 10)
      : parsed.protocol === 'https:'
        ? 443
        : 80;

    if (!this.allowedPorts.has(effectivePort)) {
      throw new AppError(
        'ACCESS_DENIED',
        `Outbound port ${effectivePort} is not permitted.`,
        403,
      );
    }

    if (net.isIP(hostname)) {
      return parsed;
    }

    if (this.skipDnsCheckForHosts.has(hostname)) {
      return parsed;
    }

    let resolved: Array<{ address: string; family: number }>;
    try {
      resolved = await this.dnsLookup(hostname);
    } catch {
      throw new AppError(
        'UPSTREAM_ERROR',
        'Could not resolve the target hostname. Please check the URL and try again.',
        422,
        true,
      );
    }

    if (resolved.length === 0) {
      throw new AppError(
        'UPSTREAM_ERROR',
        'Target hostname did not resolve to any IP address.',
        422,
        true,
      );
    }

    for (const record of resolved) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new AppError(
          'SSRF_BLOCKED',
          'The target hostname resolves to a private or reserved network address.',
          403,
        );
      }
    }

    return parsed;
  }

  public async safeFetch(
    rawUrl: string,
    init: RequestInit & { preserveAuthOnSameOrigin?: boolean } = {},
  ): Promise<{ response: Response; finalUrl: URL }> {
    let currentUrl = await this.validateUrl(rawUrl);
    const initialOrigin = currentUrl.origin;
    let redirects = 0;

    while (true) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.fetchTimeoutMs);
      const signal = init.signal
        ? AbortSignal.any([init.signal, controller.signal])
        : controller.signal;

      const isSameOrigin = currentUrl.origin === initialOrigin;
      const headers =
        init.preserveAuthOnSameOrigin && isSameOrigin
          ? init.headers
          : stripSensitiveHeaders(init.headers);

      let response: Response;
      try {
        response = await fetch(currentUrl.toString(), {
          ...init,
          headers,
          redirect: 'manual',
          signal,
        });
      } catch (error) {
        clearTimeout(timeout);
        if (error instanceof Error && error.name === 'AbortError') {
          throw new AppError(
            'PROCESSING_TIMEOUT',
            'The remote media server took too long to respond.',
            504,
            true,
          );
        }
        throw new AppError(
          'UPSTREAM_ERROR',
          'Unable to reach the remote media server.',
          502,
          true,
        );
      } finally {
        clearTimeout(timeout);
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new AppError(
            'REDIRECT_BLOCKED',
            'Upstream server returned an invalid redirect.',
            502,
          );
        }

        if (redirects >= this.maxRedirects) {
          throw new AppError(
            'REDIRECT_BLOCKED',
            `Exceeded maximum redirect limit (${this.maxRedirects}).`,
            502,
          );
        }

        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await this.validateUrl(nextUrl);
        redirects += 1;
        continue;
      }

      return { response, finalUrl: currentUrl };
    }
  }

  public async readTextWithLimit(
    response: Response,
    maxBytes = this.maxResponseBytes,
  ): Promise<string> {
    if (!response.body) {
      return '';
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new AppError(
            'FILE_TOO_LARGE',
            `Response exceeds maximum allowed size of ${Math.round(maxBytes / 1024)} KB.`,
            413,
          );
        }
        chunks.push(value);
      }
    }

    return Buffer.concat(chunks).toString('utf8');
  }
}
