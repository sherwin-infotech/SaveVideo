import { createReadStream } from 'node:fs';
import type { ReadStream } from 'node:fs';
import type { PreparedDownloadStream } from '../providers/types.js';
import type { PreparedDownloadResponse } from '../schemas/media.js';
import { TemporaryAssetManager } from './temporaryAssetManager.js';

export interface DownloadDeliveryResult {
  filename: string;
  mimeType: string;
  fileSizeBytes?: number;
  stream?: ReadStream;
  buffer?: Buffer;
  range?: { start: number; end: number; total: number };
  onComplete: () => Promise<void>;
}

export class DownloadDeliveryService {
  public readonly assetManager: TemporaryAssetManager;

  constructor(
    ttlSeconds: number,
    maxFileSizeBytes = 104_857_600,
    maxTotalStorageBytes = 524_288_000,
  ) {
    this.assetManager = new TemporaryAssetManager({
      ttlSeconds,
      maxFileSizeBytes,
      maxTotalStorageBytes,
    });
  }

  public async register(prepared: PreparedDownloadStream): Promise<PreparedDownloadResponse> {
    const size = prepared.fileSizeBytes ?? prepared.buffer?.byteLength ?? 0;
    const asset = this.assetManager.register({
      filename: prepared.filename,
      mimeType: prepared.mimeType,
      fileSizeBytes: size,
      filePath: prepared.tempFilePath,
      buffer: prepared.buffer,
      cleanup: prepared.cleanup,
    });

    return {
      assetId: asset.assetId,
      token: asset.assetId,
      filename: asset.filename,
      mimeType: asset.mimeType,
      fileSizeBytes: asset.fileSizeBytes,
      expiresAt: new Date(asset.expiresAtMs).toISOString(),
      downloadPath: `/api/v1/media/download/${asset.assetId}`,
    };
  }

  public async acquire(token: string, rangeHeader?: string): Promise<DownloadDeliveryResult> {
    const asset = await this.assetManager.consume(token);
    const onComplete = async () => {
      await asset.cleanup();
    };

    let parsedRange: { start: number; end: number; total: number } | undefined;
    if (rangeHeader && asset.fileSizeBytes > 0) {
      const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
      if (match) {
        const start = Number.parseInt(match[1] ?? '0', 10);
        const endRaw = match[2] ? Number.parseInt(match[2], 10) : asset.fileSizeBytes - 1;
        const end = Math.min(endRaw, asset.fileSizeBytes - 1);
        if (start >= 0 && start <= end) {
          parsedRange = { start, end, total: asset.fileSizeBytes };
        }
      }
    }

    if (asset.filePath) {
      return {
        filename: asset.filename,
        mimeType: asset.mimeType,
        fileSizeBytes: parsedRange
          ? parsedRange.end - parsedRange.start + 1
          : asset.fileSizeBytes,
        stream: createReadStream(
          asset.filePath,
          parsedRange ? { start: parsedRange.start, end: parsedRange.end } : undefined,
        ),
        range: parsedRange,
        onComplete,
      };
    }

    const buf = asset.buffer ?? Buffer.alloc(0);
    const sliced = parsedRange ? buf.subarray(parsedRange.start, parsedRange.end + 1) : buf;

    return {
      filename: asset.filename,
      mimeType: asset.mimeType,
      fileSizeBytes: sliced.byteLength,
      buffer: sliced,
      range: parsedRange,
      onComplete,
    };
  }

  public async sweepExpired(): Promise<number> {
    return this.assetManager.sweepExpired();
  }

  public async dispose(): Promise<void> {
    await this.assetManager.dispose();
  }
}
