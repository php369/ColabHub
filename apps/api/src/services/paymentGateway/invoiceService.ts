import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage, RGB } from 'pdf-lib';
import { StorageService } from '../storageService';
import { config } from '../../config/environment';
import { Institute } from '../../models/Institute';
import type { IPaymentRecord } from '../../models/PaymentRecord';

/**
 * M4/MD11/MD12: ColabHub itemized tax invoice — independent of Razorpay's receipt.
 * Number form is `{instituteCode}-{seq}` (e.g. KVV4TUR8-0001); the download filename is
 * `Invoice-{number}.pdf`. Layout follows a hosted-invoice document: brand bar at the top
 * edge, Invoice heading + mark, from/bill-to columns, line table, discount-aware totals.
 */

const INVOICE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BRAND = rgb(0, 60 / 255, 211 / 255); // #003CD3 — ColabHub mark
const INK = rgb(0.12, 0.12, 0.12);
const MUTED = rgb(0.42, 0.42, 0.42);
const RULE = rgb(0.82, 0.82, 0.82);
/** US Letter — 8.50 × 11.00 in at 72 pt/in */
const PAGE_WIDTH_PT = 612;
const PAGE_HEIGHT_PT = 792;
/** Equal inset for title cap-top / logo top from page top, and content from left/right. */
const MARGIN = 32;
const BRAND_BAR_H = 3.25;
const INVOICE_TITLE_SIZE = 20;
const META_VALUE_X = 100;
const TOTALS_LABEL_X = 300;
const TOTALS_VALUE_GAP = 56;

export function invoicePdfFilename(invoiceNumber: string): string {
  return `Invoice-${invoiceNumber}.pdf`;
}

/**
 * Absolute link to the authenticated hosted-invoice page (`/billing/invoice/{number}`), for
 * notification emails. Never put `PaymentRecord.ourInvoiceUrl` in an email — that is an internal
 * `r2://…` object ref, not a resolvable URL, and it dead-ends the moment a mail client wraps it
 * in click tracking.
 */
export function hostedInvoiceUrl(invoiceNumber: string): string {
  return `${config.FRONTEND_URL}/billing/invoice/${encodeURIComponent(invoiceNumber)}`;
}

export function newInvoicePublicToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

function randomInvoiceCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += INVOICE_CODE_ALPHABET[bytes[i]! % INVOICE_CODE_ALPHABET.length];
  }
  return out;
}

async function ensureInvoiceCode(instituteId: mongoose.Types.ObjectId): Promise<string> {
  const existing = await Institute.findById(instituteId).select('invoiceCode');
  if (existing?.invoiceCode) return existing.invoiceCode;

  for (let attempt = 0; attempt < 12; attempt++) {
    const code = randomInvoiceCode();
    try {
      const updated = await Institute.findOneAndUpdate(
        { _id: instituteId, $or: [{ invoiceCode: { $exists: false } }, { invoiceCode: null }] },
        { $set: { invoiceCode: code } },
        { new: true },
      );
      if (updated?.invoiceCode) return updated.invoiceCode;
      const raced = await Institute.findById(instituteId).select('invoiceCode');
      if (raced?.invoiceCode) return raced.invoiceCode;
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }
  throw new Error('Could not allocate a unique invoice code for this institute');
}

/** Atomically reserve the next per-institute invoice number (`CODE-0001`). */
export async function generateInvoiceNumber(instituteId: mongoose.Types.ObjectId): Promise<string> {
  const code = await ensureInvoiceCode(instituteId);
  const updated = await Institute.findByIdAndUpdate(
    instituteId,
    { $inc: { invoiceSequence: 1 } },
    { new: true, select: 'invoiceSequence' },
  );
  const seq = updated?.invoiceSequence ?? 1;
  return `${code}-${String(seq).padStart(4, '0')}`;
}

function money(paise: number): string {
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Rs. ${formatted}`;
}

function formatPeriod(start: Date, end: Date): string {
  const left = start.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const right = end.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return `${left} - ${right}`;
}

function formatLongDate(date: Date): string {
  return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function providerSupportEmail(): string {
  return config.INVOICE_EMAIL ?? 'info@colabhub.in';
}

/**
 * Mirrors apps/web/src/utils/addressFormat.ts's line grouping (city+district, then state+PIN) —
 * kept as a small duplicated pure function rather than a cross-package import since apps/api and
 * apps/web don't share a common utils package.
 */
function formatCityDistrictLine(city?: string, district?: string): string | undefined {
  const line = [city?.trim(), district?.trim()].filter(Boolean).join(', ');
  return line || undefined;
}

function formatStatePinLine(state?: string, pin?: string): string | undefined {
  const line = [state?.trim(), pin?.trim()].filter(Boolean).join(' - ');
  return line || undefined;
}

function providerFromLines(): string[] {
  const lines: string[] = [];
  if (config.PROVIDER_ADDRESS_LINE1) lines.push(config.PROVIDER_ADDRESS_LINE1);
  const cityLine = formatCityDistrictLine(config.PROVIDER_ADDRESS_CITY, undefined);
  if (cityLine) lines.push(cityLine);
  const stateLine = formatStatePinLine(config.PROVIDER_ADDRESS_STATE, config.PROVIDER_ADDRESS_PIN);
  if (stateLine) lines.push(stateLine);
  lines.push(config.PROVIDER_ADDRESS_COUNTRY || 'India');
  if (config.PROVIDER_GSTIN) lines.push(`GSTIN: ${config.PROVIDER_GSTIN}`);
  lines.push(providerSupportEmail());
  return lines;
}

interface AddressSection {
  heading?: string;
  lines: string[];
}

function universityAddressLines(record: IPaymentRecord): string[] {
  const lines: string[] = [];
  if (record.addressee.legalName?.trim()) lines.push(record.addressee.legalName.trim());
  if (record.addressee.line1?.trim()) lines.push(record.addressee.line1.trim());
  if (record.addressee.line2?.trim()) lines.push(record.addressee.line2.trim());
  const cityLine = formatCityDistrictLine(record.addressee.city, record.addressee.district);
  if (cityLine) lines.push(cityLine);
  const stateLine = formatStatePinLine(record.addressee.state, record.addressee.pin);
  if (stateLine) lines.push(stateLine);
  lines.push(record.addressee.country?.trim() || 'India');
  if (record.addressee.gstin?.trim()) lines.push(`GSTIN: ${record.addressee.gstin.trim()}`);
  return lines;
}

function payerContactLines(record: IPaymentRecord): string[] {
  const lines: string[] = [];
  if (record.payer.name?.trim()) lines.push(record.payer.name.trim());
  if (record.payer.mobile?.trim()) lines.push(record.payer.mobile.trim());
  if (record.payer.email?.trim()) lines.push(record.payer.email.trim());
  return lines;
}

function billToSections(record: IPaymentRecord): AddressSection[] {
  if (record.billedTo === 'university') {
    return [
      { lines: universityAddressLines(record) },
      { heading: 'Paid by', lines: payerContactLines(record) },
    ];
  }
  const lines: string[] = [];
  lines.push(record.payer.name.trim());
  if (record.addressee.line1?.trim()) lines.push(record.addressee.line1.trim());
  if (record.addressee.line2?.trim()) lines.push(record.addressee.line2.trim());
  const cityLine = formatCityDistrictLine(record.addressee.city, record.addressee.district);
  if (cityLine) lines.push(cityLine);
  const stateLine = formatStatePinLine(record.addressee.state, record.addressee.pin);
  if (stateLine) lines.push(stateLine);
  lines.push(record.addressee.country?.trim() || 'India');
  if (record.payer.mobile?.trim()) lines.push(record.payer.mobile.trim());
  if (record.payer.email?.trim()) lines.push(record.payer.email.trim());
  return [{ lines }];
}

async function planLabel(record: IPaymentRecord): Promise<string> {
  if (!record.instituteId) return 'ColabHub Standard';
  try {
    const inst = await Institute.findById(record.instituteId).select('plan requestedTier');
    if (inst?.plan === 'institution' || inst?.requestedTier === 'institution') return 'ColabHub Institution';
  } catch {
    // preview scripts may pass a stub without a live Institute
  }
  return 'ColabHub Standard';
}

async function embedBrandMark(doc: PDFDocument): Promise<{ width: number; height: number; draw: (page: PDFPage, x: number, y: number) => void } | null> {
  const candidates = [
    path.resolve(__dirname, '../assets/colabhub-mark.png'),
    path.resolve(__dirname, '../../assets/colabhub-mark.png'),
    path.resolve(process.cwd(), 'src/assets/colabhub-mark.png'),
  ];
  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) return null;
  try {
    const png = await doc.embedPng(fs.readFileSync(file));
    const height = 36;
    const width = (png.width / png.height) * height;
    return {
      width,
      height,
      draw: (page, x, y) => page.drawImage(png, { x, y, width, height }),
    };
  } catch {
    return null;
  }
}

interface DrawCtx {
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
}

function drawText(ctx: DrawCtx, text: string, opts: { x: number; size?: number; font?: PDFFont; color?: RGB; y?: number }) {
  ctx.page.drawText(text, {
    x: opts.x,
    y: opts.y ?? ctx.y,
    size: opts.size ?? 10,
    font: opts.font ?? ctx.font,
    color: opts.color ?? INK,
  });
}

function drawRight(ctx: DrawCtx, text: string, opts: { x: number; size?: number; font?: PDFFont; color?: RGB; y?: number }) {
  const font = opts.font ?? ctx.font;
  const size = opts.size ?? 10;
  drawText(ctx, text, { ...opts, font, size, x: opts.x - font.widthOfTextAtSize(text, size) });
}

function capHeight(fontSize: number): number {
  return fontSize * 0.718;
}

function titleBaselineY(pageHeight: number, fontSize: number): number {
  return pageHeight - MARGIN - capHeight(fontSize);
}

function drawMetaRow(ctx: DrawCtx, label: string, value: string, x: number) {
  drawText(ctx, label, { x, size: 10, color: INK });
  drawText(ctx, value, { x: x + META_VALUE_X, size: 10, color: INK });
  ctx.y -= 14;
}

function drawAddressBlock(
  ctx: DrawCtx,
  x: number,
  y: number,
  title: string,
  lines: string[],
  colWidth: number,
): number {
  drawText(ctx, title, { x, size: 10, font: ctx.bold, color: INK, y });
  let cursorY = y - 15;
  for (const line of lines) {
    for (const wrapped of wrapText(line, ctx.font, 9, colWidth)) {
      drawText(ctx, wrapped, { x, size: 9, color: INK, y: cursorY });
      cursorY -= 12;
    }
  }
  return cursorY;
}

function drawBillToBlock(
  ctx: DrawCtx,
  x: number,
  y: number,
  sections: AddressSection[],
  colWidth: number,
): number {
  drawText(ctx, 'Bill to', { x, size: 10, font: ctx.bold, color: INK, y });
  let cursorY = y - 15;
  for (const section of sections) {
    if (section.heading) {
      cursorY -= 8;
      drawText(ctx, section.heading, { x, size: 9, font: ctx.bold, color: INK, y: cursorY });
      cursorY -= 14;
    }
    for (const line of section.lines) {
      for (const wrapped of wrapText(line, ctx.font, 9, colWidth)) {
        drawText(ctx, wrapped, { x, size: 9, color: INK, y: cursorY });
        cursorY -= 12;
      }
    }
  }
  return cursorY;
}

async function renderInvoicePdf(record: IPaymentRecord, invoiceNumber: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([PAGE_WIDTH_PT, PAGE_HEIGHT_PT]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const left = MARGIN;
  const right = pageWidth - MARGIN;
  const totalsValueX = right;
  const totalsLabelMaxWidth = totalsValueX - TOTALS_LABEL_X - TOTALS_VALUE_GAP;
  const ctx: DrawCtx = { page, font, bold, y: pageHeight - 52 };
  const itemLabel = await planLabel(record);

  page.drawRectangle({ x: 0, y: pageHeight - BRAND_BAR_H, width: pageWidth, height: BRAND_BAR_H, color: BRAND });

  const mark = await embedBrandMark(doc);
  if (mark) {
    mark.draw(page, right - mark.width, pageHeight - MARGIN - mark.height);
  }

  const titleY = titleBaselineY(pageHeight, INVOICE_TITLE_SIZE);
  drawText(ctx, 'Invoice', { x: left, size: INVOICE_TITLE_SIZE, font: bold, y: titleY });

  ctx.y = titleY - 22;
  drawMetaRow(ctx, 'Invoice number', invoiceNumber, left);
  drawMetaRow(ctx, 'Date of issue', formatLongDate(record.timestamp), left);
  drawMetaRow(ctx, 'Date due', formatLongDate(record.timestamp), left);

  ctx.y -= 18;
  const colGap = 20;
  const contentWidth = right - left;
  const fromColWidth = Math.round(contentWidth * 0.36);
  const billColWidth = contentWidth - fromColWidth - colGap;
  const rightCol = left + fromColWidth + colGap;
  const blockTop = ctx.y;

  const leftY = drawAddressBlock(ctx, left, blockTop, 'ColabHub', providerFromLines(), fromColWidth);
  const rightY = drawBillToBlock(ctx, rightCol, blockTop, billToSections(record), billColWidth);

  ctx.y = Math.min(leftY, rightY) - 24;
  drawText(ctx, `${money(record.total)} due ${formatLongDate(record.timestamp)}`, { x: left, size: 13, font: bold });
  ctx.y -= 28;

  const cols = { desc: left, qty: 352, unit: 458, amount: right };
  drawText(ctx, 'Description', { x: cols.desc, size: 9, font: bold, color: MUTED });
  drawRight(ctx, 'Qty', { x: cols.qty, size: 9, font: bold, color: MUTED });
  drawRight(ctx, 'Unit price', { x: cols.unit, size: 9, font: bold, color: MUTED });
  drawRight(ctx, 'Amount', { x: cols.amount, size: 9, font: bold, color: MUTED });
  ctx.y -= 8;
  page.drawLine({ start: { x: left, y: ctx.y }, end: { x: right, y: ctx.y }, thickness: 0.9, color: INK });
  ctx.y -= 18;

  const periodEnd = addMonths(record.timestamp, 1);
  drawText(ctx, itemLabel, { x: cols.desc, size: 10, font });
  drawRight(ctx, '1', { x: cols.qty, size: 10 });
  drawRight(ctx, money(record.subtotal), { x: cols.unit, size: 10 });
  drawRight(ctx, money(record.subtotal), { x: cols.amount, size: 10 });
  ctx.y -= 13;
  drawText(ctx, formatPeriod(record.timestamp, periodEnd), { x: cols.desc, size: 10, color: INK });
  ctx.y -= 26;

  const drawTotalRow = (label: string, value: string, opts?: { boldValue?: boolean; rule?: boolean }) => {
    if (opts?.rule) {
      page.drawLine({ start: { x: TOTALS_LABEL_X, y: ctx.y + 10 }, end: { x: right, y: ctx.y + 10 }, thickness: 0.4, color: RULE });
    }
    const valueFont = opts?.boldValue ? bold : font;
    const labelLines = wrapText(label, font, 10, totalsLabelMaxWidth);
    const rowStartY = ctx.y;
    labelLines.forEach((line, index) => {
      drawText(ctx, line, { x: TOTALS_LABEL_X, y: rowStartY - index * 13, size: 10, font, color: INK });
    });
    drawRight(ctx, value, {
      x: totalsValueX,
      y: rowStartY,
      size: 10,
      font: valueFont,
      color: INK,
    });
    ctx.y -= Math.max(16, labelLines.length * 13 + 3);
  };

  drawTotalRow('Subtotal', money(record.subtotal), { rule: true });
  if (record.discountAmount > 0) {
    const pct = record.subtotal > 0 ? Math.round((record.discountAmount / record.subtotal) * 100) : 0;
    const promoLabel = record.promoCodeUsed
      ? `${record.promoCodeUsed} (${pct}% off)`
      : 'Discount';
    drawTotalRow(promoLabel, `- ${money(record.discountAmount)}`, { rule: true });
  }
  if (record.taxAmount.cgst > 0 || record.taxAmount.sgst > 0) {
    drawTotalRow('CGST', money(record.taxAmount.cgst), { rule: true });
    drawTotalRow('SGST', money(record.taxAmount.sgst), { rule: true });
  }
  if (record.taxAmount.igst > 0) {
    drawTotalRow('GST (18%)', money(record.taxAmount.igst), { rule: true });
  }
  drawTotalRow('Total', money(record.total), { rule: true });
  drawTotalRow('Amount due', money(record.total), { boldValue: true, rule: true });

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

export interface GeneratedInvoice {
  invoiceNumber: string;
  url: string;
  publicToken: string;
}

async function uploadInvoicePdf(record: IPaymentRecord, invoiceNumber: string): Promise<string> {
  const pdf = await renderInvoicePdf(record, invoiceNumber);
  const upload = await StorageService.uploadFile(
    pdf,
    invoicePdfFilename(invoiceNumber),
    'invoices',
    'application/pdf',
  );
  return upload.url;
}

/** Renders, uploads, and returns the invoice reference. Does not mutate/save the PaymentRecord. */
export async function generateInvoiceForPayment(record: IPaymentRecord): Promise<GeneratedInvoice> {
  const invoiceNumber = await generateInvoiceNumber(record.instituteId);
  const url = await uploadInvoicePdf(record, invoiceNumber);
  return { invoiceNumber, url, publicToken: newInvoicePublicToken() };
}

/** Rebuild the PDF for an already-numbered invoice (layout refresh / address fix). Keeps the number. */
export async function regenerateInvoicePdf(record: IPaymentRecord): Promise<{ url: string; publicToken: string }> {
  if (!record.ourInvoiceNumber) {
    throw new Error('Cannot regenerate an invoice that has no number');
  }
  const url = await uploadInvoicePdf(record, record.ourInvoiceNumber);
  return { url, publicToken: record.invoicePublicToken || newInvoicePublicToken() };
}

/** Used by scripts/tests that only need the PDF bytes (no upload). */
export async function renderInvoicePdfForPreview(record: IPaymentRecord, invoiceNumber: string): Promise<Buffer> {
  return renderInvoicePdf(record, invoiceNumber);
}
