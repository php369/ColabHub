import { Request, Response, NextFunction } from 'express';

/**
 * payloadGuard — server-side safety net for free-text input (P0 hardening).
 * Route schemas remain the source of truth for per-field limits; this
 * middleware rejects anything a schema missed: oversized strings, absurd
 * array sizes, and deeply nested objects.
 */

const DEFAULT_MAX_STRING_LENGTH = 20_000;
const MAX_ARRAY_LENGTH = 10_000;
const MAX_DEPTH = 20;

export interface PayloadGuardOptions {
  maxStringLength?: number;
  /** Per-path-prefix string-length overrides (e.g. bulk CSV endpoints) */
  overrides?: Array<{ pathPrefix: string; maxStringLength: number }>;
}

interface Violation {
  field: string;
  limit: number;
  actual: number;
}

function findViolation(value: unknown, path: string, maxString: number, depth: number): Violation | null {
  if (depth > MAX_DEPTH) {
    return { field: path || '(root)', limit: MAX_DEPTH, actual: depth };
  }

  if (typeof value === 'string') {
    if (value.length > maxString) {
      return { field: path || '(root)', limit: maxString, actual: value.length };
    }
    return null;
  }

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) {
      return { field: path || '(root)', limit: MAX_ARRAY_LENGTH, actual: value.length };
    }
    for (let i = 0; i < value.length; i++) {
      const v = findViolation(value[i], `${path}[${i}]`, maxString, depth + 1);
      if (v) return v;
    }
    return null;
  }

  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const v = findViolation(child, path ? `${path}.${key}` : key, maxString, depth + 1);
      if (v) return v;
    }
  }

  return null;
}

export function payloadGuard(options: PayloadGuardOptions = {}) {
  const baseLimit = options.maxStringLength ?? DEFAULT_MAX_STRING_LENGTH;

  return (req: Request, res: Response, next: NextFunction) => {
    // A Buffer (raw-body routes, e.g. the Razorpay webhook, M4) is `typeof === 'object'` but its
    // byte-indexed numeric keys are not user-supplied JSON structure — walking it here would be
    // both meaningless and, for a megabyte-scale body, extremely slow.
    if (!req.body || typeof req.body !== 'object' || Buffer.isBuffer(req.body)) {
      return next();
    }

    const override = options.overrides?.find(o => req.path.startsWith(o.pathPrefix));
    const maxString = override?.maxStringLength ?? baseLimit;

    const violation = findViolation(req.body, '', maxString, 0);
    if (violation) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'PAYLOAD_FIELD_TOO_LARGE',
          message: `Field "${violation.field}" exceeds the allowed size (${violation.actual} > ${violation.limit})`,
          details: violation,
        },
      });
    }

    next();
  };
}
