/**
 * Phase 10 verification (D28): cryptographic MoM signing replaces the D20/Phase 5R pdf-lib
 * visual-stamp approach. Nothing here is mocked — a real self-signed test certificate signs a
 * real PDF via the real @signpdf/signpdf + P12Signer pipeline, and the resulting signature is
 * independently re-verified with node-forge (not just trusted because the library produced
 * output), matching the "don't mock the crypto" precedent set by P4's pdf-lib tests.
 */
import { PDFDocument } from 'pdf-lib';
import { generateSelfSignedColabHubCert, toPkcs12Base64 } from '../../services/certGeneration';
import { stampAndSignMom, PdfStampError } from '../../services/pdfStampService';
import { extractByteRangeAndDigest, verifyPadesSignature } from '../utils/padesVerify';

async function makeTestPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage();
  return Buffer.from(await doc.save());
}

describe('P10 pdfStampService — cryptographic MoM signing (D28)', () => {
  it('produces a structurally valid, independently-verifiable PAdES signature', async () => {
    const { cert, privateKey } = generateSelfSignedColabHubCert(1);
    const p12Base64 = toPkcs12Base64(privateKey, cert, 'test-pass');
    const p12 = Buffer.from(p12Base64, 'base64');

    const pdfBytes = await makeTestPdf();

    const result = await stampAndSignMom({
      pdf: pdfBytes,
      approverName: 'Prof Test',
      approverEmail: 'prof@test.edu',
      approvalDate: new Date('2026-07-20T00:00:00Z'),
      documentId: 'meeting123',
      notes: 'Discussed outcomes',
      verifyBaseUrl: 'https://colabhub.test/verify',
      certificate: { p12, passphrase: 'test-pass' },
    });

    expect(result.signedPdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(result.originalPdfSha256).toMatch(/^[0-9a-f]{64}$/);

    const { messageDigestMatches, rsaSignatureValid } = verifyPadesSignature(result.signedPdf, cert);
    expect(messageDigestMatches).toBe(true);
    expect(rsaSignatureValid).toBe(true);
  });

  it('detects tampering: mutating a byte after signing changes the content the signature covers', async () => {
    const { cert, privateKey } = generateSelfSignedColabHubCert(1);
    const p12Base64 = toPkcs12Base64(privateKey, cert, 'test-pass');
    const p12 = Buffer.from(p12Base64, 'base64');

    const pdfBytes = await makeTestPdf();
    const result = await stampAndSignMom({
      pdf: pdfBytes,
      approverName: 'Prof Test',
      approverEmail: 'prof@test.edu',
      approvalDate: new Date(),
      documentId: 'meeting456',
      verifyBaseUrl: 'https://colabhub.test/verify',
      certificate: { p12, passphrase: 'test-pass' },
    });

    const before = verifyPadesSignature(result.signedPdf, cert);
    expect(before.messageDigestMatches).toBe(true);

    const { start1, digest: originalDigest } = extractByteRangeAndDigest(result.signedPdf);
    const tampered = Buffer.from(result.signedPdf);
    const tamperOffset = start1 + 20; // inside the first ByteRange span, well before /Contents
    tampered[tamperOffset] = tampered[tamperOffset] ^ 0xff;

    const { digest: tamperedDigest } = extractByteRangeAndDigest(tampered);
    expect(tamperedDigest.equals(originalDigest)).toBe(false);

    // The messageDigest attribute embedded at signing time is now stale — a real verifier
    // (Acrobat, this same helper against the tampered bytes) would report an invalid signature.
    const after = verifyPadesSignature(tampered, cert);
    expect(after.messageDigestMatches).toBe(false);
  });

  it('rejects an encrypted/corrupted source PDF rather than silently ignoring it', async () => {
    const { cert, privateKey } = generateSelfSignedColabHubCert(1);
    const p12 = Buffer.from(toPkcs12Base64(privateKey, cert, 'test-pass'), 'base64');

    await expect(
      stampAndSignMom({
        pdf: Buffer.from('not a pdf at all'),
        approverName: 'Prof Test',
        approverEmail: 'prof@test.edu',
        approvalDate: new Date(),
        documentId: 'meeting789',
        verifyBaseUrl: 'https://colabhub.test/verify',
        certificate: { p12, passphrase: 'test-pass' },
      })
    ).rejects.toBeInstanceOf(PdfStampError);
  });
});
