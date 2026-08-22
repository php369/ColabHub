/**
 * Converts every Institute's legacy prefix+digitCount ID format to the new
 * mask-based IIdFormat shape (Institute.ts), and performs SRM-AP's one-time
 * real-data backfill for fields that predate the G2 enrollment form
 * (point of contact, website, expected counts, mobile country code) — same
 * "SRM predates this form" situation the deleted backfill-srm-id-formats.ts
 * handled for studentIdFormat alone; this script supersedes it.
 *
 * Idempotent (safe to re-run): only converts a format that has a legacy
 * `digitCount` but no `mask` yet, and only backfills an SRM-AP field that is
 * currently unset.
 *
 * SRM-AP facultyIdFormat is backfilled when unset — same mask as IIT Madras
 * (`#{6}` / six-digit employee number).
 *
 * Usage:  pnpm --filter @srm-portal/api migrate-id-format-to-mask          (dry run)
 *         pnpm --filter @srm-portal/api migrate-id-format-to-mask --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Institute, IIdFormat } from '../models/Institute';
import { buildIdFormatPattern } from '../services/instituteService';

const EXECUTE = process.argv.includes('--yes');

/**
 * IMPORTANT: reads use `.lean()` throughout, not hydrated Mongoose documents.
 * `IdFormatSchema` no longer declares `prefix`/`digitCount` as schema paths
 * (replaced by `mask`) — a hydrated document silently strips any raw DB
 * field that isn't in the current schema, so `institute.studentIdFormat
 * .digitCount` reads `undefined` even on a real legacy-shape document still
 * sitting in Mongo. `.lean()` returns the raw document instead, where the
 * legacy fields are still visible. Writes use `updateOne`/`$set` for the
 * same reason — a hydrated `.save()` would re-serialize through the current
 * schema and drop anything not on it.
 */

const SRM_POINT_OF_CONTACT = {
  name: 'Dr. Sambit Kumar Mishra',
  email: 'sambitkumar.m@srmap.edu.in',
  phone: '+91 98533 47376',
  phoneVerified: true,
};
const SRM_WEBSITE = 'https://srmap.edu.in';
const SRM_EXPECTED_STUDENTS = { min: 2500, max: 10000 };
const SRM_EXPECTED_FACULTY = { min: 200, max: 500 };
const SRM_MOBILE_COUNTRY_CODE = '+91';
const SRM_FACULTY_ID_MASK = '#{6}';
const SRM_FACULTY_ID_FORMAT = {
  mask: SRM_FACULTY_ID_MASK,
  pattern: buildIdFormatPattern(SRM_FACULTY_ID_MASK),
  example: '103691',
};

/** Legacy shape, read via a loose type since IIdFormat no longer declares these fields. */
function legacyFieldsOf(format: unknown): { prefix?: string; digitCount?: number } {
  return (format ?? {}) as { prefix?: string; digitCount?: number };
}

function convertLegacyFormat(format: IIdFormat | undefined): IIdFormat | undefined {
  if (!format) return format;
  if (format.mask) return format; // already migrated
  const { prefix, digitCount } = legacyFieldsOf(format);
  if (!digitCount) return format; // not the legacy shape either — leave alone
  const mask = `${prefix ?? ''}${'#'.repeat(digitCount)}`;
  return { mask, pattern: buildIdFormatPattern(mask), example: format.example };
}

interface RawInstitute {
  _id: mongoose.Types.ObjectId;
  name: string;
  emailDomains: string[];
  studentIdFormat?: IIdFormat;
  facultyIdFormat?: IIdFormat;
  pointOfContact?: { email?: string };
  website?: string;
  expectedStudentCount?: unknown;
  expectedFacultyCount?: unknown;
  mobileCountryCode?: string;
}

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to write)'}`);

  const institutes = await Institute.find({}).lean<RawInstitute[]>();
  console.log(`Found ${institutes.length} institute(s).`);

  let convertedCount = 0;
  for (const institute of institutes) {
    const newStudent = convertLegacyFormat(institute.studentIdFormat);
    const newFaculty = convertLegacyFormat(institute.facultyIdFormat);
    const studentChanged = newStudent !== institute.studentIdFormat;
    const facultyChanged = newFaculty !== institute.facultyIdFormat;

    if (studentChanged || facultyChanged) {
      convertedCount++;
      console.log(`\n${institute.name} (${institute._id}):`);
      if (studentChanged) console.log(`  studentIdFormat: ${JSON.stringify(institute.studentIdFormat)} -> ${JSON.stringify(newStudent)}`);
      if (facultyChanged) console.log(`  facultyIdFormat: ${JSON.stringify(institute.facultyIdFormat)} -> ${JSON.stringify(newFaculty)}`);
      if (EXECUTE) {
        const set: Record<string, unknown> = {};
        if (studentChanged) set.studentIdFormat = newStudent;
        if (facultyChanged) set.facultyIdFormat = newFaculty;
        await Institute.updateOne({ _id: institute._id }, { $set: set });
      }
    }
  }
  console.log(`\n${convertedCount} institute(s) had a legacy-shape format converted.`);

  const srm = institutes.find((i) => i.emailDomains.includes('srmap.edu.in'));
  if (!srm) {
    console.log('\nNo institute with domain srmap.edu.in found — skipping SRM-AP real-data backfill.');
  } else {
    console.log(`\nSRM-AP institute: ${srm._id}`);
    const patch: Record<string, unknown> = {};
    if (!srm.pointOfContact?.email) patch.pointOfContact = SRM_POINT_OF_CONTACT;
    if (!srm.website) patch.website = SRM_WEBSITE;
    if (!srm.expectedStudentCount) patch.expectedStudentCount = SRM_EXPECTED_STUDENTS;
    if (!srm.expectedFacultyCount) patch.expectedFacultyCount = SRM_EXPECTED_FACULTY;
    if (!srm.mobileCountryCode) patch.mobileCountryCode = SRM_MOBILE_COUNTRY_CODE;
    if (!srm.facultyIdFormat) patch.facultyIdFormat = SRM_FACULTY_ID_FORMAT;

    if (Object.keys(patch).length === 0) {
      console.log('All SRM-AP backfill fields are already set — nothing to do.');
    } else {
      console.log(`Will set: ${JSON.stringify(patch, null, 2)}`);
      if (EXECUTE) {
        await Institute.updateOne({ _id: srm._id }, { $set: patch });
        console.log('SRM-AP backfilled.');
      }
    }
  }

  if (!EXECUTE) {
    console.log('\nDry run — pass --yes to write the changes above.');
  }
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Migration crashed:', error);
  process.exit(1);
});
