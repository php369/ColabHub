import { Request, Response, NextFunction } from 'express';
import { StorageService, R2_URL_SCHEME } from '../services/storageService';
import { logger } from '../utils/logger';

/**
 * Response-level presigner (D18). DB documents store private-bucket object
 * refs (`r2://<key>`); this middleware rewrites every such string in an
 * outgoing JSON body to a time-limited presigned GET URL. One central choke
 * point means no per-route sweep and zero frontend changes — the SPA keeps
 * receiving absolute `https://` links exactly as it did with Supabase public
 * URLs. Legacy pre-migration Supabase URLs contain no `r2://` marker and pass
 * through untouched.
 *
 * Presigning is local HMAC computation (no network round-trip), so the cost
 * per marker is microseconds; bodies without markers pay one extra
 * `String.includes` on the already-serialized JSON.
 */
export function presignFileUrls(_req: Request, res: Response, next: NextFunction): void {
  const originalJson = res.json.bind(res);

  res.json = (body?: unknown): Response => {
    let serialized: string;
    try {
      serialized = JSON.stringify(body);
    } catch {
      return originalJson(body);
    }

    if (serialized === undefined || !serialized.includes(R2_URL_SCHEME)) {
      return originalJson(body);
    }

    void (async () => {
      try {
        const payload = JSON.parse(serialized);
        const refs = new Set<string>();
        collectRefs(payload, refs);

        const resolved = new Map<string, string>();
        await Promise.all(
          [...refs].map(async (ref) => {
            const url = await StorageService.getSignedUrl(ref);
            if (url) resolved.set(ref, url);
          })
        );

        replaceRefs(payload, resolved);
        originalJson(payload);
      } catch (error) {
        logger.error('presignFileUrls failed, sending unsigned body:', error);
        originalJson(body);
      }
    })();

    return res;
  };

  next();
}

function collectRefs(node: unknown, refs: Set<string>): void {
  if (typeof node === 'string') {
    if (node.startsWith(R2_URL_SCHEME)) refs.add(node);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
    return;
  }
  if (node && typeof node === 'object') {
    for (const value of Object.values(node)) collectRefs(value, refs);
  }
}

function replaceRefs(node: unknown, resolved: Map<string, string>): void {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const item = node[i];
      if (typeof item === 'string' && resolved.has(item)) node[i] = resolved.get(item);
      else replaceRefs(item, resolved);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string' && resolved.has(value)) {
        (node as Record<string, unknown>)[key] = resolved.get(value);
      } else {
        replaceRefs(value, resolved);
      }
    }
  }
}
