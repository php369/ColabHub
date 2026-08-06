/**
 * G7: every Feedback document created before this phase has no instituteId —
 * GET /feedback now auto-scopes a coordinator to `{ instituteId: user.instituteId }`,
 * so without this backfill every coordinator sees zero pre-existing feedback
 * post-deploy (admin is unaffected — it stays unfiltered).
 *
 * Derives instituteId from the submitting User's own instituteId; falls back
 * to getSoleInstitute() for the rare row with no `user` (predates the
 * `authenticate`-required POST /feedback route) — same fallback idiom as
 * Term/User's self-healing pre-save hooks (G1).
 *
 * Usage:  pnpm --filter @srm-portal/api backfill-feedback-institute          (dry run)
 *         pnpm --filter @srm-portal/api backfill-feedback-institute --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Feedback } from '../models/Feedback';
import { User } from '../models/User';
import { getSoleInstitute } from '../services/instituteService';

const EXECUTE = process.argv.includes('--yes');

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to write)'}`);

  const unscoped = await Feedback.find({ instituteId: { $exists: false } }).select('_id user');
  console.log(`Found ${unscoped.length} feedback document(s) with no instituteId.`);

  if (unscoped.length === 0) {
    await mongoose.disconnect();
    return;
  }

  const userIds = [...new Set(unscoped.filter(f => f.user).map(f => f.user!.toString()))];
  const users = await User.find({ _id: { $in: userIds } }).select('instituteId');
  const userInstituteById = new Map(users.map(u => [u._id.toString(), u.instituteId?.toString()]));

  const sole = await getSoleInstitute();
  let resolvedFromUser = 0;
  let resolvedFromSole = 0;
  let unresolved = 0;

  for (const doc of unscoped) {
    const fromUser = doc.user ? userInstituteById.get(doc.user.toString()) : undefined;
    const instituteId = fromUser ?? sole?._id.toString();

    if (!instituteId) {
      unresolved++;
      continue;
    }
    if (fromUser) resolvedFromUser++; else resolvedFromSole++;

    if (EXECUTE) {
      await Feedback.updateOne({ _id: doc._id }, { $set: { instituteId } });
    }
  }

  console.log(`Resolved via submitting user: ${resolvedFromUser}`);
  console.log(`Resolved via sole-institute fallback (no user, or user has no instituteId): ${resolvedFromSole}`);
  console.log(`Left unresolved (no user AND more than one institute exists): ${unresolved}`);

  if (!EXECUTE) {
    console.log('\nDry run — pass --yes to write.');
  } else {
    console.log('\nBackfill complete.');
  }
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Backfill crashed:', error);
  process.exit(1);
});
