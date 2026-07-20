import { Request, Response, NextFunction } from 'express';
import { auditContextStorage } from './auditContext';
import { audit } from '../services/auditService';

/**
 * Phase 8 safety net for the standing "audit every mutation" rule. Runs the
 * whole request inside an AsyncLocalStorage context; if a mutating request
 * finishes successfully without any code path having called audit()
 * explicitly (which flips the context's flag via markAudited()), it writes a
 * generic fallback row instead of letting the mutation go unaudited.
 *
 * This never blocks the response — it only fires on res 'finish', after the
 * client already has its answer.
 */

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Self-scoped, low-value mutations that are deliberately exempt rather than
 * silently caught by the net: session lifecycle (login/refresh/logout) and
 * a user reading/clearing their own notification state. Both would otherwise
 * flood AuditLog with rows no admin will ever query.
 */
const EXEMPT_PATH_PATTERNS: RegExp[] = [
  /^\/api\/v1\/api\/v1\/auth(\/|$)/,
  /^\/api\/v1\/auth(\/|$)/,
  /^\/api\/v1\/notifications(\/|$)/,
  // Self-scoped profile fields only (name/department/cabin/etc — never role
  // or permissions); same "no admin will ever query this" rationale as above.
  /^\/api\/v1\/users\/me(\/|$)/,
];

function isExempt(path: string): boolean {
  return EXEMPT_PATH_PATTERNS.some((re) => re.test(path));
}

export function auditSafetyNet(req: Request, res: Response, next: NextFunction): void {
  // req.originalUrl, NOT req.path/req.url: Express strips the matched prefix
  // from req.path as it descends into each mounted sub-router, and only
  // restores it when a handler calls next() to continue past that layer —
  // which terminal route handlers (the normal case: respond and return)
  // never do. By the time this res.on('finish') callback fires, req.path has
  // been left at whatever the deepest matched router saw (e.g. '/refresh'
  // instead of '/api/v1/auth/refresh'), silently defeating both the exempt
  // check below and defeating URL-based entity naming. originalUrl is the
  // one Express property explicitly guaranteed never to be mutated this way.
  const fullPath = req.originalUrl.split('?')[0];

  auditContextStorage.run({ audited: false }, () => {
    res.on('finish', () => {
      if (!MUTATING_METHODS.has(req.method)) return;
      if (res.statusCode >= 400) return;
      if (isExempt(fullPath)) return;

      const store = auditContextStorage.getStore();
      if (store?.audited) return;

      const entity = fullPath.split('/').filter(Boolean).slice(0, 4).join('/') || 'unknown';

      audit({
        actor: req.user ? { userId: req.user.id, email: req.user.email, role: req.user.role } : null,
        action: `unaudited.${req.method.toLowerCase()}`,
        entity,
        req,
      }).catch(() => undefined);
    });

    next();
  });
}
