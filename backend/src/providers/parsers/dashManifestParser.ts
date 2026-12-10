import { AppError } from '../../errors/appError.js';
import type { NetworkSecurityGuard } from '../../services/networkSecurityGuard.js';

export interface DashRepresentation {
  id: string;
  mimeType: string;
  codecs?: string;
  bandwidth?: number;
  width?: number;
  height?: number;
}

export interface DashParseResult {
  drmProtected: boolean;
  durationSeconds?: number;
  representations: DashRepresentation[];
  referencedUrls: string[];
}

function extractXmlAttr(tag: string, attrName: string): string | undefined {
  const regex = new RegExp(`\\b${attrName}=["']([^"']*)["']`, 'i');
  const match = regex.exec(tag);
  return match?.[1];
}

function parseIsoDuration(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(
    raw.trim(),
  );
  if (!match) return undefined;
  const hours = Number.parseFloat(match[1] ?? '0');
  const mins = Number.parseFloat(match[2] ?? '0');
  const secs = Number.parseFloat(match[3] ?? '0');
  return Math.round(hours * 3600 + mins * 60 + secs);
}

export async function parseDashManifest(
  xml: string,
  baseUrl: URL,
  guard: NetworkSecurityGuard,
): Promise<DashParseResult> {
  const trimmed = xml.trim();

  // Reject XML external entities / DTD declarations (XXE prevention)
  if (/<!DOCTYPE\b/i.test(trimmed) || /<!ENTITY\b/i.test(trimmed)) {
    throw new AppError(
      'MANIFEST_INVALID',
      'DASH manifest rejected: DTD and external XML entities are not allowed.',
      422,
    );
  }

  if (!/<MPD\b/i.test(trimmed)) {
    throw new AppError('MANIFEST_INVALID', 'Invalid DASH manifest: missing <MPD> root element.', 422);
  }

  const mpdTagMatch = /<MPD\b[^>]*>/i.exec(trimmed);
  const durationSeconds = parseIsoDuration(
    mpdTagMatch ? extractXmlAttr(mpdTagMatch[0], 'mediaPresentationDuration') : undefined,
  );

  const drmProtected = /<ContentProtection\b/i.test(trimmed);

  // Validate any BaseURL or SegmentTemplate media/initialization URLs
  const referencedUrls: string[] = [];
  const baseUrlRegex = /<BaseURL[^>]*>([^<]+)<\/BaseURL>/gi;
  let baseMatch: RegExpExecArray | null;
  while ((baseMatch = baseUrlRegex.exec(trimmed)) !== null) {
    const rawRef = baseMatch[1]?.trim();
    if (rawRef) {
      const resolved = new URL(rawRef, baseUrl).toString();
      await guard.validateUrl(resolved);
      referencedUrls.push(resolved);
    }
  }

  const segAttrRegex = /\b(?:media|initialization)=["']([^"']+)["']/gi;
  let segMatch: RegExpExecArray | null;
  while ((segMatch = segAttrRegex.exec(trimmed)) !== null) {
    const rawTemplate = segMatch[1]?.trim();
    if (rawTemplate && /^https?:\/\//i.test(rawTemplate)) {
      const sanitized = rawTemplate.replace(/\$[^$]+\$/g, '0');
      await guard.validateUrl(sanitized);
      referencedUrls.push(sanitized);
    }
  }

  const representations: DashRepresentation[] = [];
  const adaptationRegex = /<AdaptationSet\b([^>]*)>([\s\S]*?)<\/AdaptationSet>/gi;
  let adaptMatch: RegExpExecArray | null;

  while ((adaptMatch = adaptationRegex.exec(trimmed)) !== null) {
    const adaptAttrs = adaptMatch[1] ?? '';
    const adaptBody = adaptMatch[2] ?? '';
    const parentMime = extractXmlAttr(adaptAttrs, 'mimeType');

    const repRegex = /<Representation\b([^>]*)\/?>/gi;
    let repMatch: RegExpExecArray | null;
    while ((repMatch = repRegex.exec(adaptBody)) !== null) {
      const repAttrs = repMatch[1] ?? '';
      const id = extractXmlAttr(repAttrs, 'id') ?? `rep-${representations.length + 1}`;
      const mimeType = extractXmlAttr(repAttrs, 'mimeType') ?? parentMime ?? 'video/mp4';
      const codecs = extractXmlAttr(repAttrs, 'codecs');
      const bandwidthRaw = extractXmlAttr(repAttrs, 'bandwidth');
      const widthRaw = extractXmlAttr(repAttrs, 'width');
      const heightRaw = extractXmlAttr(repAttrs, 'height');

      const bandwidth = bandwidthRaw ? Number.parseInt(bandwidthRaw, 10) : undefined;
      const width = widthRaw ? Number.parseInt(widthRaw, 10) : undefined;
      const height = heightRaw ? Number.parseInt(heightRaw, 10) : undefined;

      representations.push({
        id,
        mimeType,
        codecs,
        bandwidth: Number.isFinite(bandwidth) ? bandwidth : undefined,
        width: Number.isFinite(width) && (width ?? 0) > 0 ? width : undefined,
        height: Number.isFinite(height) && (height ?? 0) > 0 ? height : undefined,
      });
    }
  }

  if (representations.length === 0) {
    throw new AppError(
      'MANIFEST_INVALID',
      'DASH manifest does not contain any <Representation> entries.',
      422,
    );
  }

  return {
    drmProtected,
    durationSeconds,
    representations,
    referencedUrls,
  };
}
