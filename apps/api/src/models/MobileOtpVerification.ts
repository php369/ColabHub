import mongoose, { Document, Schema } from 'mongoose';

/**
 * Short-lived WhatsApp OTP record (GD2, G13). One active record per user —
 * a new send overwrites the previous one (findOneAndUpdate upsert in
 * mobileOtpService), so a stale unverified code can't linger alongside a
 * fresh one. Bound to `userId`, not just the phone number, so a code can
 * only ever verify the session that requested it (a submitted number a user
 * doesn't control still can't be verified by them).
 *
 * `codeHash`/`codeSalt` store a salted SHA-256 digest, never the plaintext
 * code — same "don't store a live credential" reasoning as a password.
 * `expiresAt` carries a TTL index so expired records self-delete rather than
 * accumulating; `attempts` caps brute-force guesses independently of the
 * time window (a 6-digit code is guessable in well under the expiry window
 * without a per-record attempt cap).
 */

const MAX_ATTEMPTS = 5;
const OTP_TTL_MINUTES = 10;

export interface IMobileOtpVerification extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  /** Full E.164 number the code was sent to (institute country code + User.mobileNumber). */
  phoneE164: string;
  codeHash: string;
  codeSalt: string;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MobileOtpVerificationSchema = new Schema<IMobileOtpVerification>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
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
  expiresAt: {
    type: Date,
    required: true,
  },
}, {
  timestamps: true,
});

MobileOtpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export { MAX_ATTEMPTS, OTP_TTL_MINUTES };
export const MobileOtpVerification = mongoose.model<IMobileOtpVerification>('MobileOtpVerification', MobileOtpVerificationSchema);
export default MobileOtpVerification;
