/**
 * Seed script v2 (Phase 1, D2/D3)
 * ─────────────────────────────────────────────────────────────────────────────
 * WIPES THE ENTIRE DATABASE, then seeds:
 *   - SystemConfig singleton (SRM University-AP, srmap.edu.in domain,
 *     patelpoojan308@gmail.com on the sign-in allowlist)
 *   - Admin users: krish_nariya@srmap.edu.in and patelpoojan308@gmail.com
 *   - ProjectType rows: IDP / UROP / CAPSTONE (data, not enums)
 *   - A sample active Term (2026-27 Odd Semester) with three finalized tracks
 *     carrying SRM's classic DOM — CLA-1 (20→10), CLA-2 (30→15), CLA-3 (50→25),
 *     External (100→50) — proving the old hardcoded world is pure config now.
 *   - An AuditLog entry documenting the seed run
 *
 * USAGE:
 *   pnpm --filter @srm-portal/api seed          (asks for --yes)
 *   pnpm --filter @srm-portal/api seed --yes
 *
 * Refuses to run when NODE_ENV=production unless SEED_ALLOW_PROD=true is set,
 * since it destroys all data.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { DEFAULT_RESEARCH_AREAS } from '../services/systemConfigService';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const SEED_CONFIG = {
  instituteName: 'SRM University-AP',
  instituteShortName: 'SRM-AP',
  allowedEmailDomains: ['srmap.edu.in'],
  allowlistEmails: ['patelpoojan308@gmail.com'],
  projectIdPatternDefault: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
  researchAreas: DEFAULT_RESEARCH_AREAS,
};

const SEED_ADMINS = [
  { name: 'Krish Nariya', email: 'krish_nariya@srmap.edu.in', department: 'Computer Science' },
  { name: 'Poojan Patel', email: 'patelpoojan308@gmail.com', department: 'Administration' },
];

// order = succession rank for carry-forward (P7, D6/D7): IDP → UROP → Capstone.
const SEED_PROJECT_TYPES = [
  { code: 'IDP', label: 'Interdisciplinary Design Project', order: 1 },
  { code: 'UROP', label: 'Undergraduate Research Opportunities Programme', order: 2 },
  { code: 'CAPSTONE', label: 'Capstone Project', order: 3 },
];

const SEED_TERM = {
  academicYear: '2026-27',
  name: 'Odd Semester',
  sequence: 1,
  startDate: new Date('2026-07-01'),
  endDate: new Date('2026-12-15'),
  status: 'active' as const,
};

/** SRM's classic DOM, expressed as track config data (D5). */
const CLASSIC_DOM = {
  components: [
    { key: 'cla-1', name: 'CLA-1', kind: 'internal', conductedMarks: 20, convertedWeight: 10, order: 1 },
    { key: 'cla-2', name: 'CLA-2', kind: 'internal', conductedMarks: 30, convertedWeight: 15, order: 2 },
    { key: 'cla-3', name: 'CLA-3', kind: 'internal', conductedMarks: 50, convertedWeight: 25, order: 3 },
    { key: 'external', name: 'External', kind: 'external', conductedMarks: 100, convertedWeight: 50, order: 4 },
  ],
  gradingMode: 'internal-external',
  internalSplit: 50,
  externalSplit: 50,
};

const CLASSIC_GROUP_RULES = {
  allowSolo: true,
  minSize: 1,
  maxSize: 3,
  maxGroupsPerFaculty: 10,
  maxApplicationsPerStudent: 3,
};

async function main() {
  const args = process.argv.slice(2);

  if (!args.includes('--yes')) {
    console.error('\n⚠️   This script WIPES the entire database before seeding.');
    console.error('    Re-run with --yes to confirm:  pnpm seed --yes\n');
    process.exit(1);
  }

  if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PROD !== 'true') {
    console.error('\n❌  Refusing to wipe a production database.');
    console.error('    Set SEED_ALLOW_PROD=true if you really mean it.\n');
    process.exit(1);
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in your .env file.\n');
    process.exit(1);
  }

  console.log('\n🔌  Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  const dbName = mongoose.connection.db?.databaseName;
  console.log(`✅  Connected to database "${dbName}".`);

  // Import models after connection (registers all schemas).
  // Everything is pulled from the index module — importing a model file both
  // via the index and directly makes tsx double-register the schema.
  const { SystemConfig, User, ProjectType, Term, TermTrack, Institute } = await import('../models');
  const { audit } = await import('../services/auditService');

  console.log('🧹  Dropping database (D2: wipe test data, no migration)...');
  await mongoose.connection.dropDatabase();
  console.log('✅  Database wiped.');

  // G1/GD7: every tenant-scoped row (SystemConfig, ProjectType, Term, …) hangs
  // off an Institute now — create the one this seed represents first.
  console.log('🏛️   Creating institute...');
  const institute = await Institute.create({
    name: SEED_CONFIG.instituteName,
    shortName: SEED_CONFIG.instituteShortName,
    status: 'active',
    emailDomains: SEED_CONFIG.allowedEmailDomains,
    timezone: 'Asia/Kolkata',
    approvedAt: new Date(),
  });
  const instituteId = institute._id;
  console.log(`✅  Institute created: ${institute.name} (${instituteId}).`);

  console.log('⚙️   Creating SystemConfig...');
  const systemConfig = await SystemConfig.create({ ...SEED_CONFIG, instituteId });
  console.log(`✅  SystemConfig created (${systemConfig._id}).`);

  console.log('👤  Creating admin users...');
  const admins = [];
  for (const adminSpec of SEED_ADMINS) {
    const admin = await User.create({
      googleId: `pending-${adminSpec.email}`, // replaced on first Google login
      name: adminSpec.name,
      email: adminSpec.email,
      role: 'admin',
      department: adminSpec.department,
      lastSeen: new Date(),
    });
    admins.push(admin);
    console.log(`✅  Admin created: ${admin.email} (${admin._id})`);
  }

  console.log('🏷️   Creating project types (rows, not enums)...');
  const projectTypes = [];
  for (const spec of SEED_PROJECT_TYPES) {
    const projectType = await ProjectType.create({ ...spec, instituteId, active: true });
    projectTypes.push(projectType);
    console.log(`✅  ProjectType created: ${projectType.code}`);
  }

  console.log('📅  Creating sample term...');
  const term = await Term.create({ ...SEED_TERM, instituteId });
  console.log(`✅  Term created: ${term.academicYear} ${term.name} (${term.status}).`);

  console.log('🛤️   Creating tracks with the classic SRM DOM (as config data)...');
  const tracks = [];
  for (const projectType of projectTypes) {
    const track = await TermTrack.create({
      termId: term._id,
      projectTypeId: projectType._id,
      validityFrom: term.startDate,
      validityTo: term.endDate,
      dom: CLASSIC_DOM,
      groupRules: CLASSIC_GROUP_RULES,
      visibility: { internalMarksVisibleToStudents: true },
      fieldLimits: [
        { field: 'proposal.description', minChars: 100, maxChars: 2000 },
        { field: 'mom.notes', minChars: 50, maxChars: 5000 },
      ],
      panelConfig: { mode: 'same-as-project', eligibleDepartments: [] },
      projectIdPattern: SEED_CONFIG.projectIdPatternDefault,
      domLocked: false,
      status: 'draft',
    });

    // Finalize: locks the DOM forever (D4)
    track.domLocked = true;
    track.status = 'finalized';
    await track.save();

    tracks.push(track);
    console.log(`✅  Track created + finalized: ${projectType.code} (DOM locked).`);
  }

  await audit({
    actor: null, // system action
    action: 'seed.run',
    entity: 'Database',
    termId: term._id,
    after: {
      database: dbName,
      systemConfigId: systemConfig._id.toString(),
      admins: admins.map(a => ({ id: a._id.toString(), email: a.email })),
      projectTypes: projectTypes.map(p => p.code),
      termId: term._id.toString(),
      trackIds: tracks.map(t => t._id.toString()),
      seedVersion: 'v2 (P1)',
    },
  });
  console.log('📝  Audit entry written for the seed run.');

  console.log('\n🎉  Seed complete. Summary:');
  console.log(`    Institute        : ${SEED_CONFIG.instituteName}`);
  console.log(`    Allowed domains  : ${SEED_CONFIG.allowedEmailDomains.join(', ')}`);
  console.log(`    Allowlist emails : ${SEED_CONFIG.allowlistEmails.join(', ')}`);
  for (const admin of admins) {
    console.log(`    Admin            : ${admin.email}`);
  }
  console.log(`    Term             : ${term.academicYear} ${term.name} (${term.status})`);
  console.log(`    Tracks           : ${projectTypes.map(p => p.code).join(', ')} — classic DOM, finalized`);
  console.log('\n  ℹ️  Admin googleIds are "pending" until first Google sign-in.');
  console.log('  ℹ️  Students/faculty are provisioned via the eligibility upload (P1).\n');

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('\n❌  Seed failed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
