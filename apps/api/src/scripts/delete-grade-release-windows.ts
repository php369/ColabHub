/**
 * GD4 (docs/plan/GENERALIZATION_PLAN.md, phase W2): the `grade_release`
 * `Window` type is deleted entirely — it was fully configurable but zero
 * backend code ever read it to gate anything; the real release mechanism
 * (`POST /control/grades/release-final` / `/release`, the manual
 * `isPublished`/`isGradeReleased` toggle) is untouched by this cleanup.
 *
 * Enum removal on `Window.windowType` doesn't invalidate existing documents
 * on read, only on `.save()` — any stale `{windowType:'grade_release'}` rows
 * must be explicitly deleted, which is what this script does.
 *
 * Usage:  pnpm --filter @srm-portal/api delete-grade-release-windows          (dry run)
 *         pnpm --filter @srm-portal/api delete-grade-release-windows --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Window } from '../models/Window';

const EXECUTE = process.argv.includes('--yes');

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to delete)'}`);

  const matches = await Window.find({ windowType: 'grade_release' }).select('_id trackId startDate endDate').lean();
  console.log(`Found ${matches.length} grade_release window document(s).`);
  matches.forEach(w => console.log(`  ${w._id} track=${w.trackId} ${w.startDate?.toISOString?.()} - ${w.endDate?.toISOString?.()}`));

  if (!EXECUTE) {
    console.log('\nDry run — pass --yes to delete the documents above.');
    await mongoose.disconnect();
    return;
  }

  const result = await Window.deleteMany({ windowType: 'grade_release' });
  console.log(`\nDeleted ${result.deletedCount} document(s).`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Migration crashed:', error);
  process.exit(1);
});
