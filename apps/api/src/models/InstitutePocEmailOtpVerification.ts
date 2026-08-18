import mongoose, { Document, Schema } from 'mongoose';

/**
 * M0/MD10: email-OTP sibling of InstitutePocOtpVerification.ts (SMS), for the
 * onboarding form's POC email verification (both self-serve tiers). Mirrors
 * shape exactly (salted hash, TTL self-delete, attempt cap) — same unauthenticated
 * public-form trust model, keyed by instituteId, kept as a separate collection
 * rather than generalizing the SMS model (same reasoning as that file's own doc
 * comment: the two flows have genuinely different trust models).
 */

const MAX_ATTEMPTS = 5;
const OTP_TTL_MINUTES = 10;

export interface IInstitutePocEmailOtpVerification extends Document {
  _id: mongoose.Types.ObjectId;
  instituteId: mongoose.Types.ObjectId;
  email: string;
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

const InstitutePocEmailOtpVerificationSchema = new Schema<IInstitutePocEmailOtpVerification>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
    unique: true,
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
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

InstitutePocEmailOtpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export { MAX_ATTEMPTS, OTP_TTL_MINUTES };
export const InstitutePocEmailOtpVerification = mongoose.model<IInstitutePocEmailOtpVerification>('InstitutePocEmailOtpVerification', InstitutePocEmailOtpVerificationSchema);
export default InstitutePocEmailOtpVerification;
