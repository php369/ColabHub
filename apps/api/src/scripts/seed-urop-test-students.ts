/**
 * Dev helper: seed N fully-onboarded student test users, each actively enrolled
 * in the active term's UROP track, sitting exactly at the start of the
 * application phase (no solo/group path chosen yet).
 *
 * Not part of the app — local/dev database only, same MONGODB_URI as
 * dev-login.ts. Idempotent: re-running resets each user's profile + re-asserts
 * the enrollment rather than duplicating anything.
 *
 * USAGE:
 *   pnpm --filter @srm-portal/api seed-urop-test-students
 *   pnpm --filter @srm-portal/api seed-urop-test-students --count 5
 *
 * After it runs, mint a session per user with dev-login.ts — the exact commands
 * are printed at the end.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const PROJECT_TYPE_CODE = 'UROP';

function parseArgs(): { count: number } {
  const args = process.argv.slice(2);
  const countIdx = args.indexOf('--count');
  const count = countIdx !== -1 ? parseInt(args[countIdx + 1], 10) : 5;
  if (!Number.isInteger(count) || count < 1 || count > 50) {
    console.error('\n❌  --count must be an integer between 1 and 50\n');
    process.exit(1);
  }
  return { count };
}

/** Build a studentId that satisfies the institute's configured mask, if any. */
function makeStudentId(mask: string | undefined, seq: number): string {
  const serial = String(seq).padStart(4, '0'); // 0001, 0002, ...
  if (!mask) return `TESTUROP${serial}`;
  let digits = `2026100${serial}`; // fodder for '#' slots
  let letters = 'APTESTURPXYZ';    // fodder for '@' slots
  let out = '';
  for (const ch of mask) {
    if (ch === '#') { out += digits[0] ?? '0'; digits = digits.slice(1); }
    else if (ch === '@') { out += letters[0] ?? 'X'; letters = letters.slice(1); }
    else if (ch === '*') { out += digits[0] ?? '0'; digits = digits.slice(1); }
    else out += ch; // literal (e.g. the "AP" prefix, separators)
  }
  return out;
}

async function main() {
  const { count } = parseArgs();

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    console.error('\n❌  MONGODB_URI is not set in apps/api/.env\n');
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);
  const { User, ProjectType, Term, TermTrack, Window } = await import('../models');
  const { getSoleInstitute } = await import('../services/instituteService');
  const { ensureEnrollment } = await import('../services/enrollmentService');
  const { classifyWindow } = await import('../utils/windowState');
  const { audit } = await import('../services/auditService');

  // ── Resolve the target track ────────────────────────────────────────────────
  let institute = await getSoleInstitute();
  if (!institute) {
    // More than one institute (e.g. a multi-tenant dev DB) — prefer the one that
    // actually owns a UROP project type.
    const anyUrop = await ProjectType.findOne({ code: PROJECT_TYPE_CODE });
    institute = anyUrop
      ? await (await import('../models')).Institute.findById(anyUrop.instituteId)
      : null;
  }
  if (!institute) {
    console.error('\n❌  Could not resolve an institute. Seed the base data first (pnpm seed).\n');
    await mongoose.disconnect();
    process.exit(1);
  }

  const projectType = await ProjectType.findOne({ instituteId: institute._id, code: PROJECT_TYPE_CODE });
  if (!projectType) {
    console.error(`\n❌  No "${PROJECT_TYPE_CODE}" project type for ${institute.name}.\n`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const term = await Term.findOne({ instituteId: institute._id, status: 'active' });
  if (!term) {
    console.error(`\n❌  No active term for ${institute.name}.\n`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const track = await TermTrack.findOne({ termId: term._id, projectTypeId: projectType._id });
  if (!track) {
    console.error(`\n❌  No ${PROJECT_TYPE_CODE} track on ${term.academicYear} ${term.name}.\n`);
    await mongoose.disconnect();
    process.exit(1);
  }
  if (track.status === 'archived') {
    console.error(`\n❌  The ${PROJECT_TYPE_CODE} track is archived.\n`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const mask = institute.studentIdFormat?.mask;
  console.log(`\n🏛️   Institute : ${institute.name}`);
  console.log(`🏷️   Track     : ${PROJECT_TYPE_CODE} — ${term.academicYear} ${term.name} (${track.status})`);
  console.log(`🆔  ID mask   : ${mask ?? '(none configured)'}\n`);

  // ── Seed users + enrollments ───────────────────────────────────────────────
  const seeded: { email: string; name: string; studentId: string; created: boolean; enrolledNew: boolean }[] = [];

  for (let i = 1; i <= count; i++) {
    const email = `student${i}.test@srmap.edu.in`;
    const name = `Student ${i}`;
    const studentId = makeStudentId(mask, i);
    const mobileNumber = String(9800000000 + i); // 10 digits, unique per user

    let user = await User.findOne({ email });
    let created = false;

    const profile = {
      name,
      firstName: 'Student',
      lastName: String(i),
      gender: (i % 2 === 0 ? 'Female' : 'Male') as 'Male' | 'Female',
      department: 'Computer Science and Engineering',
      specialisation: 'Artificial Intelligence and Machine Learning',
      studentId,
      mobileNumber,
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      cgpa: 8 + (i % 3) * 0.5, // 8.0, 8.5, 9.0, 8.0, 8.5
    };

    if (user) {
      Object.assign(user, profile);
      await user.save();
    } else {
      user = await User.create({
        googleId: `pending-${email}`, // replaced on first real Google login
        email,
        role: 'student',
        instituteId: institute._id,
        lastSeen: new Date(),
        ...profile,
      });
      created = true;
    }

    const { created: enrolledNew } = await ensureEnrollment(user._id, term._id, track._id);
    seeded.push({ email, name, studentId, created, enrolledNew });
    console.log(
      `  ${created ? '✅ created' : '♻️  reset  '}  ${name.padEnd(10)}  ${email.padEnd(32)}  ${studentId.padEnd(15)}  ${enrolledNew ? 'enrolled' : 'enrollment kept'}`,
    );
  }

  await audit({
    actor: null,
    action: 'seed.urop-test-students',
    entity: 'User',
    termId: term._id,
    after: {
      institute: institute.name,
      track: `${PROJECT_TYPE_CODE} / ${term.academicYear} ${term.name}`,
      users: seeded.map(s => s.email),
    },
  });

  // ── Application-phase readiness note ───────────────────────────────────────
  const appWindow = await Window.findOne({ trackId: track._id, windowType: 'application' }).sort({ startDate: -1 });
  console.log('\n📋  Application phase:');
  if (!appWindow) {
    console.log('   ⚠️  No application window exists for this track yet — a coordinator must create one');
    console.log('      before these students can open the application phase.');
  } else {
    const state = classifyWindow(new Date(), appWindow.startDate, appWindow.endDate);
    console.log(`   Window ${appWindow._id} is "${state}" (${appWindow.startDate.toISOString()} → ${appWindow.endDate.toISOString()}).`);
    if (state !== 'open') {
      console.log('   ⚠️  Not open right now — reopen/extend it from the coordinator UI to let these students apply.');
    }
  }

  // ── dev-login commands ────────────────────────────────────────────────────
  console.log('\n🔑  Mint a browser session per user — run from apps/api, then paste the printed');
  console.log('    localStorage.setItem(...) line into the console on http://localhost:5173 :\n');
  for (const s of seeded) {
    console.log(`   pnpm --filter @srm-portal/api dev-login ${s.email}`);
  }
  console.log('');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('\n❌  Script failed:', err instanceof Error ? err.message : err);
  mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
