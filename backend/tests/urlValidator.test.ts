import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors/appError.js';
import { isBlockedHostname, isPrivateOrReservedIp, UrlValidator } from '../src/services/urlValidator.js';

describe('UrlValidator & SSRF protection', () => {
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  const validator = new UrlValidator({ dnsLookup: publicDns });

  it('accepts valid public HTTP and HTTPS URLs', async () => {
    const parsed = await validator.validate('https://example.com/video.mp4');
    expect(parsed.hostname).toBe('example.com');
    expect(parsed.protocol).toBe('https:');
  });

  it('rejects non-HTTP(S) schemes', async () => {
    await expect(validator.validate('file:///etc/passwd')).rejects.toMatchObject({
      code: 'UNSUPPORTED_SCHEME',
    });
    await expect(validator.validate('ftp://example.com/file.mp4')).rejects.toMatchObject({
      code: 'UNSUPPORTED_SCHEME',
    });
    await expect(validator.validate('javascript:alert(1)')).rejects.toMatchObject({
      code: 'UNSUPPORTED_SCHEME',
    });
  });

  it('rejects URLs with embedded credentials', async () => {
    await expect(validator.validate('https://user:pass@example.com/video.mp4')).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
  });

  it('blocks localhost and internal hostnames', async () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('api.internal')).toBe(true);
    expect(isBlockedHostname('printer.local')).toBe(true);
    expect(isBlockedHostname('metadata.google.internal')).toBe(true);

    await expect(validator.validate('http://localhost:3000/test')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
    await expect(validator.validate('http://service.internal/secret')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
  });

  it('blocks private, loopback, link-local, and reserved IPv4/IPv6 addresses', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    await expect(validator.validate('http://127.0.0.1/admin')).rejects.toBeInstanceOf(AppError);
    await expect(validator.validate('http://169.254.169.254/latest/meta-data')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
    await expect(validator.validate('http://[::1]:8080/')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
  });

  it('blocks hostnames whose DNS resolves to a private IP', async () => {
    const rebindingValidator = new UrlValidator({
      dnsLookup: async () => [{ address: '10.10.0.5', family: 4 }],
    });

    await expect(rebindingValidator.validate('https://rebind.example.com/video.mp4')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
  });
});
