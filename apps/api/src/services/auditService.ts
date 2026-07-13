import { Request } from 'express';
import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog';
import { logger } from '../utils/logger';

/**
 * audit() — the single write path for AuditLog (standing rule: every DB mutation
 * is audited). Fire-and-forget: it never throws, so instrumenting a route can
 * never break the mutation itself.
 */

export interface AuditActor {
  userId?: string | mongoose.Types.ObjectId;
  email?: string;
  role?: string;
}

export interface AuditParams {
  /** Authenticated actor; omit (or null) for system/script actions */
  actor?: AuditActor | null;
  /** Dotted verb, e.g. 'system-config.update', 'user.role-change', 'seed.run' */
  action: string;
  /** Entity/model name, e.g. 'SystemConfig', 'User' */
  entity: string;
  entityId?: string | mongoose.Types.ObjectId;
  before?: unknown;
  after?: unknown;
  termId?: string | mongoose.Types.ObjectId;
  /** Pass the request to capture actor, requestId and IP automatically */
  req?: Request;
}

export async function audit(params: AuditParams): Promise<void> {
  try {
    const { req } = params;

    const actorSource = params.actor ?? (req?.user
      ? { userId: req.user.id, email: req.user.email, role: req.user.role }
      : null);

    await AuditLog.create({
      actor: actorSource
        ? {
            kind: 'user',
            userId: actorSource.userId,
            email: actorSource.email,
            role: actorSource.role,
          }
        : { kind: 'system' },
      action: params.action,
      entity: params.entity,
      entityId: params.entityId?.toString(),
      before: params.before,
      after: params.after,
      termId: params.termId,
      requestId: req?.header('x-request-id') ?? undefined,
      ip: req?.ip,
    });
  } catch (error) {
    // Auditing must never take down the mutation it documents.
    logger.error(`Audit write failed for action=${params.action} entity=${params.entity}:`, error);
  }
}
