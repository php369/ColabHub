/**
 * One-off dev helper: creates (or resets) a test user with no `name` set, so
 * `needsOnboarding` (`!!user && !user.name` in AppLayout.tsx) is true and the
 * onboarding modal shows immediately after dev-login. Not part of the app —
 * local/dev database only, same MONGODB_URI as dev-login.ts.
 *
 * USAGE: pnpm --filter @srm-portal/api seed-onboarding-test-user [--role student|faculty]
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseArgs(): { role: string } {
  const args = process.argv.slice(2);
  const roleIdx = args.indexOf('--role');
  return { role: roleIdx !== -1 ? args[roleIdx + 1] : 'student' };
}

async function main() {
  const { role } = parseArgs();
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in apps/api/.env\n');
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);
  const { User } = await import('../models/User');

  const email = `dev-onboarding-test-${role}@srmap.edu.in`;
  let user = await User.findOne({ email });

  if (user) {
    // Reset so the onboarding modal reappears even if a prior run completed it.
    user.name = undefined;
    user.firstName = undefined;
    user.lastName = undefined;
    user.mobileNumber = undefined;
    user.gender = undefined;
    user.department = undefined;
    user.specialisation = undefined;
    user.studentId = undefined;
    user.initial = undefined;
    user.designation = undefined;
    user.facultyId = undefined;
    user.dateOfJoining = undefined;
    user.cabinLocation = undefined;
    await user.save();
    console.log(`\n♻️   Reset existing test user: ${email}\n`);
  } else {
    user = await User.create({
      googleId: `dev-onboarding-test-${role}-${Date.now()}`,
      email,
      role,
    });
    console.log(`\n✅  Created fresh test user: ${email}\n`);
  }

  console.log(`Next: pnpm --filter @srm-portal/api dev-login ${email}\n`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('\n❌  Script failed:', err.message ?? err);
  mongoose.disconnect();
  process.exit(1);
});
