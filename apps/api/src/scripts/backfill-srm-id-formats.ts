/**
 * G3: SRM-AP's Institute row (created by G1's migrate-institute-model.ts) has
 * no studentIdFormat/facultyIdFormat set — G0/G1 only carried over
 * SystemConfig.allowedEmailDomains, never the "AP" + 11-digit registration
 * number format the client hardcoded. Without this backfill, G3's format
 * validators fall back to "no constraint", silently dropping the only
 * student-ID validation that existed pre-generalization.
 *
 * facultyIdFormat is deliberately left unset — there was never a validated
 * faculty-ID format to preserve (the client only checked non-empty), and
 * that non-empty check is what "unset" continues to mean.
 *
 * Usage:  pnpm --filter @srm-portal/api backfill-srm-id-formats          (dry run)
 *         pnpm --filter @srm-portal/api backfill-srm-id-formats --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Institute } from '../models/Institute';
import { buildIdFormatPattern } from '../services/instituteService';

const EXECUTE = process.argv.includes('--yes');

const STUDENT_ID_FORMAT = {
  prefix: 'AP',
  digitCount: 11,
  pattern: buildIdFormatPattern('AP', 11),
  example: 'AP12345678901',
};

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to write)'}`);

  const institutes = await Institute.find({ 'emailDomains.0': { $exists: true } });
  console.log(`Found ${institutes.length} institute(s) with at least one email domain.`);

  const srm = institutes.find(i => i.emailDomains.includes('srmap.edu.in'));
  if (!srm) {
    console.log('No institute with domain srmap.edu.in found — nothing to backfill.');
    await mongoose.disconnect();
    return;
  }

  console.log(`SRM-AP institute: ${srm._id} name="${srm.name}"`);
  console.log(`Current studentIdFormat: ${JSON.stringify(srm.studentIdFormat)}`);
  console.log(`Will set studentIdFormat to: ${JSON.stringify(STUDENT_ID_FORMAT)}`);

  if (!EXECUTE) {
    console.log('\nDry run — pass --yes to write the format above.');
    await mongoose.disconnect();
    return;
  }

  srm.studentIdFormat = STUDENT_ID_FORMAT;
  await srm.save();
  console.log('\nBackfilled studentIdFormat on the SRM-AP institute.');
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Backfill crashed:', error);
  process.exit(1);
});
