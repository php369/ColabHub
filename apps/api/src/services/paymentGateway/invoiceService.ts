import mongoose, { Schema } from 'mongoose';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { StorageService } from '../storageService';
import { config } from '../../config/environment';
import type { IPaymentRecord } from '../../models/PaymentRecord';

/**
 * M4/MD11/MD12: our own itemized invoice — independent of whatever Razorpay's own receipt shows
 * (Razorpay only ever sees the final charged amount). Generated server-side at payment-success
 * time for every payment, discounted or not, and stored as an immutable snapshot on
 * `PaymentRecord` (addressing/amount fields never re-derived from a later Institute edit).
 */

interface IInvoiceCounter extends mongoose.Document {
  year: number;
  seq: number;
}

const InvoiceCounterSchema = new Schema<IInvoiceCounter>({
  year: { type: Number, required: true },
  seq: { type: Number, required: true, default: 0 },
});
InvoiceCounterSchema.index({ year: 1 }, { unique: true });

const InvoiceCounter = mongoose.model<IInvoiceCounter>('InvoiceCounter', InvoiceCounterSchema);

/** Atomically reserve the next sequential invoice number for the current calendar year —
 * same findOneAndUpdate+$inc+upsert pattern as projectIdService.ts's nextSequence, so concurrent
 * webhook deliveries can never collide on a number. */
export async function generateInvoiceNumber(atDate: Date = new Date()): Promise<string> {
  const year = atDate.getUTCFullYear();
  const counter = await InvoiceCounter.findOneAndUpdate(
    { year },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `INV-${year}-${String(counter.seq).padStart(6, '0')}`;
}

function money(paise: number): string {
  return `Rs. ${(paise / 100).toFixed(2)}`;
}

async function renderInvoicePdf(record: IPaymentRecord, invoiceNumber: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0.1, 0.1, 0.1);
  const gray = rgb(0.4, 0.4, 0.4);

  let y = 800;
  const left = 50;
  const lineHeight = 16;

  const draw = (text: string, opts: { x?: number; size?: number; f?: typeof font; color?: ReturnType<typeof rgb> } = {}) => {
    page.drawText(text, { x: opts.x ?? left, y, size: opts.size ?? 10, font: opts.f ?? font, color: opts.color ?? black });
  };
  const nl = (n = 1) => { y -= lineHeight * n; };

  draw('TAX INVOICE', { f: bold, size: 18 });
  nl(1.5);
  draw(`Invoice No: ${invoiceNumber}`, { f: bold });
  nl();
  draw(`Date: ${record.timestamp.toISOString().slice(0, 10)}`);
  nl(2);

  draw('From', { f: bold, color: gray, size: 9 });
  nl();
  draw(config.PROVIDER_LEGAL_NAME ?? 'Provider legal name not configured', { f: bold });
  nl();
  if (config.PROVIDER_GSTIN) { draw(`GSTIN: ${config.PROVIDER_GSTIN}`); nl(); }
  if (config.PROVIDER_ADDRESS_LINE1) {
    draw(config.PROVIDER_ADDRESS_LINE1); nl();
    draw([config.PROVIDER_ADDRESS_CITY, config.PROVIDER_ADDRESS_STATE, config.PROVIDER_ADDRESS_PIN].filter(Boolean).join(', ')); nl();
  }
  nl();

  draw('Billed To', { f: bold, color: gray, size: 9 });
  nl();
  if (record.billedTo === 'university' && record.addressee.legalName) {
    draw(record.addressee.legalName, { f: bold }); nl();
    if (record.addressee.gstin) { draw(`GSTIN: ${record.addressee.gstin}`); nl(); }
  } else {
    draw(record.payer.name, { f: bold }); nl();
  }
  draw(record.addressee.line1); nl();
  if (record.addressee.line2) { draw(record.addressee.line2); nl(); }
  draw(`${record.addressee.city}, ${record.addressee.state} ${record.addressee.pin}`); nl();
  nl();

  draw('Payment Details', { f: bold, color: gray, size: 9 });
  nl();
  draw(`Paid by: ${record.payer.name} (${record.payer.email}, ${record.payer.mobile})`); nl();
  if (record.razorpayPaymentId) { draw(`Payment reference: ${record.razorpayPaymentId}`); nl(); }
  nl();

  // Line items
  draw('Description', { f: bold, x: left }); draw('Amount', { f: bold, x: 480 });
  nl();
  page.drawLine({ start: { x: left, y: y + 4 }, end: { x: 545, y: y + 4 }, thickness: 0.5, color: gray });
  nl();
  draw('Subtotal'); draw(money(record.subtotal), { x: 480 });
  nl();
  if (record.discountAmount > 0) {
    draw(`Discount${record.promoCodeUsed ? ` (${record.promoCodeUsed})` : ''}`);
    draw(`- ${money(record.discountAmount)}`, { x: 480 });
    nl();
  }
  if (record.taxAmount.cgst > 0 || record.taxAmount.sgst > 0) {
    draw('CGST'); draw(money(record.taxAmount.cgst), { x: 480 }); nl();
    draw('SGST'); draw(money(record.taxAmount.sgst), { x: 480 }); nl();
  }
  if (record.taxAmount.igst > 0) {
    draw('IGST'); draw(money(record.taxAmount.igst), { x: 480 }); nl();
  }
  page.drawLine({ start: { x: left, y: y + 4 }, end: { x: 545, y: y + 4 }, thickness: 0.5, color: gray });
  nl();
  draw('Total', { f: bold }); draw(money(record.total), { f: bold, x: 480 });
  nl(2);

  draw('This is a system-generated invoice.', { size: 8, color: gray });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export interface GeneratedInvoice {
  invoiceNumber: string;
  url: string;
}

/** Renders, uploads, and returns the invoice reference for a payment. Does not mutate/save the
 * PaymentRecord — the caller (webhookService) sets ourInvoiceNumber/ourInvoiceUrl and persists. */
export async function generateInvoiceForPayment(record: IPaymentRecord): Promise<GeneratedInvoice> {
  const invoiceNumber = await generateInvoiceNumber(record.timestamp);
  const pdf = await renderInvoicePdf(record, invoiceNumber);
  const upload = await StorageService.uploadFile(pdf, `${invoiceNumber}.pdf`, 'invoices', 'application/pdf');
  return { invoiceNumber, url: upload.url };
}
