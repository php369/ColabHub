import mongoose, { Document, Schema } from 'mongoose';

/**
 * Singleton doc (fixed `_id: 'singleton'`) holding the global-admin's master
 * switch for self-serve institute onboarding — same pattern as
 * PlatformEmailConfig / PlatformBillingConfig, and for the same reason: this
 * is platform-wide state with no institute to scope to, not something
 * SystemConfig (institute-scoped) fits, and the funnel's first route runs
 * *before* any Institute row exists.
 *
 * Exists so the owner can pause the whole enrollment funnel (new rows, the
 * wizard, checkout) from the Enrolments page in one click, without a Render
 * env-var change + redeploy (a brief service blip that matters if it lands
 * during peak traffic). Read via platformOnboardingConfigService's
 * `isOnboardingEnabled()`, which fails **open** (treats a missing/malformed
 * doc or any read error as enabled) — see that file for the reasoning.
 *
 * The doc is only ever written when the toggle is actually flipped; a fresh
 * deployment with no doc behaves as fully enabled.
 */
export interface IPlatformOnboardingConfig extends Omit<Document, '_id'> {
  _id: string;
  /** false = funnel paused. Absent doc / absent field = enabled (fail-open). */
  enabled: boolean;
  /** Optional internal note on why it was paused — never shown to visitors. */
  note?: string;
  /** Email of the admin who last flipped the switch (audit convenience). */
  updatedByEmail?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PlatformOnboardingConfigSchema = new Schema<IPlatformOnboardingConfig>({
  _id: { type: String, required: true },
  enabled: { type: Boolean, required: true, default: true },
  note: { type: String, trim: true, maxlength: 500 },
  updatedByEmail: { type: String, trim: true, maxlength: 200 },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

export const PlatformOnboardingConfig = mongoose.model<IPlatformOnboardingConfig>(
  'PlatformOnboardingConfig',
  PlatformOnboardingConfigSchema,
);
export default PlatformOnboardingConfig;
