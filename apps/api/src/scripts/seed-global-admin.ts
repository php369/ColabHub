/**
 * Seed / repair the global (cross-institute) admin User doc.
 * ─────────────────────────────────────────────────────────────────────────────
 * The global admin (config.ADMIN_EMAIL) is authorized by checkUserAuthorization
 * before any Institute is resolved (GD8) and needs no roster row to sign in. But
 * the frontend still shows the student/faculty onboarding funnel to any user
 * whose `name` is unset (AppLayout: `needsOnboarding`), and the /auth/google
 * create path historically didn't persist the Google display name. This script
 * sets `name` (+ firstName/lastName) on that one doc so the dashboard chrome
 * renders and the funnel is skipped.
 *
 * Idempotent: creates the doc if missing (role 'admin', no instituteId), else
 * just fills the name. Never touches any other user.
 *
 * USAGE:
 *   pnpm --filter @srm-portal/api tsx src/scripts/seed-global-admin.ts --name "Poojan Patel"
 *   # optional: --email overrides config.ADMIN_EMAIL, --force overwrites an existing name
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseArgs() {
  const args = process.argv.slice(2);
  const get = (flag: string) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
  };
  return {
    name: get('--name')?.trim(),
    emailOverride: get('--email')?.trim().toLowerCase(),
    force: args.includes('--force'),
  };
}

function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] ?? full, lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

async function main() {
  const { name, emailOverride, force } = parseArgs();

  if (!name) {
    console.error('\n❌  --name "Full Name" is required.\n');
    process.exit(1);
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in your .env file.\n');
    process.exit(1);
  }

  const { config } = await import('../config/environment');
  const email = emailOverride || config.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.error('\n❌  No admin email: set ADMIN_EMAIL in .env or pass --email.\n');
    process.exit(1);
  }

  console.log('\n🔌  Connecting to MongoDB...');
  await mongoose.connect(MONGODB_URI);
  console.log(`✅  Connected to "${mongoose.connection.db?.databaseName}".`);

  const { User } = await import('../models/User');
  const { firstName, lastName } = splitName(name);

  let user = await User.findOne({ email });

  if (!user) {
    user = new User({ googleId: `pending-${email}`, email, role: 'admin', name, firstName, lastName, lastSeen: new Date() });
    await user.save();
    console.log(`\n✅  Created global admin: ${email}  (name: "${name}", role: admin, no instituteId)`);
  } else {
    if (user.role !== 'admin') {
      console.error(`\n❌  ${email} exists with role "${user.role}", not "admin". Refusing to change roles here — use create-admin.ts --force.\n`);
      await mongoose.disconnect();
      process.exit(1);
    }
    if (user.name && !force) {
      console.log(`\nℹ️   ${email} already has name "${user.name}". Pass --force to overwrite. Nothing changed.`);
      await mongoose.disconnect();
      return;
    }
    const before = user.name ?? '(unset)';
    user.name = name;
    user.firstName = firstName;
    user.lastName = lastName;
    await user.save();
    console.log(`\n✅  Updated global admin name: "${before}" → "${name}"  (${email})`);
  }

  console.log('  ℹ️  Onboarding funnel is now skipped for this account.\n');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('\n❌  seed-global-admin failed:', err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
