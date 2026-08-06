import mongoose, { Document, Schema } from 'mongoose';

/**
 * AuditLog — append-only trail of every DB mutation.
 * Written exclusively through the audit() helper in services/auditService.ts.
 * Viewer UI lands in Phase 8; the collection and indexes are shaped for it now.
 */
export interface IAuditLog extends Document {
  actor: {
    userId?: mongoose.Types.ObjectId;
    email?: string;
    role?: string;
    /** 'user' for authenticated requests, 'system' for jobs/scripts */
    kind: 'user' | 'system';
  };
  action: string;      // e.g. 'system-config.update', 'seed.run'
  entity: string;      // model/collection name, e.g. 'SystemConfig'
  entityId?: string;
  before?: unknown;    // snapshot or partial diff before the mutation
  after?: unknown;     // snapshot or partial diff after the mutation
  /** Best-effort from the acting user's session (G1) — never a DB lookup, since audit() must stay fire-and-forget. Absent for system actions and pre-G1 rows. */
  instituteId?: mongoose.Types.ObjectId;
  termId?: mongoose.Types.ObjectId;
  requestId?: string;
  ip?: string;
  createdAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>({
  actor: {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, trim: true },
    kind: { type: String, enum: ['user', 'system'], required: true, default: 'user' },
  },
  action: { type: String, required: true, trim: true, maxlength: 200, index: true },
  entity: { type: String, required: true, trim: true, maxlength: 100 },
  entityId: { type: String, trim: true, maxlength: 100 },
  before: { type: Schema.Types.Mixed },
  after: { type: Schema.Types.Mixed },
  instituteId: { type: Schema.Types.ObjectId, ref: 'Institute' },
  termId: { type: Schema.Types.ObjectId, ref: 'Term' },
  requestId: { type: String, trim: true, maxlength: 100 },
  ip: { type: String, trim: true, maxlength: 64 },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

// Indexes shaped for the Phase 8 audit viewer (filter by entity/actor/action/term/date)
AuditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ 'actor.userId': 1, createdAt: -1 });
AuditLogSchema.index({ termId: 1, createdAt: -1 });
AuditLogSchema.index({ instituteId: 1, createdAt: -1 });
AuditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
export default AuditLog;
