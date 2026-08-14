import mongoose, { Document, Schema } from 'mongoose';

/**
 * M4: idempotency ledger for Razorpay webhook delivery — Razorpay retries a webhook on any
 * non-2xx response (or timeout), so the same event id can arrive more than once. A unique index
 * on `eventId` makes a second delivery a no-op at the DB layer rather than a re-run of the state
 * transition. TTL-bounded (Razorpay doesn't retry indefinitely) so this collection doesn't grow
 * unbounded — same retention discipline as this repo's other TTL collections
 * (InstitutePocOtpVerification, InstitutePocEmailOtpVerification).
 */
export interface IRazorpayWebhookEvent extends Document {
  _id: mongoose.Types.ObjectId;
  eventId: string;
  eventType: string;
  receivedAt: Date;
  createdAt: Date;
}

const RazorpayWebhookEventSchema = new Schema<IRazorpayWebhookEvent>({
  eventId: { type: String, required: true, trim: true, maxlength: 100 },
  eventType: { type: String, required: true, trim: true, maxlength: 100 },
  receivedAt: { type: Date, required: true, default: Date.now },
}, {
  timestamps: { createdAt: true, updatedAt: false },
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

RazorpayWebhookEventSchema.index({ eventId: 1 }, { unique: true });
// 90 days is well beyond any realistic Razorpay retry window — bounds collection growth without
// risking a dedupe miss on a legitimately-delayed retry.
RazorpayWebhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const RazorpayWebhookEvent = mongoose.model<IRazorpayWebhookEvent>('RazorpayWebhookEvent', RazorpayWebhookEventSchema);
export default RazorpayWebhookEvent;
