/**
 * Fixes a dormant production bug hit for the first time at real volume by M2's self-serve
 * onboarding: `Institute`'s `emailDomains` index is declared in the schema with a partial
 * filter (only indexes rows that actually have domains), but the live database still carries
 * the *old plain* unique index from before that partial filter existed — Mongoose creates
 * missing indexes on startup but never alters an existing one of the same name.
 *
 * Under a plain (non-partial) unique index, a *missing* field indexes as one shared `null`
 * slot — only one document in the whole collection may lack the field. Every pending
 * admin-generated enrollment link (G2, pre-M2) and every M2 self-serve `/onboarding/start` row
 * omitted `emailDomains` at creation time, relying on the schema's `default: []`; whichever
 * such row landed first claimed that slot, and every subsequent one has been failing E11000
 * ever since — invisible pre-M2 (rarely more than one outstanding admin link at a time),
 * guaranteed on every self-serve attempt once one such row existed.
 *
 * `institutes.ts`'s two Institute.create() call sites now set `emailDomains: []` explicitly
 * (an empty array indexes as *nothing* under either index variant, sidestepping this
 * regardless), but the underlying index itself is still wrong and would trip again for any
 * future write path that isn't as careful. This script corrects it.
 *
 * Idempotent — safe to re-run. Does not touch any document; only the index.
 *
 * Usage:  pnpm --filter @srm-portal/api fix-institute-email-domains-index          (dry run)
 *         pnpm --filter @srm-portal/api fix-institute-email-domains-index --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Institute } from '../models/Institute';

const EXECUTE = process.argv.includes('--yes');
const INDEX_NAME = 'emailDomains_1';
const CORRECT_PARTIAL_FILTER = { 'emailDomains.0': { $exists: true } };

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to apply)'}`);

  const indexes = await Institute.collection.indexes();
  const existing = indexes.find((i) => i.name === INDEX_NAME);

  if (!existing) {
    console.log(`No ${INDEX_NAME} index found — nothing to drop.`);
  } else if (existing.partialFilterExpression) {
    console.log(`${INDEX_NAME} already carries a partialFilterExpression — already fixed:`, existing.partialFilterExpression);
    await mongoose.disconnect();
    return;
  } else {
    console.log(`Found a plain (non-partial) unique ${INDEX_NAME} index — this is the production bug.`);
    if (EXECUTE) {
      await Institute.collection.dropIndex(INDEX_NAME);
      console.log(`Dropped ${INDEX_NAME}.`);
    } else {
      console.log(`Would drop ${INDEX_NAME} (pass --yes to execute).`);
    }
  }

  if (EXECUTE) {
    await Institute.collection.createIndex(
      { emailDomains: 1 },
      { unique: true, partialFilterExpression: CORRECT_PARTIAL_FILTER }
    );
    console.log(`Created the correct partial-filter ${INDEX_NAME} (matches Institute.ts's schema declaration).`);
  } else {
    console.log(`Would create the correct partial-filter ${INDEX_NAME} (pass --yes to execute).`);
  }

  console.log('\nDone.');
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Migration crashed:', error);
  process.exit(1);
});
