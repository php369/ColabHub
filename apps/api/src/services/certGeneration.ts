import crypto from 'crypto';
import forge from 'node-forge';

/**
 * Self-signed ColabHub X.509 certificate generation (D28/Phase 10). Shared by
 * scripts/rotateSigningCertificate.ts (real rotation) and the Phase 10 test suite (throwaway
 * test certs) — the crypto logic is non-trivial enough that it shouldn't be duplicated.
 */
export function generateSelfSignedColabHubCert(years: number): {
  cert: forge.pki.Certificate;
  privateKey: forge.pki.rsa.PrivateKey;
} {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();

  cert.publicKey = keys.publicKey;
  cert.serialNumber = crypto.randomBytes(16).toString('hex'); // must be unique per cert
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + years);

  const attrs = [
    { name: 'commonName', value: 'ColabHub' },
    { name: 'organizationName', value: 'ColabHub' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs); // self-signed: issuer === subject
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
    { name: 'extKeyUsage', emailProtection: true, codeSigning: false },
  ]);

  cert.sign(keys.privateKey, forge.md.sha256.create());

  return { cert, privateKey: keys.privateKey };
}

/** SHA-256 fingerprint of the DER-encoded cert, matching `openssl x509 -fingerprint -sha256`. */
export function certFingerprintSha256(cert: forge.pki.Certificate): string {
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  return crypto.createHash('sha256').update(Buffer.from(der, 'binary')).digest('hex');
}

/** PEM encoding of the public certificate — safe to store (never the private key). */
export function certToPem(cert: forge.pki.Certificate): string {
  return forge.pki.certificateToPem(cert);
}

/** Packages a keypair + cert into a base64-encoded PKCS#12 (.p12) buffer. */
export function toPkcs12Base64(
  privateKey: forge.pki.rsa.PrivateKey,
  cert: forge.pki.Certificate,
  passphrase: string
): string {
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(privateKey, [cert], passphrase, { algorithm: '3des' });
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(p12Der, 'binary').toString('base64');
}
