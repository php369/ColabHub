import mongoose, { Document, Schema } from 'mongoose';

/**
 * Short-lived SMS OTP record for the institute enrollment form's point
 * of contact — same shape and reasoning as MobileOtpVerification.ts (salted
 * hash, TTL self-delete, attempt cap), but keyed by `instituteId` instead of
 * `userId`: this flow is unauthenticated (no session exists on the public
 * enrollment form), and the Institute row already exists as a stable anchor
 * from generate-link time onward. Kept as a separate model rather than
 * generalizing MobileOtpVerification — the two flows have genuinely
 * different trust models (authenticated user vs. public token-holder) and a
 * shared "subject id" field would blur that distinction.
 */

const MAX_ATTEMPTS = 5;
const OTP_TTL_MINUTES = 10;

export interface IInstitutePocOtpVerification extends Document {
  _id: mongoose.Types.ObjectId;
  instituteId: mongoose.Types.ObjectId;
  /** Full E.164 number — always +91 + 10 digits (Indian format assumed on this form). */
  phoneE164: string;
  codeHash: string;
  codeSalt: string;
  attempts: number;
  /** How many send/resend requests have completed for this institute (cost control). */
  sendCount: number;
  lastSentAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const InstitutePocOtpVerificationSchema = new Schema<IInstitutePocOtpVerification>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
    unique: true,
  },
  phoneE164: {
    type: String,
    required: true,
    trim: true,
  },
  codeHash: {
    type: String,
    required: true,
  },
  codeSalt: {
    type: String,
    required: true,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  sendCount: {
    type: Number,
    default: 0,
  },
  lastSentAt: {
    type: Date,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
}, {
  timestamps: true,
});

InstitutePocOtpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export { MAX_ATTEMPTS, OTP_TTL_MINUTES };
export const InstitutePocOtpVerification = mongoose.model<IInstitutePocOtpVerification>('InstitutePocOtpVerification', InstitutePocOtpVerificationSchema);
export default InstitutePocOtpVerification;
