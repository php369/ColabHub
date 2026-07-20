import { SigningCertificate, ISigningCertificate } from '../models/SigningCertificate';
import { MOM_SIGNING_CERT_P12_BASE64, MOM_SIGNING_CERT_PASSPHRASE } from '../config/environment';

export class SigningCertificateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SigningCertificateError';
  }
}

/**
 * Resolves the certificate material needed to sign a MoM: the active SigningCertificate record
 * (metadata only, from Mongo) plus the actual .p12 private key material (from the env var — never
 * stored in Mongo, see D28/Phase 10). Fails closed with a clear error rather than throwing an
 * opaque crypto error if either half is missing, e.g. before the first cert has been generated.
 */
export async function getActiveSigningCertificate(): Promise<{
  record: ISigningCertificate;
  p12: Buffer;
  passphrase: string;
}> {
  const record = await SigningCertificate.findOne({ status: 'active' });
  if (!record) {
    throw new SigningCertificateError(
      'No active signing certificate found. Run scripts/rotateSigningCertificate.ts to generate one.'
    );
  }

  if (!MOM_SIGNING_CERT_P12_BASE64 || !MOM_SIGNING_CERT_PASSPHRASE) {
    throw new SigningCertificateError(
      'MOM_SIGNING_CERT_P12_BASE64 / MOM_SIGNING_CERT_PASSPHRASE are not configured on this environment.'
    );
  }

  return {
    record,
    p12: Buffer.from(MOM_SIGNING_CERT_P12_BASE64, 'base64'),
    passphrase: MOM_SIGNING_CERT_PASSPHRASE,
  };
}
