/**
 * Seed script v1 (Phase 0, D2)
 * ─────────────────────────────────────────────────────────────────────────────
 * WIPES THE ENTIRE DATABASE, then seeds:
 *   - SystemConfig singleton (SRM University-AP, srmap.edu.in domain,
 *     patelpoojan308@gmail.com on the sign-in allowlist)
 *   - Admin users: krish_nariya@srmap.edu.in and patelpoojan308@gmail.com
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

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const SEED_CONFIG = {
  instituteName: 'SRM University-AP',
  instituteShortName: 'SRM-AP',
  allowedEmailDomains: ['srmap.edu.in'],
  allowlistEmails: ['patelpoojan308@gmail.com'],
  projectIdPatternDefault: '{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}',
};

const SEED_ADMINS = [
  { name: 'Krish Nariya', email: 'krish_nariya@srmap.edu.in', department: 'Computer Science' },
  { name: 'Poojan Patel', email: 'patelpoojan308@gmail.com', department: 'Administration' },
];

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
  const { SystemConfig, User } = await import('../models');
  const { audit } = await import('../services/auditService');

  console.log('🧹  Dropping database (D2: wipe test data, no migration)...');
  await mongoose.connection.dropDatabase();
  console.log('✅  Database wiped.');

  console.log('⚙️   Creating SystemConfig...');
  const systemConfig = await SystemConfig.create(SEED_CONFIG);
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

  await audit({
    actor: null, // system action
    action: 'seed.run',
    entity: 'Database',
    after: {
      database: dbName,
      systemConfigId: systemConfig._id.toString(),
      admins: admins.map(a => ({ id: a._id.toString(), email: a.email })),
      seedVersion: 'v1 (P0)',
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
  console.log('\n  ℹ️  Admin googleIds are "pending" until first Google sign-in.\n');

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('\n❌  Seed failed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
