import mongoose, { Document, Schema } from 'mongoose';

/**
 * M4: singleton doc (fixed `_id: 'singleton'`) holding platform-wide (not per-institute) billing
 * state — currently just the one shared Razorpay `Plan` id for Standard tier's fixed price
 * (MD5). Institution tier gets a Plan per institute instead (stored on `Institute.razorpayPlanId`)
 * since its price is admin-set per deal. A dedicated tiny collection rather than folding into
 * `SystemConfig`, which is institute-scoped (`getEffectiveSystemConfig(instituteId)`) — this is
 * the one piece of billing state that has no institute to scope to.
 */
export interface IPlatformBillingConfig extends Omit<Document, '_id'> {
  _id: string;
  standardPlanId?: string;
}

const PlatformBillingConfigSchema = new Schema<IPlatformBillingConfig>({
  _id: { type: String, required: true },
  standardPlanId: { type: String, trim: true, maxlength: 200 },
});

export const PlatformBillingConfig = mongoose.model<IPlatformBillingConfig>('PlatformBillingConfig', PlatformBillingConfigSchema);
export default PlatformBillingConfig;
