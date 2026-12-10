import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  ExternalLink,
  FileAudio,
  FileVideo,
  Info,
  Loader2,
  RefreshCw,
  Scale,
  User,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  ApiClientError,
  cancelDownloadJob,
  getDownloadJob,
  getFriendlyErrorMessage,
  inspectMediaUrl,
  resolveDownloadUrl,
  startDownloadJob,
  type MediaFormat,
  type MediaMetadata,
} from '@/lib/api';
import { detectPlatformFromInput } from '@/lib/platform';
import { formatBytes, formatDuration } from '@/lib/utils';

type WorkspaceStatus =
  | 'idle'
  | 'inspecting'
  | 'ready'
  | 'preparing'
  | 'downloading'
  | 'downloaded'
  | 'error';

interface WorkspaceError {
  code: string;
  message: string;
  retryable: boolean;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function DownloaderWorkspace(): React.ReactElement {
  const [urlInput, setUrlInput] = React.useState('');
  const [status, setStatus] = React.useState<WorkspaceStatus>('idle');
  const [metadata, setMetadata] = React.useState<MediaMetadata | null>(null);
  const [activeFormatId, setActiveFormatId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<WorkspaceError | null>(null);
  const [clipboardNotice, setClipboardNotice] = React.useState<string | null>(null);
  const [downloadedFilename, setDownloadedFilename] = React.useState<string | null>(null);
  const [progressPercent, setProgressPercent] = React.useState<number | null>(null);
  const [progressStage, setProgressStage] = React.useState<string>('');
  const downloadAbortRef = React.useRef<AbortController | null>(null);
  const activeJobIdRef = React.useRef<string | null>(null);

  const detection = React.useMemo(() => detectPlatformFromInput(urlInput), [urlInput]);

  React.useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();
    };
  }, []);

  const runInspection = React.useCallback(async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;

    setStatus('inspecting');
    setError(null);
    setMetadata(null);
    setActiveFormatId(null);
    setDownloadedFilename(null);
    setClipboardNotice(null);

    try {
      const result = await inspectMediaUrl(trimmed);
      setMetadata(result);
      setStatus('ready');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message, retryable: err.retryable });
      } else {
        setError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the SaveVideo server. Ensure the backend is running.',
          retryable: true,
        });
      }
      setStatus('error');
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detection?.isValidUrl) {
      setError({
        code: 'INVALID_URL',
        message: detection?.validationMessage ?? 'Please enter a valid HTTP or HTTPS media URL.',
        retryable: false,
      });
      setStatus('error');
      return;
    }
    void runInspection(urlInput);
  };

  const handlePaste = async () => {
    setClipboardNotice(null);
    if (!navigator.clipboard?.readText) {
      setClipboardNotice('Clipboard read is unavailable in this browser. Paste manually with Ctrl+V.');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
        setError(null);
        if (status === 'error') setStatus('idle');
      } else {
        setClipboardNotice('Your clipboard is currently empty.');
      }
    } catch {
      setClipboardNotice('Clipboard permission denied. Paste manually with Ctrl+V.');
    }
  };

  const handleClear = () => {
    const jobId = activeJobIdRef.current;
    if (jobId) {
      void cancelDownloadJob(jobId).catch(() => undefined);
      activeJobIdRef.current = null;
    }
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;

    setUrlInput('');
    setMetadata(null);
    setActiveFormatId(null);
    setError(null);
    setClipboardNotice(null);
    setDownloadedFilename(null);
    setProgressPercent(null);
    setProgressStage('');
    setStatus('idle');
  };

  const handleCancel = () => {
    const jobId = activeJobIdRef.current;
    if (jobId) {
      void cancelDownloadJob(jobId).catch(() => undefined);
      activeJobIdRef.current = null;
    }
    downloadAbortRef.current?.abort();
  };

  const handleDownloadFormat = async (format: MediaFormat) => {
    if (!metadata || !format.downloadable) return;

    const controller = new AbortController();
    downloadAbortRef.current = controller;
    activeJobIdRef.current = null;

    setActiveFormatId(format.id);
    setStatus('preparing');
    setError(null);
    setDownloadedFilename(null);
    setProgressPercent(0);
    setProgressStage('Starting download...');

    try {
      const job = await startDownloadJob(metadata.normalizedUrl, format.id);
      activeJobIdRef.current = job.jobId;
      let current = job;

      while (current.status === 'preparing') {
        setProgressPercent(current.progress);
        setProgressStage(current.stage);
        await delay(800, controller.signal);
        current = await getDownloadJob(job.jobId, controller.signal);
      }

      if (current.status === 'cancelled') {
        setStatus('ready');
        setProgressPercent(null);
        setProgressStage('');
        return;
      }

      if (current.status === 'error' || !current.ticket) {
        const code = current.error?.code ?? 'DOWNLOAD_ERROR';
        throw new ApiClientError(
          code,
          getFriendlyErrorMessage(
            code,
            current.error?.message ?? 'The download could not be prepared. Please retry.',
          ),
          current.error?.retryable ?? true,
          502,
        );
      }

      activeJobIdRef.current = null;
      const ticket = current.ticket;
      setStatus('downloading');
      setProgressPercent(100);
      setProgressStage('Starting file transfer...');

      const downloadUrl = resolveDownloadUrl(ticket.downloadPath);
      const fileResponse = await fetch(downloadUrl, { signal: controller.signal });

      if (!fileResponse.ok) {
        throw new ApiClientError(
          'DOWNLOAD_FAILED',
          `Download stream failed with status ${fileResponse.status}.`,
          true,
          fileResponse.status,
        );
      }

      const totalBytes = Number(fileResponse.headers.get('content-length') ?? 0);
      let blob: Blob;

      if (fileResponse.body && totalBytes > 0) {
        const reader = fileResponse.body.getReader();
        const chunks: BlobPart[] = [];
        let receivedBytes = 0;

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          chunks.push(new Uint8Array(value).buffer);
          receivedBytes += value.byteLength;
          setProgressPercent(Math.min(99, Math.round((receivedBytes / totalBytes) * 100)));
          setProgressStage('Saving file...');
        }

        blob = new Blob(chunks, { type: ticket.mimeType });
      } else {
        blob = await fileResponse.blob();
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = ticket.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);

      setDownloadedFilename(ticket.filename);
      setProgressPercent(null);
      setProgressStage('');
      setStatus('downloaded');
    } catch (err) {
      if (controller.signal.aborted) {
        setStatus('ready');
        setProgressPercent(null);
        setProgressStage('');
        return;
      }

      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message, retryable: err.retryable });
      } else {
        setError({
          code: 'DOWNLOAD_ERROR',
          message: 'Failed to download the prepared media stream. Please retry.',
          retryable: true,
        });
      }
      setProgressPercent(null);
      setProgressStage('');
      setStatus('error');
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
      activeJobIdRef.current = null;
      setActiveFormatId(null);
    }
  };

  const isBusy = status === 'inspecting' || status === 'preparing' || status === 'downloading';

  return (
    <div className="glass-panel mx-auto w-full max-w-3xl rounded-[26px] p-3 sm:p-4">
      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor="media-url-input" className="sr-only">
              Media URL
            </label>
            <input
              id="media-url-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (status === 'error') {
                  setError(null);
                  setStatus('idle');
                }
              }}
              placeholder="Paste a YouTube, Instagram or direct media link"
              className="h-14 w-full rounded-2xl border border-white/15 bg-slate-950/75 pl-4 pr-24 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 sm:text-base"
            />
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {urlInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear URL"
                  className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePaste()}
                aria-label="Paste URL from clipboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste</span>
              </button>
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={!urlInput.trim() || isBusy}
            className="h-14 shrink-0 rounded-2xl px-7"
          >
            {status === 'inspecting' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                <span>Download</span>
              </>
            )}
          </Button>
        </div>

        {/* Live platform detection */}
        <div className="flex min-h-6 flex-wrap items-center gap-2 px-1 pt-1" aria-live="polite">
          {detection ? (
            <>
              <Badge
                variant={
                  !detection.isValidUrl
                    ? 'danger'
                    : detection.statusLabel === 'Downloadable'
                      ? 'success'
                      : 'warning'
                }
              >
                Platform: {detection.displayName}
              </Badge>
              {detection.isValidUrl && detection.statusLabel !== 'Downloadable' && (
                <span className="text-xs text-slate-400">{detection.statusLabel}</span>
              )}
              {!detection.isValidUrl && detection.validationMessage && (
                <span className="text-xs text-rose-300">{detection.validationMessage}</span>
              )}
            </>
          ) : null}
        </div>

        {clipboardNotice && (
          <p className="text-xs text-amber-300" role="status">
            {clipboardNotice}
          </p>
        )}
      </form>

      {/* Live progress + cancel */}
      {(status === 'preparing' || status === 'downloading') && (
        <div
          className="mt-5 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.07] p-4"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-indigo-100">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span className="truncate">{progressStage || 'Preparing download...'}</span>
            </span>
            <span className="shrink-0 text-xs tabular-nums text-slate-300">
              {progressPercent !== null ? `${Math.round(progressPercent)}%` : 'Working...'}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-cyan-400 transition-[width] duration-300"
              style={{ width: `${progressPercent ?? 8}%` }}
            />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              You can cancel and pick another quality at any time.
            </p>
            <button
              type="button"
              onClick={handleCancel}
              className="shrink-0 rounded-lg border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.12] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {status === 'inspecting' && (
        <div
          className="mt-6 animate-pulse rounded-2xl border border-white/10 bg-white/[0.02] p-5"
          aria-live="polite"
        >
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="h-32 w-full shrink-0 rounded-xl bg-white/10 sm:w-52" />
            <div className="flex-1 space-y-3 py-1">
              <div className="h-5 w-3/4 rounded bg-white/10" />
              <div className="h-4 w-1/2 rounded bg-white/10" />
              <div className="h-11 rounded-xl bg-white/10" />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">
            Validating URL & inspecting media metadata...
          </p>
        </div>
      )}

      {/* Error State */}
      {status === 'error' && error && (
        <div
          role="alert"
          className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>
              <p className="text-sm font-semibold text-rose-200">
                {error.code.replace(/_/g, ' ')}
              </p>
              <p className="mt-0.5 text-sm text-rose-100/85">{error.message}</p>
            </div>
          </div>
          {error.retryable && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void runInspection(urlInput)}
              className="shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Results Card */}
      {metadata &&
        (status === 'ready' ||
          status === 'preparing' ||
          status === 'downloading' ||
          status === 'downloaded') && (
          <div className="mt-5 space-y-5 rounded-2xl border border-white/[0.08] bg-slate-950/50 p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row">
              {metadata.thumbnailUrl ? (
                <img
                  src={metadata.thumbnailUrl}
                  alt={metadata.title}
                  className="h-36 w-full shrink-0 rounded-xl border border-white/10 object-cover sm:w-56"
                />
              ) : (
                <div className="flex h-36 w-full shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] sm:w-56">
                  <FileVideo className="h-10 w-10 text-slate-500" />
                </div>
              )}

              <div className="flex flex-1 flex-col justify-between gap-3">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Badge variant="accent">{metadata.platform.toUpperCase()}</Badge>
                    {metadata.isDemo && <Badge variant="warning">Demo Sample</Badge>}
                    {!metadata.downloadable && <Badge variant="warning">Metadata Only</Badge>}
                  </div>
                  <h3 className="text-lg font-bold leading-snug text-white">{metadata.title}</h3>
                  {metadata.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                      {metadata.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                  {metadata.author && (
                    <span className="inline-flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5" />
                      {metadata.author}
                    </span>
                  )}
                  {metadata.durationSeconds !== undefined && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDuration(metadata.durationSeconds)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* License & Attribution */}
            {metadata.license && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-200">
                  <Scale className="h-4 w-4 text-indigo-400 shrink-0" />
                  <span>
                    <strong>License:</strong> {metadata.license.name}
                    {metadata.license.attribution ? ` • ${metadata.license.attribution}` : ''}
                  </span>
                </div>
                {metadata.license.url && (
                  <a
                    href={metadata.license.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"
                  >
                    Terms <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}

            {/* Availability Notice for Metadata-Only Results */}
            {metadata.availabilityNote && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-100">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{metadata.availabilityNote}</span>
              </div>
            )}

            {/* Available Formats */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {metadata.downloadable ? 'Available Download Options' : 'Inspected Formats'}
              </p>
              <div className="space-y-2">
                {metadata.formats.map((format) => {
                  const isDownloadingThis =
                    activeFormatId === format.id &&
                    (status === 'preparing' || status === 'downloading');

                  return (
                    <div
                      key={format.id}
                      className="flex flex-col items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-indigo-300">
                          {format.hasVideo ? (
                            <FileVideo className="h-4 w-4" />
                          ) : (
                            <FileAudio className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-white">{format.label}</p>
                          <p className="text-xs text-slate-400">
                            {format.container.toUpperCase()} • {formatBytes(format.fileSizeBytes)}
                            {format.note ? ` • ${format.note}` : ''}
                          </p>
                        </div>
                      </div>

                      {format.downloadable && metadata.downloadable ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleDownloadFormat(format)}
                          className="w-full shrink-0 sm:w-auto"
                        >
                          {isDownloadingThis ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>
                                {status === 'preparing' ? 'Preparing...' : 'Downloading...'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5" />
                              <span>Download {format.quality}</span>
                            </>
                          )}
                        </Button>
                      ) : (
                        <Badge variant="default">Inspect Only</Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {status === 'downloaded' && downloadedFilename && (
              <div
                className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-300"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Downloaded {downloadedFilename}</span>
              </div>
            )}
          </div>
        )}
    </div>
  );
}
