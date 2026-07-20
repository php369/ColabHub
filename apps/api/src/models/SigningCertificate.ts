import mongoose, { Document, Schema } from 'mongoose';

/**
 * SigningCertificate — append-only history of the MoM PAdES signing certificates (D28/Phase 10).
 * Never stores private key material. Exists because Render env vars are overwritten in place on
 * each rotation (once/Term), so this collection is the only durable record of which cert was
 * live when — needed to answer "which MoMs did cert vN sign" during a suspected key leak, without
 * opening and parsing every signed PDF in R2. Rows are never deleted, only transitioned
 * active -> retired (or -> compromised).
 */
export type SigningCertificateStatus = 'active' | 'retired' | 'compromised';

export interface ISigningCertificate extends Document {
  _id: mongoose.Types.ObjectId;
  version: number; // monotonic, never reused or renumbered
  fingerprintSha256: string; // hex SHA-256 of the DER-encoded public cert
  publicCertPem: string; // public cert only — never the private key
  notBefore: Date; // the X.509 cert's own validity window
  notAfter: Date;
  status: SigningCertificateStatus;
  termId?: mongoose.Types.ObjectId; // informational only — NOT enforced against term boundaries
  rotatedOutAt?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SigningCertificateSchema = new Schema<ISigningCertificate>({
  version: { type: Number, required: true, unique: true },
  fingerprintSha256: { type: String, required: true, trim: true, lowercase: true, maxlength: 64 },
  publicCertPem: { type: String, required: true },
  notBefore: { type: Date, required: true },
  notAfter: { type: Date, required: true },
  status: {
    type: String,
    enum: ['active', 'retired', 'compromised'],
    required: true,
    default: 'active',
  },
  termId: { type: Schema.Types.ObjectId, ref: 'Term' },
  rotatedOutAt: { type: Date },
  notes: { type: String, trim: true, maxlength: 1000 },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

// Enforces "at most one active cert" at the DB level rather than relying on the rotation
// script's ordering — a partial unique index only counts documents where status === 'active'.
SigningCertificateSchema.index(
  { status: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);

export const SigningCertificate = mongoose.model<ISigningCertificate>('SigningCertificate', SigningCertificateSchema);
export default SigningCertificate;
