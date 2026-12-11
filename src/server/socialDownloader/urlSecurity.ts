import dns from 'dns';
import net from 'net';
import { IncomingMessage } from 'http';

export const CURL_SAFE_PROTO_FLAGS = [
  '--proto', '=http,https',
  '--proto-redir', '=http,https',
] as const;

export const ALLOWLISTED_AUDIO_BITRATES = new Set(['64k', '96k', '128k', '192k', '256k', '320k']);
export const ALLOWLISTED_DOWNLOAD_FORMATS = new Set(['mp4', 'mp3', 'jpg', 'jpeg', 'png', 'webp', 'image']);
export const ALLOWLISTED_QUALITIES = new Set(['4k', '1080p', '720p', '480p']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

export class SecurityValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'SecurityValidationError';
    this.statusCode = statusCode;
  }
}

export class PayloadTooLargeError extends Error {
  statusCode = 413;
  constructor(message = 'Request payload exceeds allowed size limit') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b, c] = parts;

  // 0.0.0.0/8 ("This" network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (Link-local & Cloud Metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24 (IETF Protocol Assignments)
  if (a === 192 && b === 0 && c === 0) return true;
  // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0 && c === 2) return true;
  // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast)
  if (a >= 224) return true;

  return false;
}

function extractMappedIpv4FromIpv6(ip: string): string | null {
  const clean = ip.toLowerCase().split('%')[0];
  if (clean.startsWith('::ffff:')) {
    const tail = clean.slice('::ffff:'.length);
    if (net.isIPv4(tail)) {
      return tail;
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  if (!rawIp || typeof rawIp !== 'string') return true;
  const trimmed = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();

  const ipVersion = net.isIP(trimmed);
  if (ipVersion === 4) {
    return isPrivateIpv4(trimmed);
  }
  if (ipVersion === 6) {
    if (trimmed === '::' || trimmed === '::1' || trimmed === '0:0:0:0:0:0:0:1' || trimmed === '0:0:0:0:0:0:0:0') {
      return true;
    }
    const mappedV4 = extractMappedIpv4FromIpv6(trimmed);
    if (mappedV4) {
      return isPrivateIpv4(mappedV4);
    }
    // Unique local addresses (fc00::/7) -> fc.. or fd..
    if (trimmed.startsWith('fc') || trimmed.startsWith('fd')) {
      return true;
    }
    // Link-local (fe80::/10) -> fe80..febf
    if (/^fe[89ab][0-9a-f]/.test(trimmed)) {
      return true;
    }
    // Multicast (ff00::/8)
    if (trimmed.startsWith('ff')) {
      return true;
    }
    return false;
  }

  return true;
}

export function validateExternalUrlSyntax(rawUrl: string): URL {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new SecurityValidationError('URL is required', 400);
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > 4096) {
    throw new SecurityValidationError('URL length is invalid', 400);
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new SecurityValidationError('URL contains illegal control characters', 400);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SecurityValidationError('Invalid URL format', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SecurityValidationError('Only HTTP and HTTPS protocols are permitted', 400);
  }

  if (parsed.username || parsed.password) {
    throw new SecurityValidationError('Embedded URL credentials are not permitted', 400);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new SecurityValidationError('URL hostname is missing', 400);
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw new SecurityValidationError('Access to internal hostnames is prohibited', 403);
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new SecurityValidationError('Access to private or reserved IP ranges is prohibited', 403);
    }
  }

  return parsed;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  return dns.promises.lookup(hostname, { all: true });
};

export async function assertSafeExternalUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<URL> {
  const parsed = validateExternalUrlSyntax(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new SecurityValidationError('Access to private or reserved IP ranges is prohibited', 403);
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(host);
  } catch {
    throw new SecurityValidationError('Failed to resolve external hostname safely', 400);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new SecurityValidationError('Hostname did not resolve to any address', 400);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SecurityValidationError('Hostname resolved to a prohibited internal IP address', 403);
    }
  }

  return parsed;
}

export function clampByteRange(
  rangeHeader: string,
  totalLength: number
): { valid: true; start: number; end: number; chunkLength: number } | { valid: false } {
  if (!rangeHeader || totalLength <= 0) {
    return { valid: false };
  }
  const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
  if (!match) {
    return { valid: false };
  }

  const rawStart = match[1];
  const rawEnd = match[2];

  let start = 0;
  let end = totalLength - 1;

  if (rawStart === '' && rawEnd === '') {
    return { valid: false };
  } else if (rawStart === '') {
    // Suffix byte range: bytes=-500 (last 500 bytes)
    const suffixLen = parseInt(rawEnd, 10);
    if (Number.isNaN(suffixLen) || suffixLen <= 0) {
      return { valid: false };
    }
    start = Math.max(0, totalLength - suffixLen);
    end = totalLength - 1;
  } else {
    start = parseInt(rawStart, 10);
    end = rawEnd ? parseInt(rawEnd, 10) : totalLength - 1;
    if (Number.isNaN(start) || Number.isNaN(end)) {
      return { valid: false };
    }
    end = Math.min(end, totalLength - 1);
  }

  if (start < 0 || end < start || start >= totalLength) {
    return { valid: false };
  }

  return {
    valid: true,
    start,
    end,
    chunkLength: end - start + 1,
  };
}

export function sanitizeAudioBitrate(rawBitrate?: string): string {
  const clean = String(rawBitrate || '320k').trim().toLowerCase();
  return ALLOWLISTED_AUDIO_BITRATES.has(clean) ? clean : '320k';
}

export function sanitizeDownloadFormat(rawFormat?: string): string {
  const clean = String(rawFormat || 'mp4').trim().toLowerCase();
  return ALLOWLISTED_DOWNLOAD_FORMATS.has(clean) ? clean : 'mp4';
}

export function sanitizeQualityOption(rawQuality?: string): '4k' | '1080p' | '720p' | '480p' {
  const clean = String(rawQuality || '1080p').trim().toLowerCase();
  return ALLOWLISTED_QUALITIES.has(clean) ? (clean as '4k' | '1080p' | '720p' | '480p') : '1080p';
}

export function readJsonBodyWithLimit(req: IncomingMessage, maxBytes = 256 * 1024): Promise<any> {
  const preParsed = (req as IncomingMessage & { body?: unknown; readableEnded?: boolean }).body;
  if (preParsed !== undefined && typeof preParsed === 'object' && preParsed !== null) {
    try {
      const approxBytes = Buffer.byteLength(JSON.stringify(preParsed), 'utf-8');
      if (approxBytes > maxBytes) {
        return Promise.reject(new PayloadTooLargeError());
      }
      return Promise.resolve(preParsed);
    } catch {
      return Promise.reject(new SecurityValidationError('Invalid JSON body', 400));
    }
  }
  if ((req as IncomingMessage & { readableEnded?: boolean }).readableEnded) {
    return Promise.resolve({});
  }
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks: Buffer[] = [];
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf-8');
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        fail(new PayloadTooLargeError());
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new SecurityValidationError('Invalid JSON body', 400));
      }
    });

    req.on('error', (err) => {
      fail(err);
    });
  });
}

export function setBoundedCache<K, V>(
  cache: Map<K, V>,
  key: K,
  value: V,
  maxEntries = 200
): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  while (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  cache.set(key, value);
}
