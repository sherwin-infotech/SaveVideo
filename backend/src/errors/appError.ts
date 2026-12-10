export type ErrorCode =
  | 'INVALID_URL'
  | 'UNSUPPORTED_SCHEME'
  | 'SSRF_BLOCKED'
  | 'REDIRECT_BLOCKED'
  | 'UNSUPPORTED_PLATFORM'
  | 'PROVIDER_NOT_IMPLEMENTED'
  | 'PROVIDER_UNAVAILABLE'
  | 'MEDIA_NOT_FOUND'
  | 'DOWNLOAD_NOT_AVAILABLE'
  | 'AUTH_REQUIRED'
  | 'LICENSE_RESTRICTED'
  | 'RATE_LIMITED'
  | 'FORMAT_NOT_FOUND'
  | 'UNSUPPORTED_MIME_TYPE'
  | 'FILE_TOO_LARGE'
  | 'MANIFEST_INVALID'
  | 'ACCESS_DENIED'
  | 'UPSTREAM_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'PROCESSING_TIMEOUT'
  | 'DOWNLOAD_NOT_FOUND'
  | 'DOWNLOAD_EXPIRED'
  | 'VALIDATION_ERROR'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly retryable: boolean;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode = 400,
    retryable = false,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}
