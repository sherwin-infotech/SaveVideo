import { randomUUID } from 'node:crypto';
import { AppError } from '../errors/appError.js';
import type { PreparedDownloadResponse } from '../schemas/media.js';
import type { DownloadProgress } from '../providers/types.js';
import type { MediaProcessingService } from './mediaProcessingService.js';

export type DownloadJobStatus = 'preparing' | 'ready' | 'error' | 'cancelled';

export interface DownloadJobError {
  code: string;
  message: string;
  retryable: boolean;
}

export interface DownloadJobSnapshot {
  jobId: string;
  status: DownloadJobStatus;
  /** Completion percentage, 0-100. */
  progress: number;
  stage: string;
  createdAt: string;
  ticket?: PreparedDownloadResponse;
  error?: DownloadJobError;
}

interface JobRecord {
  jobId: string;
  status: DownloadJobStatus;
  progress: number;
  stage: string;
  controller: AbortController;
  createdAt: number;
  ticket?: PreparedDownloadResponse;
  error?: DownloadJobError;
  removalTimer?: NodeJS.Timeout;
}

const ACTIVE_STAGE = 'Preparing download';
const TERMINAL_JOB_TTL_MS = 5 * 60 * 1000;
const CANCELLED_JOB_TTL_MS = 30 * 1000;

/**
 * Tracks long-running prepare jobs so the browser can poll progress and cancel.
 * Each job owns one AbortController; aborting it kills the yt-dlp process tree
 * and lets the provider delete its temporary directory.
 */
export class DownloadJobService {
  private readonly jobs = new Map<string, JobRecord>();

  constructor(
    private readonly processingService: MediaProcessingService,
    private readonly maxJobs = 100,
  ) {}

  public start(url: string, formatId: string, customFilename?: string): DownloadJobSnapshot {
    this.pruneOverflow();

    const jobId = randomUUID();
    const job: JobRecord = {
      jobId,
      status: 'preparing',
      progress: 0,
      stage: ACTIVE_STAGE,
      controller: new AbortController(),
      createdAt: Date.now(),
    };
    this.jobs.set(jobId, job);

    void this.run(job, url, formatId, customFilename);
    return this.snapshot(job);
  }

  public get(jobId: string): DownloadJobSnapshot | undefined {
    const job = this.jobs.get(jobId);
    return job ? this.snapshot(job) : undefined;
  }

  public cancel(jobId: string): DownloadJobSnapshot | undefined {
    const job = this.jobs.get(jobId);
    if (!job) return undefined;

    if (job.status === 'preparing') {
      job.status = 'cancelled';
      job.stage = 'Cancelled';
      job.progress = 0;
      job.controller.abort();
      this.scheduleRemoval(job, CANCELLED_JOB_TTL_MS);
    }

    return this.snapshot(job);
  }

  public async dispose(): Promise<void> {
    for (const job of this.jobs.values()) {
      if (job.removalTimer) clearTimeout(job.removalTimer);
      if (job.status === 'preparing') {
        job.controller.abort();
      }
    }
    this.jobs.clear();
  }

  private async run(
    job: JobRecord,
    url: string,
    formatId: string,
    customFilename: string | undefined,
  ): Promise<void> {
    const onProgress = (progress: DownloadProgress): void => {
      if (job.status !== 'preparing') return;
      if (typeof progress.percent === 'number' && Number.isFinite(progress.percent)) {
        job.progress = Math.max(job.progress, Math.min(100, Math.round(progress.percent)));
      }
      if (progress.stage) {
        job.stage = progress.stage;
      }
    };

    try {
      const ticket = await this.processingService.prepare(
        url,
        formatId,
        job.controller.signal,
        customFilename,
        onProgress,
      );

      if (job.status === 'cancelled') return;

      job.ticket = ticket;
      job.progress = 100;
      job.stage = 'Ready to download';
      job.status = 'ready';
      this.scheduleRemoval(job, TERMINAL_JOB_TTL_MS);
    } catch (error) {
      if (job.status === 'cancelled') return;

      job.status = 'error';
      job.stage = 'Failed';
      job.error =
        error instanceof AppError
          ? {
              code: error.code,
              message: error.message,
              retryable: error.retryable,
            }
          : {
              code: 'INTERNAL_ERROR',
              message: 'An unexpected error occurred while preparing this download.',
              retryable: true,
            };
      this.scheduleRemoval(job, TERMINAL_JOB_TTL_MS);
    }
  }

  private scheduleRemoval(job: JobRecord, ttlMs: number): void {
    if (job.removalTimer) clearTimeout(job.removalTimer);
    job.removalTimer = setTimeout(() => {
      this.jobs.delete(job.jobId);
    }, ttlMs);
    // Do not keep the event loop alive only for job bookkeeping.
    job.removalTimer.unref?.();
  }

  private pruneOverflow(): void {
    if (this.jobs.size < this.maxJobs) return;

    for (const [jobId, job] of this.jobs) {
      if (this.jobs.size < this.maxJobs) break;
      if (job.status === 'preparing') continue;
      if (job.removalTimer) clearTimeout(job.removalTimer);
      this.jobs.delete(jobId);
    }
  }

  private snapshot(job: JobRecord): DownloadJobSnapshot {
    const snapshot: DownloadJobSnapshot = {
      jobId: job.jobId,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      createdAt: new Date(job.createdAt).toISOString(),
    };
    if (job.ticket) snapshot.ticket = job.ticket;
    if (job.error) snapshot.error = job.error;
    return snapshot;
  }
}
