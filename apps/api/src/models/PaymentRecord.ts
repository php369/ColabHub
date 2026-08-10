import mongoose, { Document, Schema } from 'mongoose';

/**
 * M0/MD11/MD12: local invoice/payment ledger — generated independently of
 * whatever Razorpay's own receipt shows (MD11: Razorpay only ever sees the
 * final charged amount, never our subtotal/discount/tax breakdown).
 *
 * The `billedTo`/payer/addressee fields are immutable invoice-addressing
 * snapshots (MD12): copied from Institute at generation time (M4) and never
 * re-derived from the live Institute afterward — a later Billing-page edit
 * must only affect future invoices, never rewrite an issued one.
 */
export type PaymentRecordStatus = 'pending' | 'success' | 'failed' | 'refunded';
export type BilledTo = 'university' | 'individual';

/** MD12: addressee snapshot — legalName/gstin only populated when billedTo is 'university'. */
export interface IInvoiceAddressee {
  legalName?: string;
  gstin?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pin: string;
}

/** MD12: the payer's own details, shown alongside the addressee to prove who actually paid. */
export interface IInvoicePayer {
  name: string;
  email: string;
  mobile: string;
}

export interface IPaymentRecord extends Document {
  _id: mongoose.Types.ObjectId;
  instituteId: mongoose.Types.ObjectId;
  subtotal: number;
  discountAmount: number;
  promoCodeUsed?: string;
  taxAmount: {
    cgst: number;
    sgst: number;
    igst: number;
  };
  total: number;
  status: PaymentRecordStatus;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  razorpaySubscriptionId?: string;
  ourInvoiceNumber?: string;
  ourInvoiceUrl?: string;
  timestamp: Date;

  // --- MD12 immutable invoice-addressing snapshot ---
  billedTo: BilledTo;
  payer: IInvoicePayer;
  addressee: IInvoiceAddressee;

  createdAt: Date;
  updatedAt: Date;
}

const InvoiceAddresseeSchema = new Schema<IInvoiceAddressee>({
  legalName: { type: String, trim: true, maxlength: 200 },
  gstin: { type: String, trim: true, uppercase: true, maxlength: 15 },
  line1: { type: String, required: true, trim: true, maxlength: 300 },
  line2: { type: String, trim: true, maxlength: 300 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  pin: { type: String, required: true, trim: true, maxlength: 12 },
}, { _id: false });

const InvoicePayerSchema = new Schema<IInvoicePayer>({
  name: { type: String, required: true, trim: true, maxlength: 200 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
  mobile: { type: String, required: true, trim: true, maxlength: 20 },
}, { _id: false });

const PaymentRecordSchema = new Schema<IPaymentRecord>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
    index: true,
  },
  subtotal: { type: Number, required: true, min: 0 },
  discountAmount: { type: Number, required: true, default: 0, min: 0 },
  promoCodeUsed: { type: String, trim: true, maxlength: 40 },
  taxAmount: {
    cgst: { type: Number, required: true, default: 0, min: 0 },
    sgst: { type: Number, required: true, default: 0, min: 0 },
    igst: { type: Number, required: true, default: 0, min: 0 },
  },
  total: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['pending', 'success', 'failed', 'refunded'],
    required: true,
    default: 'pending',
  },
  razorpayPaymentId: { type: String, trim: true, maxlength: 200 },
  razorpayOrderId: { type: String, trim: true, maxlength: 200 },
  razorpaySubscriptionId: { type: String, trim: true, maxlength: 200 },
  ourInvoiceNumber: { type: String, trim: true, maxlength: 50 },
  ourInvoiceUrl: { type: String, trim: true, maxlength: 2000 },
  timestamp: { type: Date, required: true, default: Date.now },
  billedTo: {
    type: String,
    enum: ['university', 'individual'],
    required: true,
  },
  payer: { type: InvoicePayerSchema, required: true },
  addressee: { type: InvoiceAddresseeSchema, required: true },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

PaymentRecordSchema.index({ instituteId: 1, timestamp: -1 });
// Sequential invoice numbers are M4's job to generate; the uniqueness constraint
// lands now so no invalid-number collision can ever be written, even before M4 exists.
PaymentRecordSchema.index(
  { ourInvoiceNumber: 1 },
  { unique: true, partialFilterExpression: { ourInvoiceNumber: { $exists: true } } }
);

export const PaymentRecord = mongoose.model<IPaymentRecord>('PaymentRecord', PaymentRecordSchema);
export default PaymentRecord;
