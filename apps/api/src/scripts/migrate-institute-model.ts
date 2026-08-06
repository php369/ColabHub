/**
 * G0/G1 (docs/plan/GENERALIZATION_PLAN.md): introduces the Institute model
 * and migrates the existing single-tenant SRM-AP deployment onto it.
 *
 * Ordered, idempotent steps (safe to re-run — every step is a no-op once done):
 *   1. Create (or find) the SRM-AP Institute row, seeded from the existing
 *      SystemConfig.allowedEmailDomains.
 *   2. Re-point the existing SystemConfig doc from the old `key:'system'`
 *      singleton field onto `instituteId`.
 *   3. Backfill instituteId on Term (every existing term belongs to SRM-AP —
 *      this was a single-tenant deployment before this migration).
 *   4. Backfill instituteId on non-admin Users.
 *   5. Backfill instituteId on Project/Application/Group/MeetingLog (same
 *      reasoning as step 3 — no per-doc Term lookup needed while there is
 *      only ever one institute at migration time).
 *   6. Best-effort backfill instituteId on AuditLog rows that have a termId;
 *      rows without one are left unset (a filter enhancement gap, not a
 *      correctness issue — see GENERALIZATION_PLAN.md G1).
 *   7. Drop the old single-tenant unique indexes (Mongoose's schema-level
 *      index *declarations* changed, but it never drops indexes that no
 *      longer match the schema — these must be dropped explicitly or the
 *      old constraints keep enforcing global uniqueness).
 *   8. Explicitly create the new compound indexes (redundant with autoIndex,
 *      which this app leaves on everywhere, but guarantees correctness
 *      immediately rather than waiting on it).
 *
 * Usage:  pnpm --filter @srm-portal/api migrate-institute-model          (dry run)
 *         pnpm --filter @srm-portal/api migrate-institute-model --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Institute } from '../models/Institute';
import { SystemConfig } from '../models/SystemConfig';
import { Term } from '../models/Term';
import { User } from '../models/User';
import { Project } from '../models/Project';
import { Application } from '../models/Application';
import { Group } from '../models/Group';
import { MeetingLog } from '../models/MeetingLog';
import { AuditLog } from '../models/AuditLog';

const EXECUTE = process.argv.includes('--yes');

const BOOTSTRAP = {
  name: 'SRM University-AP',
  shortName: 'SRM-AP',
  emailDomains: ['srmap.edu.in'],
  timezone: 'Asia/Kolkata',
};

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to apply)'}`);

  // ---- Step 1: Institute row -------------------------------------------------
  // Seed emailDomains from the legacy SystemConfig doc if one exists, else the bootstrap default.
  const legacyConfigRaw = await mongoose.connection.collection('systemconfigs').findOne({ key: 'system' });
  const seedDomains: string[] = legacyConfigRaw?.allowedEmailDomains?.length
    ? legacyConfigRaw.allowedEmailDomains
    : BOOTSTRAP.emailDomains;

  let institute = await Institute.findOne({ emailDomains: { $in: seedDomains } });
  if (institute) {
    console.log(`Institute already exists: ${institute.name} (${institute._id}), domains=${institute.emailDomains.join(',')}`);
  } else {
    console.log(`Will create Institute "${legacyConfigRaw?.instituteName ?? BOOTSTRAP.name}" with domains=${seedDomains.join(',')}`);
    if (EXECUTE) {
      institute = await Institute.create({
        name: legacyConfigRaw?.instituteName ?? BOOTSTRAP.name,
        shortName: legacyConfigRaw?.instituteShortName ?? BOOTSTRAP.shortName,
        status: 'active',
        emailDomains: seedDomains,
        timezone: legacyConfigRaw?.timezone ?? BOOTSTRAP.timezone,
        approvedAt: new Date(),
      });
      console.log(`Created Institute ${institute._id}`);
    }
  }

  if (!EXECUTE) {
    console.log('\nDry run stops here for step 1 (no institute id to backfill with yet).');
    console.log('Re-run remaining steps by re-running this script after --yes on step 1, or just pass --yes directly.');
    await mongoose.disconnect();
    return;
  }

  const instituteId = institute!._id;

  // ---- Step 2: SystemConfig -> instituteId -----------------------------------
  const existingScopedConfig = await SystemConfig.findOne({ instituteId });
  if (existingScopedConfig) {
    console.log('SystemConfig already scoped to institute — skipping.');
  } else if (legacyConfigRaw) {
    await mongoose.connection.collection('systemconfigs').updateOne(
      { _id: legacyConfigRaw._id },
      { $set: { instituteId }, $unset: { key: '' } }
    );
    console.log(`Re-pointed legacy SystemConfig ${legacyConfigRaw._id} onto instituteId=${instituteId}`);
  } else {
    console.log('No legacy SystemConfig doc found — none to migrate (a fresh seed will create one scoped from the start).');
  }

  // ---- Step 3: Term.instituteId ----------------------------------------------
  const termResult = await Term.updateMany(
    { instituteId: { $exists: false } },
    { $set: { instituteId } }
  );
  console.log(`Term: backfilled ${termResult.modifiedCount} document(s).`);

  // ---- Step 4: User.instituteId (non-admin only — admin is cross-institute) --
  const userResult = await User.updateMany(
    { instituteId: { $exists: false }, role: { $ne: 'admin' } },
    { $set: { instituteId } }
  );
  console.log(`User: backfilled ${userResult.modifiedCount} non-admin document(s).`);

  // ---- Step 5: denormalized instituteId on Project/Application/Group/MeetingLog
  for (const [name, Model] of [
    ['Project', Project],
    ['Application', Application],
    ['Group', Group],
    ['MeetingLog', MeetingLog],
  ] as const) {
    const result = await Model.updateMany(
      { instituteId: { $exists: false } },
      { $set: { instituteId } }
    );
    console.log(`${name}: backfilled ${result.modifiedCount} document(s).`);
  }

  // ---- Step 6: AuditLog (best-effort, only rows carrying a termId) -----------
  const auditResult = await AuditLog.updateMany(
    { instituteId: { $exists: false }, termId: { $exists: true } },
    { $set: { instituteId } }
  );
  const auditRemaining = await AuditLog.countDocuments({ instituteId: { $exists: false } });
  console.log(`AuditLog: backfilled ${auditResult.modifiedCount} document(s) with a termId; ${auditRemaining} row(s) left unscoped (no termId to infer from — expected for pre-G1 system actions).`);

  // ---- Step 7: drop old single-tenant indexes --------------------------------
  const dropIndexSafely = async (collectionName: string, indexName: string) => {
    try {
      await mongoose.connection.collection(collectionName).dropIndex(indexName);
      console.log(`Dropped index ${collectionName}.${indexName}`);
    } catch (error: any) {
      if (error?.codeName === 'IndexNotFound' || error?.code === 27) {
        console.log(`Index ${collectionName}.${indexName} already absent — skipping.`);
      } else {
        throw error;
      }
    }
  };

  await dropIndexSafely('systemconfigs', 'key_1');
  await dropIndexSafely('terms', 'academicYear_1_name_1');
  await dropIndexSafely('users', 'studentId_1');
  await dropIndexSafely('users', 'facultyId_1');

  // ---- Step 8: create new compound indexes explicitly ------------------------
  await SystemConfig.collection.createIndex({ instituteId: 1 }, { unique: true });
  await Term.collection.createIndex({ instituteId: 1, academicYear: 1, name: 1 }, { unique: true });
  await User.collection.createIndex(
    { instituteId: 1, studentId: 1 },
    { unique: true, partialFilterExpression: { studentId: { $exists: true } } }
  );
  await User.collection.createIndex(
    { instituteId: 1, facultyId: 1 },
    { unique: true, partialFilterExpression: { facultyId: { $exists: true } } }
  );
  console.log('Created new compound indexes.');

  console.log('\nMigration complete.');
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Migration crashed:', error);
  process.exit(1);
});
