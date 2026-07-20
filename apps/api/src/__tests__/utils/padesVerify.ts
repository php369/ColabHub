import crypto from 'crypto';
import forge from 'node-forge';

/**
 * Minimal real PAdES/CMS verifier used only by tests (D28/Phase 10) — extracts the
 * /ByteRange + /Contents pair a PAdES signature writes into a PDF, parses the embedded PKCS#7
 * SignedData, and checks that the messageDigest signed attribute matches the actual ByteRange
 * content plus that the RSA signature over the signed attributes verifies against the given
 * certificate. This is what Acrobat/any PAdES verifier does internally — writing it out here
 * proves stampAndSignMom() produces a real, independently-verifiable signature rather than just
 * trusting @signpdf/signpdf's own output.
 */
export function extractByteRangeAndDigest(pdf: Buffer): { start1: number; len1: number; start2: number; len2: number; digest: Buffer } {
  const asciiText = pdf.toString('latin1');
  const byteRangeMatch = asciiText.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
  const contentsMatch = asciiText.match(/\/Contents\s*<([0-9a-fA-F]+)>/);
  if (!byteRangeMatch || !contentsMatch) {
    throw new Error('PDF does not contain a /ByteRange + /Contents signature dictionary');
  }
  const [start1, len1, start2, len2] = byteRangeMatch.slice(1).map(Number);
  const signedBytes = Buffer.concat([pdf.subarray(start1, start1 + len1), pdf.subarray(start2, start2 + len2)]);
  const digest = crypto.createHash('sha256').update(signedBytes).digest();
  return { start1, len1, start2, len2, digest };
}

export function verifyPadesSignature(
  pdf: Buffer,
  cert: forge.pki.Certificate
): { messageDigestMatches: boolean; rsaSignatureValid: boolean } {
  const asciiText = pdf.toString('latin1');
  const contentsMatch = asciiText.match(/\/Contents\s*<([0-9a-fA-F]+)>/);
  if (!contentsMatch) throw new Error('No /Contents found');

  const { digest } = extractByteRangeAndDigest(pdf);

  const derBuffer = Buffer.from(contentsMatch[1], 'hex');
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(derBuffer.toString('binary')), {
    parseAllBytes: false,
    strict: true,
    decodeBitStrings: true,
  });
  const p7 = forge.pkcs7.messageFromAsn1(asn1) as any;

  const authAttrs = p7.rawCapture.authenticatedAttributes; // array of Attribute SEQUENCE nodes
  let messageDigestHex: string | undefined;
  for (const attrSeq of authAttrs) {
    const oid = forge.asn1.derToOid(attrSeq.value[0].value);
    if (oid === forge.pki.oids.messageDigest) {
      const octetStringNode = attrSeq.value[1].value[0];
      messageDigestHex = Buffer.from(octetStringNode.value, 'binary').toString('hex');
    }
  }

  const setNode = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, authAttrs);
  const attrsDer = forge.asn1.toDer(setNode).getBytes();
  const attrsDigest = forge.md.sha256.create();
  attrsDigest.update(attrsDer);

  const rsaSignatureValid = cert.publicKey.verify(attrsDigest.digest().getBytes(), p7.rawCapture.signature);

  return {
    messageDigestMatches: messageDigestHex === digest.toString('hex'),
    rsaSignatureValid,
  };
}
