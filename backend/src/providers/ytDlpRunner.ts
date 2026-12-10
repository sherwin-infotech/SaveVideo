import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import { AppError } from '../errors/appError.js';

export interface YtDlpFormat {
  format_id: string;
  ext?: string;
  vcodec?: string;
  acodec?: string;
  height?: number;
  width?: number;
  filesize?: number;
  filesize_approx?: number;
  tbr?: number;
  abr?: number;
  format_note?: string;
  protocol?: string;
}

export interface YtDlpInfo {
  id: string;
  title: string;
  description?: string;
  uploader?: string;
  channel?: string;
  duration?: number;
  thumbnail?: string;
  thumbnails?: Array<{ url?: string; preference?: number }>;
  formats?: YtDlpFormat[];
  webpage_url?: string;
  ext?: string;
}

export interface YtDlpDownloadOptions {
  url: string;
  selector: string;
  outputTemplate: string;
  audioOnly: boolean;
  maxFileSizeBytes: number;
  /** Optional yt-dlp format sort expression, e.g. "res:720". */
  sort?: string;
  signal?: AbortSignal;
}

/**
 * Thin abstraction over the yt-dlp binary so provider logic can be tested
 * without spawning a real download.
 */
export interface YtDlpToolRunner {
  probe(url: string, signal?: AbortSignal): Promise<YtDlpInfo>;
  download(options: YtDlpDownloadOptions): Promise<void>;
}

interface SpawnOutput {
  stdout: string;
  stderr: string;
}

const require = createRequire(import.meta.url);

function resolveYtDlpPath(): string {
  if (process.env.YT_DLP_PATH && process.env.YT_DLP_PATH.trim()) {
    return process.env.YT_DLP_PATH.trim();
  }

  try {
    const packageJsonPath = require.resolve('youtube-dl-exec/package.json');
    return path.join(
      path.dirname(packageJsonPath),
      'bin',
      process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp',
    );
  } catch {
    return process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  }
}

const DEFAULT_YT_DLP_PATH = resolveYtDlpPath();
const FFMPEG_PATH =
  ffmpegStatic && typeof ffmpegStatic === 'string' ? ffmpegStatic : undefined;

export function isYtDlpAvailable(): boolean {
  if (process.env.YT_DLP_PATH?.trim()) return true;
  return existsSync(DEFAULT_YT_DLP_PATH);
}

function killProcessTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.killed) return;

  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    }).unref();
    return;
  }

  child.kill('SIGKILL');
}

function mapYtDlpError(stderr: string, url: string): AppError {
  const message = stderr.trim();
  const lower = message.toLowerCase();
  let isYouTube = false;
  try {
    isYouTube = /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(new URL(url).hostname);
  } catch {
    isYouTube = false;
  }

  if (lower.includes('sign in to confirm') || lower.includes('not a bot')) {
    return new AppError(
      'PROVIDER_UNAVAILABLE',
      'The platform is asking this server to verify it is not a bot. Set YT_DLP_COOKIES_FROM_BROWSER or YT_DLP_COOKIES_FILE on the backend, or try again later.',
      503,
      true,
    );
  }

  if (
    lower.includes('rate-limit reached') ||
    lower.includes('login required') ||
    lower.includes('checkpoint required') ||
    lower.includes('requested content is not available')
  ) {
    return new AppError(
      'PROVIDER_UNAVAILABLE',
      'The platform requires authentication or is rate-limiting this server. Set YT_DLP_COOKIES_FROM_BROWSER or YT_DLP_COOKIES_FILE on the backend and retry.',
      503,
      true,
    );
  }

  if (lower.includes('private video') || lower.includes('members-only') || lower.includes('private account')) {
    return new AppError('ACCESS_DENIED', 'This media is private or members-only.', 403);
  }

  if (lower.includes('confirm your age') || lower.includes('age-restricted')) {
    return new AppError(
      'ACCESS_DENIED',
      'This media is age-restricted and cannot be downloaded without sign-in cookies.',
      403,
    );
  }

  if (lower.includes('requested format is not available')) {
    return new AppError(
      'FORMAT_NOT_FOUND',
      'The selected quality is not available for this media. Re-inspect the URL and pick another option.',
      400,
    );
  }

  if (lower.includes('no video') && lower.includes('post')) {
    return new AppError(
      'MEDIA_NOT_FOUND',
      'This post does not contain a downloadable video.',
      404,
    );
  }

  if (
    lower.includes('video unavailable') ||
    lower.includes('does not exist') ||
    lower.includes('has been removed') ||
    lower.includes('not available')
  ) {
    return new AppError(
      'MEDIA_NOT_FOUND',
      'This media is unavailable, deleted, or blocked in this region.',
      404,
    );
  }

  if (lower.includes('larger than max-filesize') || lower.includes('file is larger')) {
    return new AppError('FILE_TOO_LARGE', 'This media exceeds the maximum allowed size.', 413);
  }

  return new AppError(
    'UPSTREAM_ERROR',
    `${isYouTube ? 'YouTube' : 'Media'} download failed. The content may be restricted or temporarily unavailable.`,
    502,
    true,
  );
}

export interface YtDlpRunnerConfig {
  binaryPath?: string;
  ffmpegPath?: string;
}

function isYouTubeBotChallenge(error: unknown, url: string): boolean {
  if (!(error instanceof AppError) || error.code !== 'PROVIDER_UNAVAILABLE') return false;
  if (!/not a bot|verify/i.test(error.message)) return false;
  try {
    return /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export class YtDlpRunner implements YtDlpToolRunner {
  private readonly binaryPath: string;
  private readonly ffmpegPath?: string;

  constructor(config: YtDlpRunnerConfig = {}) {
    this.binaryPath = config.binaryPath ?? DEFAULT_YT_DLP_PATH;
    this.ffmpegPath = config.ffmpegPath ?? FFMPEG_PATH;
  }

  private cookieArgs(): string[] {
    const args: string[] = [];
    const cookiesFile = process.env.YT_DLP_COOKIES_FILE?.trim();
    const cookiesFromBrowser = process.env.YT_DLP_COOKIES_FROM_BROWSER?.trim();

    if (cookiesFile) {
      args.push('--cookies', cookiesFile);
    } else if (cookiesFromBrowser) {
      args.push('--cookies-from-browser', cookiesFromBrowser);
    }

    return args;
  }

  /**
   * Run yt-dlp, retrying with alternative YouTube player clients when YouTube
   * challenges the server with its "confirm you're not a bot" interstitial.
   */
  private async invoke(
    args: string[],
    url: string,
    signal: AbortSignal | undefined,
    maxStdoutBytes: number,
  ): Promise<SpawnOutput> {
    try {
      return await this.run(
        [...args, ...this.cookieArgs(), '--', url],
        url,
        signal,
        maxStdoutBytes,
      );
    } catch (error) {
      if (!isYouTubeBotChallenge(error, url) || signal?.aborted) {
        throw error;
      }

      const fallbackClients = ['web_embedded', 'tv_embedded', 'android_vr'];
      let lastError: unknown = error;

      for (const client of fallbackClients) {
        if (signal?.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1_000));

        try {
          return await this.run(
            [
              ...args,
              '--extractor-args',
              `youtube:player_client=${client}`,
              ...this.cookieArgs(),
              '--',
              url,
            ],
            url,
            signal,
            maxStdoutBytes,
          );
        } catch (retryError) {
          lastError = retryError;
          if (!isYouTubeBotChallenge(retryError, url)) {
            throw retryError;
          }
        }
      }

      throw lastError;
    }
  }

  private run(
    args: string[],
    url: string,
    signal: AbortSignal | undefined,
    maxStdoutBytes: number,
  ): Promise<SpawnOutput> {
    return new Promise<SpawnOutput>((resolve, reject) => {
      let child: ChildProcess;
      try {
        child = spawn(this.binaryPath, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch {
        reject(
          new AppError(
            'PROVIDER_UNAVAILABLE',
            'The yt-dlp executable could not be started. Run "npm install" in the backend package.',
            503,
            true,
          ),
        );
        return;
      }

      let stdout = '';
      let stderr = '';
      let aborted = false;
      let overflowed = false;

      const onAbort = () => {
        aborted = true;
        killProcessTree(child);
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout?.on('data', (chunk: Buffer) => {
        if (overflowed) return;
        stdout += chunk.toString('utf8');
        if (stdout.length > maxStdoutBytes) {
          overflowed = true;
          killProcessTree(child);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(-16_384);
      });

      child.on('error', (error) => {
        signal?.removeEventListener('abort', onAbort);
        reject(
          new AppError(
            'PROVIDER_UNAVAILABLE',
            `The yt-dlp executable could not be started (${error.message}).`,
            503,
            true,
          ),
        );
      });

      child.on('close', (code) => {
        signal?.removeEventListener('abort', onAbort);

        if (aborted || signal?.aborted) {
          reject(
            new AppError(
              'PROCESSING_TIMEOUT',
              'The media download was cancelled before it finished.',
              499,
              true,
            ),
          );
          return;
        }

        if (overflowed) {
          reject(
            new AppError(
              'UPSTREAM_ERROR',
              'The platform returned an unexpectedly large metadata response.',
              502,
              false,
            ),
          );
          return;
        }

        if (code !== 0) {
          reject(mapYtDlpError(stderr, url));
          return;
        }

        resolve({ stdout, stderr });
      });
    });
  }

  public async probe(url: string, signal?: AbortSignal): Promise<YtDlpInfo> {
    if (!existsSync(this.binaryPath)) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        'The yt-dlp executable is missing. Run "npm install" in the backend package to restore it.',
        503,
        true,
      );
    }

    const { stdout } = await this.invoke(
      [
        '--dump-single-json',
        '--skip-download',
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--no-call-home',
        '--js-runtimes',
        'node',
        '--socket-timeout',
        '15',
      ],
      url,
      signal,
      32 * 1024 * 1024,
    );

    try {
      return JSON.parse(stdout) as YtDlpInfo;
    } catch {
      throw new AppError('UPSTREAM_ERROR', 'Media metadata could not be parsed.', 502, true);
    }
  }

  public async download(options: YtDlpDownloadOptions): Promise<void> {
    if (!existsSync(this.binaryPath)) {
      throw new AppError(
        'PROVIDER_UNAVAILABLE',
        'The yt-dlp executable is missing. Run "npm install" in the backend package to restore it.',
        503,
        true,
      );
    }

    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--no-call-home',
      '--newline',
      '--restrict-filenames',
      '--js-runtimes',
      'node',
      '--retries',
      '3',
      '--fragment-retries',
      '3',
      '--socket-timeout',
      '20',
      '--max-filesize',
      String(options.maxFileSizeBytes),
    ];

    if (options.sort) {
      args.push('--format-sort', options.sort);
    }

    args.push('-f', options.selector, '-o', options.outputTemplate);

    if (options.audioOnly) {
      args.push('--extract-audio', '--audio-format', 'm4a', '--audio-quality', '0');
    } else {
      args.push('--merge-output-format', 'mp4');
    }

    if (this.ffmpegPath) {
      args.push('--ffmpeg-location', this.ffmpegPath);
    }

    try {
      await this.invoke(args, options.url, options.signal, 8 * 1024 * 1024);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw mapYtDlpError(String(error), options.url);
    }
  }
}
