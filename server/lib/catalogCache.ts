import crypto from 'crypto';
import type { Request, Response } from 'express';

interface CacheEntry {
  body: string;
  etag: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

export function buildEtag(body: string): string {
  const hash = crypto.createHash('sha1').update(body).digest('hex').slice(0, 16);
  return `"${hash}"`;
}

export function invalidateCatalogCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}

export function sendCachedJson(
  req: Request,
  res: Response,
  cacheKey: string,
  builder: () => unknown,
  options: { ttlMs?: number; maxAgeSec?: number; swrSec?: number; cacheControl?: string } = {}
): void {
  const ttlMs = options.ttlMs ?? 30_000;
  const maxAgeSec = options.maxAgeSec ?? 30;
  const swrSec = options.swrSec ?? 60;
  const now = Date.now();

  let entry = cache.get(cacheKey);
  if (!entry || entry.expiresAt <= now) {
    const payload = builder();
    const body = JSON.stringify(payload);
    entry = {
      body,
      etag: buildEtag(body),
      expiresAt: now + ttlMs,
    };
    cache.set(cacheKey, entry);
  }

  res.setHeader(
    'Cache-Control',
    options.cacheControl ?? `public, max-age=${maxAgeSec}, stale-while-revalidate=${swrSec}`
  );
  res.setHeader('ETag', entry.etag);

  const ifNoneMatch = req.headers['if-none-match'];
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.split(',').map((s) => s.trim()).includes(entry.etag)) {
    res.status(304).end();
    return;
  }

  res.type('application/json').send(entry.body);
}

export function parsePaginationParams(
  query: Record<string, any>,
  defaults: { defaultLimit?: number; maxLimit?: number } = {}
): { page: number; limit: number; offset: number } {
  const defaultLimit = defaults.defaultLimit ?? 100;
  const maxLimit = defaults.maxLimit ?? 100;
  const rawPage = Number.parseInt(String(query.page ?? '1'), 10);
  const rawLimit = Number.parseInt(String(query.limit ?? String(defaultLimit)), 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(maxLimit, rawLimit) : defaultLimit;
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

export function paginateArray<T>(
  items: T[],
  page: number,
  limit: number
): {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
} {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const sliced = items.slice(start, start + limit);
  return {
    items: sliced,
    meta: {
      page: safePage,
      limit,
      total,
      totalPages,
      hasMore: safePage < totalPages,
    },
  };
}
