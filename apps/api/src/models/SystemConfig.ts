import mongoose, { Document, Schema } from 'mongoose';

/**
 * SystemConfig — one document per institute (GD7), holding that institute's
 * institution-specific settings (D1). Nothing institution-specific may be
 * hardcoded elsewhere; new code reads this config, scoped by instituteId.
 */
export interface ISystemConfig extends Document {
  instituteId: mongoose.Types.ObjectId;
  instituteName: string;
  instituteShortName?: string;
  logoUrl?: string;
  /** IANA timezone (e.g. 'Asia/Kolkata') used to pin explicit timeZone on calendar events */
  timezone: string;
  /** Public contact address shown on the legal pages (Phase 5L, D21) */
  supportEmail?: string;
  /** Email domains allowed to sign in (e.g. ['srmap.edu.in']) */
  allowedEmailDomains: string[];
  /** Exact emails allowed to sign in even if their domain is not allowed (D2) */
  allowlistEmails: string[];
  /** Default minimum character limits for free-text fields, keyed by field name */
  defaultMinCharLimits: Map<string, number>;
  /** Default project-ID token pattern (D14); tracks may override */
  projectIdPatternDefault: string;
  /**
   * Admin-editable list of research areas offered in application forms and
   * marketplace filters (P3). Seeded per institution — never hardcoded in routes.
   * An 'Other' entry, if present, enables the free-text "other" field.
   */
  researchAreas: string[];
  featureToggles: Map<string, boolean>;
  /**
   * Per-event-type channel matrix (D19) — one row per notification template
   * key (services/notifications/templates.ts). An array, not a Mongoose Map:
   * template keys are dotted ('application.accepted', 'meeting.mom-approved'),
   * and Mongoose Map keys become literal BSON field names, which MongoDB
   * forbids from containing '.'. A key absent here uses the default (both
   * channels), so unmigrated event hooks are unaffected.
   */
  notificationChannels: Array<{ templateKey: string; inApp: boolean; email: boolean; emailMode?: 'immediate' | 'digest' }>;
  /** TTL retention for the Notification collection (D23), admin-configurable. */
  notificationRetention: { readDays: number; allDays: number };
  createdAt: Date;
  updatedAt: Date;
}

const SystemConfigSchema = new Schema<ISystemConfig>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
    unique: true,
  },
  instituteName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
  },
  instituteShortName: {
    type: String,
    trim: true,
    maxlength: 50,
  },
  logoUrl: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
  timezone: {
    type: String,
    required: true,
    trim: true,
    default: 'Asia/Kolkata',
    maxlength: 100,
  },
  supportEmail: {
    type: String,
    trim: true,
    maxlength: 200,
    validate: {
      validator: (email: string) => !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      message: 'supportEmail must be a valid email address',
    },
  },
  allowedEmailDomains: {
    type: [String],
    default: [],
    validate: {
      validator: (domains: string[]) =>
        domains.every(d => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d)),
      message: 'allowedEmailDomains must contain valid domain names',
    },
  },
  allowlistEmails: {
    type: [String],
    default: [],
    validate: {
      validator: (emails: string[]) => emails.every(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
      message: 'allowlistEmails must contain valid email addresses',
    },
  },
  defaultMinCharLimits: {
    type: Map,
    of: Number,
    default: {},
  },
  projectIdPatternDefault: {
    type: String,
    default: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
    maxlength: 100,
  },
  researchAreas: {
    type: [String],
    default: [],
    validate: {
      validator: (areas: string[]) => areas.every(a => a.trim().length > 0 && a.length <= 80),
      message: 'researchAreas entries must be non-empty and at most 80 characters',
    },
  },
  featureToggles: {
    type: Map,
    of: Boolean,
    default: {},
  },
  notificationChannels: {
    type: [{
      templateKey: { type: String, required: true, trim: true, maxlength: 100 },
      inApp: { type: Boolean, required: true },
      email: { type: Boolean, required: true },
      emailMode: { type: String, enum: ['immediate', 'digest'] },
      _id: false,
    }],
    default: [],
    validate: {
      validator: (rows: Array<{ templateKey: string }>) =>
        new Set(rows.map(r => r.templateKey)).size === rows.length,
      message: 'notificationChannels must not contain duplicate template keys',
    },
  },
  notificationRetention: {
    readDays: { type: Number, default: 90, min: 1, max: 3650 },
    allDays: { type: Number, default: 180, min: 1, max: 3650 },
  },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

export const SystemConfig = mongoose.model<ISystemConfig>('SystemConfig', SystemConfigSchema);
export default SystemConfig;
