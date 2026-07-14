import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Pure-JS PDF signature stamping (D20/Phase 5R — replaces the LaTeX MoM pipeline's
 * \includegraphics signature block). Appends a single approval page to the
 * leader/solo-uploaded MoM PDF rather than overlaying it, so it can never corrupt
 * or obscure the uploaded document's own content.
 */

export class PdfStampError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfStampError';
  }
}

export interface StampApprovalInput {
  pdf: Buffer;
  approverName: string;
  approvalDate: Date;
  notes?: string;
  signature?: { data: Buffer; contentType: string };
}

/**
 * Loads the source PDF, appends a final page stamped with the approver's
 * signature image (or a typed fallback) plus approval metadata, and returns
 * the combined PDF. Rejects encrypted/password-protected PDFs outright rather
 * than silently ignoring encryption.
 */
export async function stampApprovalOnPdf(input: StampApprovalInput): Promise<Buffer> {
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
  cursorY -= 40;

  if (input.signature) {
    try {
      const isPng = input.signature.contentType === 'image/png';
      const image = isPng ? await pdfDoc.embedPng(input.signature.data) : await pdfDoc.embedJpg(input.signature.data);
      const maxWidth = 200;
      const scale = Math.min(1, maxWidth / image.width);
      const dims = { width: image.width * scale, height: image.height * scale };
      page.drawImage(image, { x: 50, y: cursorY - dims.height, width: dims.width, height: dims.height });
      cursorY -= dims.height + 20;
    } catch (error: any) {
      throw new PdfStampError(`Unable to embed the signature image: ${error?.message ?? error}`);
    }
  }

  const dateStr = input.approvalDate.toDateString();
  page.drawText(`Digitally approved by ${input.approverName} on ${dateStr}`, {
    x: 50, y: cursorY, size: 12, font, color: rgb(0, 0, 0), maxWidth: width - 100,
  });
  cursorY -= 20;

  if (input.notes?.trim()) {
    page.drawText(`Notes: ${input.notes.trim()}`, {
      x: 50, y: cursorY, size: 10, font, color: rgb(0.2, 0.2, 0.2), maxWidth: width - 100,
    });
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
