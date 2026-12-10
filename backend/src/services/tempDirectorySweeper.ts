import { readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const TEMP_PREFIXES = ['savevideo-', 'clipflow-'];
const DEFAULT_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * Remove temporary media directories left behind by a crash or a forced kill.
 * Only directories older than `maxAgeMs` are touched so a concurrent dev
 * server that is mid-download keeps its working files.
 */
export async function sweepStaleTempDirectories(
  maxAgeMs: number = DEFAULT_MAX_AGE_MS,
): Promise<{ removed: number; failed: number }> {
  const base = os.tmpdir();
  const cutoff = Date.now() - maxAgeMs;
  let entries: string[];

  try {
    entries = await readdir(base);
  } catch {
    return { removed: 0, failed: 0 };
  }

  let removed = 0;
  let failed = 0;

  for (const entry of entries) {
    if (!TEMP_PREFIXES.some((prefix) => entry.startsWith(prefix))) continue;

    const fullPath = path.join(base, entry);
    try {
      const info = await stat(fullPath);
      if (!info.isDirectory() || info.mtimeMs > cutoff) continue;
      await rm(fullPath, { recursive: true, force: true });
      removed += 1;
    } catch {
      failed += 1;
    }
  }

  return { removed, failed };
}
