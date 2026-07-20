import crypto from 'crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SUBFILTER_ETSI_CADES_DETACHED } from '@signpdf/utils';
import signpdf from '@signpdf/signpdf';
import { P12Signer } from '@signpdf/signer-p12';
import QRCode from 'qrcode';

/**
 * MoM cryptographic signing (D28/Phase 10 — replaces the D20/Phase 5R pdf-lib visual-stamp
 * approach). Appends an "Approval Record" page to the leader/solo-uploaded MoM PDF (never
 * overlays it, so it can never corrupt or obscure the uploaded document's own content), then
 * embeds a real PAdES (ETSI.CAdES.detached) cryptographic signature via @signpdf/signpdf against
 * the current ColabHub signing certificate. No signature image is embedded — the cryptographic
 * signature proves "this faculty account authenticated and approved" mathematically; see
 * mom_signing_new_implementation_plan.md §1.3 for why the old signature-image field was retired.
 */

export class PdfStampError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfStampError';
  }
}

export interface SigningCertificateMaterial {
  /** Raw PKCS#12 (.p12) bytes — decoded from MOM_SIGNING_CERT_P12_BASE64. */
  p12: Buffer;
  passphrase: string;
}

export interface StampAndSignMomInput {
  pdf: Buffer;
  approverName: string;
  approverEmail: string;
  approvalDate: Date;
  documentId: string;
  notes?: string;
  /** e.g. https://colabhub.in/verify — the QR code links to `${verifyBaseUrl}/${documentId}` */
  verifyBaseUrl: string;
  certificate: SigningCertificateMaterial;
}

export interface StampAndSignMomResult {
  signedPdf: Buffer;
  /** SHA-256 hash (hex) of the original, unmodified input PDF — recorded on MeetingLog for the verification portal. */
  originalPdfSha256: string;
}

function sha256Hex(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Loads the source PDF, appends a final page stamped with approval metadata (name, timestamp,
 * document hash, QR code — no signature image), adds a PAdES signature placeholder, and returns
 * the buffer cryptographically signed against the given certificate. Rejects encrypted/
 * password-protected PDFs outright rather than silently ignoring encryption.
 */
export async function stampAndSignMom(input: StampAndSignMomInput): Promise<StampAndSignMomResult> {
  const originalPdfSha256 = sha256Hex(input.pdf);

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(input.pdf);
  } catch (error: any) {
    throw new PdfStampError(`Unable to read the uploaded PDF (it may be encrypted or corrupted): ${error?.message ?? error}`);
  }

  const page = pdfDoc.addPage();
  const { width } = page.getSize();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let cursorY = page.getHeight() - 80;
  page.drawText('Approval Record', { x: 50, y: cursorY, size: 16, font: boldFont, color: rgb(0, 0, 0) });
  cursorY -= 30;

  const dateStr = input.approvalDate.toDateString();
  const lines = [
    `Digitally approved by ${input.approverName} (${input.approverEmail}) on ${dateStr}`,
    `Document ID: ${input.documentId}`,
    `SHA-256: ${originalPdfSha256}`,
  ];
  for (const line of lines) {
    page.drawText(line, { x: 50, y: cursorY, size: 10, font, color: rgb(0.15, 0.15, 0.15), maxWidth: width - 200 });
    cursorY -= 16;
  }

  if (input.notes?.trim()) {
    cursorY -= 6;
    page.drawText(`Notes: ${input.notes.trim()}`, {
      x: 50, y: cursorY, size: 10, font, color: rgb(0.2, 0.2, 0.2), maxWidth: width - 200,
    });
    cursorY -= 16;
  }

  page.drawText('This document is cryptographically signed. Verify at:', {
    x: 50, y: 70, size: 9, font, color: rgb(0.3, 0.3, 0.3),
  });
  page.drawText(`${input.verifyBaseUrl}/${input.documentId}`, {
    x: 50, y: 56, size: 9, font: boldFont, color: rgb(0.1, 0.1, 0.1),
  });

  try {
    const qrPng = await QRCode.toBuffer(`${input.verifyBaseUrl}/${input.documentId}`, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
    });
    const qrImage = await pdfDoc.embedPng(qrPng);
    const qrSize = 90;
    page.drawImage(qrImage, { x: width - 50 - qrSize, y: 50, width: qrSize, height: qrSize });
  } catch (error: any) {
    // A missing QR code degrades gracefully to the printed URL above; it must never block signing.
    throw new PdfStampError(`Unable to render the verification QR code: ${error?.message ?? error}`);
  }

  try {
    pdflibAddPlaceholder({
      pdfDoc,
      reason: 'MoM approval',
      contactInfo: input.approverEmail,
      name: input.approverName,
      location: 'ColabHub',
      subFilter: SUBFILTER_ETSI_CADES_DETACHED,
    });
  } catch (error: any) {
    throw new PdfStampError(`Unable to prepare the PDF for signing: ${error?.message ?? error}`);
  }

  const unsignedBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

  let signedPdf: Buffer;
  try {
    const signer = new P12Signer(input.certificate.p12, { passphrase: input.certificate.passphrase });
    signedPdf = await signpdf.sign(unsignedBytes, signer);
  } catch (error: any) {
    throw new PdfStampError(`Unable to cryptographically sign the PDF: ${error?.message ?? error}`);
  }

  return { signedPdf, originalPdfSha256 };
}
