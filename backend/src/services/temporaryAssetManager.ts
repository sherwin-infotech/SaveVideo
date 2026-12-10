import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '../errors/appError.js';
import { sanitizeFilename } from './networkSecurityGuard.js';

export interface TemporaryAsset {
  assetId: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  filePath?: string;
  buffer?: Buffer;
  expiresAtMs: number;
  cleanup: () => Promise<void>;
}

export interface TemporaryAssetManagerOptions {
  ttlSeconds: number;
  maxFileSizeBytes: number;
  maxTotalStorageBytes: number;
}

export class TemporaryAssetManager {
  private readonly assets = new Map<string, TemporaryAsset>();
  private readonly ttlMs: number;
  private readonly maxFileSizeBytes: number;
  private readonly maxTotalStorageBytes: number;
  private readonly sweepTimer: NodeJS.Timeout;
  private currentTrackedBytes = 0;

  constructor(options: TemporaryAssetManagerOptions) {
    this.ttlMs = options.ttlSeconds * 1000;
    this.maxFileSizeBytes = options.maxFileSizeBytes;
    this.maxTotalStorageBytes = options.maxTotalStorageBytes;
    this.sweepTimer = setInterval(() => {
      void this.sweepExpired();
    }, Math.min(30_000, Math.max(5_000, this.ttlMs / 2)));
    this.sweepTimer.unref();
  }

  public async createTempFileLocation(
    rawFilename: string,
    ext: string,
  ): Promise<{ dir: string; filePath: string; safeFilename: string }> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'savevideo-asset-'));
    const safeFilename = sanitizeFilename(rawFilename, ext);
    const filePath = path.join(dir, `${crypto.randomUUID()}-${safeFilename}`);
    return { dir, filePath, safeFilename };
  }

  public register(params: {
    filename: string;
    mimeType: string;
    fileSizeBytes: number;
    filePath?: string;
    buffer?: Buffer;
    cleanup?: () => Promise<void>;
  }): TemporaryAsset {
    if (params.fileSizeBytes > this.maxFileSizeBytes) {
      throw new AppError('FILE_TOO_LARGE', 'Asset exceeds maximum allowed file size.', 413);
    }

    if (this.currentTrackedBytes + params.fileSizeBytes > this.maxTotalStorageBytes) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        'Temporary media storage capacity is currently full. Please retry shortly.',
        503,
        true,
      );
    }

    const assetId = crypto.randomBytes(24).toString('base64url');
    const expiresAtMs = Date.now() + this.ttlMs;

    const cleanup = async () => {
      if (params.cleanup) {
        await params.cleanup().catch(() => undefined);
      } else if (params.filePath) {
        await fs.rm(path.dirname(params.filePath), { recursive: true, force: true }).catch(() => undefined);
      }
    };

    const asset: TemporaryAsset = {
      assetId,
      filename: sanitizeFilename(params.filename),
      mimeType: params.mimeType,
      fileSizeBytes: params.fileSizeBytes,
      filePath: params.filePath,
      buffer: params.buffer,
      expiresAtMs,
      cleanup,
    };

    this.assets.set(assetId, asset);
    this.currentTrackedBytes += params.fileSizeBytes;
    return asset;
  }

  public async consume(assetId: string): Promise<TemporaryAsset> {
    const asset = this.assets.get(assetId);
    if (!asset) {
      throw new AppError('DOWNLOAD_NOT_FOUND', 'Download link not found or already consumed.', 404);
    }

    this.assets.delete(assetId);
    this.currentTrackedBytes = Math.max(0, this.currentTrackedBytes - asset.fileSizeBytes);

    if (Date.now() > asset.expiresAtMs) {
      await asset.cleanup();
      throw new AppError(
        'DOWNLOAD_EXPIRED',
        'This temporary download link has expired. Please prepare the download again.',
        410,
      );
    }

    return asset;
  }

  public async sweepExpired(): Promise<number> {
    const now = Date.now();
    let removed = 0;

    for (const [assetId, asset] of this.assets.entries()) {
      if (now > asset.expiresAtMs) {
        this.assets.delete(assetId);
        this.currentTrackedBytes = Math.max(0, this.currentTrackedBytes - asset.fileSizeBytes);
        removed += 1;
        await asset.cleanup();
      }
    }

    return removed;
  }

  public getStats(): { activeAssets: number; trackedBytes: number; maxBytes: number } {
    return {
      activeAssets: this.assets.size,
      trackedBytes: this.currentTrackedBytes,
      maxBytes: this.maxTotalStorageBytes,
    };
  }

  public async dispose(): Promise<void> {
    clearInterval(this.sweepTimer);
    for (const [assetId, asset] of this.assets.entries()) {
      this.assets.delete(assetId);
      this.currentTrackedBytes = Math.max(0, this.currentTrackedBytes - asset.fileSizeBytes);
      await asset.cleanup();
    }
  }
}
