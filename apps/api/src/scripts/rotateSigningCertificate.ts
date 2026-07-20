/**
 * MoM Signing Certificate Generator / Rotator (D28/Phase 10)
 * ─────────────────────────────────────────────────────────────────────────────
 * Generates a new self-signed ColabHub X.509 certificate + RSA keypair, packages
 * it as a PKCS#12 (.p12) keystore, records its metadata in the SigningCertificate
 * collection (never the private key — see docs/plan/MASTER_PLAN.md D28), and
 * prints the base64 value to paste into Render's MOM_SIGNING_CERT_P12_BASE64 env
 * var by hand. There is no Render API integration here on purpose: rotation
 * happens ~2x/year (once per academic Term), and wiring one up would trade a
 * rare manual step for a standing new secret (a Render API token) to manage.
 *
 * USAGE:
 *   pnpm --filter @srm-portal/api tsx src/scripts/rotateSigningCertificate.ts \
 *     [--term <TermId>] [--notes "reason for early rotation"] [--years 2]
 *
 * The .p12 is written to apps/api/.secrets/ (gitignored) purely so this script
 * itself can print you the base64 without you having to pipe/copy binary output;
 * delete that file once you've pasted the value into Render — it is not needed
 * on disk afterward and this script does not read it back on future runs.
 *
 * Requires MONGODB_URI in your .env file.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { generateSelfSignedColabHubCert, certFingerprintSha256, toPkcs12Base64, certToPem } from '../services/certGeneration';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseArgs(): { termId?: string; notes?: string; years: number } {
  const args = process.argv.slice(2);
  const get = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx !== -1 ? args[idx + 1] : undefined;
  };
  return {
    termId: get('--term'),
    notes: get('--notes'),
    years: get('--years') ? Number(get('--years')) : 2,
  };
}

async function main() {
  const { termId, notes, years } = parseArgs();

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in your .env file.\n');
    process.exit(1);
  }

  console.log('\n🔌  Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log('✅  Connected.\n');

  const { SigningCertificate } = await import('../models/SigningCertificate');
  const { audit } = await import('../services/auditService');

  console.log('🔑  Generating RSA keypair + self-signed ColabHub certificate...');
  const { cert, privateKey } = generateSelfSignedColabHubCert(years);
  const fingerprint = certFingerprintSha256(cert);
  const publicCertPem = certToPem(cert);

  const passphrase = crypto.randomBytes(24).toString('base64url');
  const p12Base64 = toPkcs12Base64(privateKey, cert, passphrase);
  const p12Buffer = Buffer.from(p12Base64, 'base64');

  const lastVersionDoc = await SigningCertificate.findOne().sort({ version: -1 }).lean();
  const nextVersion = (lastVersionDoc?.version ?? 0) + 1;

  // Insert-new-active-first, then retire the old one — a crash between these
  // two steps leaves the new cert active (safe) rather than zero certs active
  // (signing pipeline fails closed with no clear cause). The partial unique
  // index on { status: 'active' } is what makes the insert fail loudly if
  // this invariant is ever violated by a concurrent run.
  const newCert = await SigningCertificate.create({
    version: nextVersion,
    fingerprintSha256: fingerprint,
    publicCertPem,
    notBefore: cert.validity.notBefore,
    notAfter: cert.validity.notAfter,
    status: 'active',
    termId: termId || undefined,
    notes: notes || undefined,
  });

  const previousActive = await SigningCertificate.findOneAndUpdate(
    { _id: { $ne: newCert._id }, status: 'active' },
    { $set: { status: 'retired', rotatedOutAt: new Date() } },
    { new: true }
  );

  await audit({
    actor: null, // system actor — this is an offline operator script, not an authenticated request
    action: 'signing-certificate.rotate',
    entity: 'SigningCertificate',
    entityId: newCert._id,
    after: { version: newCert.version, fingerprintSha256: fingerprint, status: 'active' },
  });

  const secretsDir = path.resolve(__dirname, '../../.secrets');
  fs.mkdirSync(secretsDir, { recursive: true });
  const p12Path = path.join(secretsDir, `mom-signing-v${nextVersion}.p12`);
  fs.writeFileSync(p12Path, p12Buffer);

  console.log('\n🎉  New signing certificate generated and recorded:\n');
  console.log('  ┌─────────────────────────────────────────────────────────');
  console.log(`  │  Version         : ${nextVersion}`);
  console.log(`  │  Fingerprint SHA-256 : ${fingerprint}`);
  console.log(`  │  Valid            : ${cert.validity.notBefore.toISOString()} -> ${cert.validity.notAfter.toISOString()}`);
  console.log(`  │  Retired cert     : ${previousActive ? `v${previousActive.version}` : '(none — this is the first cert)'}`);
  console.log(`  │  .p12 written to  : ${p12Path}`);
  console.log('  └─────────────────────────────────────────────────────────\n');

  console.log('⚠️  MANUAL STEP REQUIRED — paste these into the Render dashboard');
  console.log('    (API service → Environment), then redeploy:\n');
  console.log(`  MOM_SIGNING_CERT_P12_BASE64=${p12Base64}\n`);
  console.log(`  MOM_SIGNING_CERT_PASSPHRASE=${passphrase}\n`);
  console.log('⚠️  This overwrites the previous values. Old signed MoM PDFs remain valid');
  console.log('    forever regardless — PAdES embeds the signing cert inside the PDF itself,');
  console.log('    validation never consults "the current key".');
  console.log(`⚠️  Delete ${p12Path} once you've pasted the value above — it is not read`);
  console.log('    back by this script on future runs and should not linger on disk.\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('\n❌  Script failed:', err.message ?? err);
  mongoose.disconnect();
  process.exit(1);
});
