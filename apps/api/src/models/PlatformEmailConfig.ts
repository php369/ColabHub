import mongoose, { Document, Schema } from 'mongoose';

/**
 * Singleton doc (fixed `_id: 'singleton'`) holding the global-admin's runtime
 * email-provider override — same pattern as PlatformBillingConfig, and for
 * the same reason: this is platform-wide state with no institute to scope
 * to, not something SystemConfig (institute-scoped) fits.
 *
 * Exists specifically so switching providers doesn't require a Render env
 * var change + redeploy (a brief service blip during the redeploy, which
 * matters if it lands during a peak-traffic window) — see
 * emailAdapter.ts's getEmailAdapter() for how this is read, cached, and
 * layered against EMAIL_PROVIDER/auto-detection.
 */
export interface IPlatformEmailConfig extends Omit<Document, '_id'> {
  _id: string;
  /** undefined = no override; defers to EMAIL_PROVIDER env var, then auto-detection. */
  provider?: 'ses' | 'resend';
}

const PlatformEmailConfigSchema = new Schema<IPlatformEmailConfig>({
  _id: { type: String, required: true },
  provider: { type: String, enum: ['ses', 'resend'] },
});

export const PlatformEmailConfig = mongoose.model<IPlatformEmailConfig>('PlatformEmailConfig', PlatformEmailConfigSchema);
export default PlatformEmailConfig;
