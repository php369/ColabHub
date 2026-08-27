/**
 * Billing notifications now email by default (channelPolicy.ts's
 * BILLING_BOTH_DEFAULT). Institutes approved through the pre-monetization
 * enrolment route were seeded a *frozen* full channel matrix
 * (institutes.ts:281, `defaultChannelSeed`), so for them the policy change is
 * masked by the stored `email: false` rows — GET/PUT /admin/notification-channels
 * prefer the stored rule over the policy default.
 *
 * This one-off flips `email: true` on the seven unlocked BILLING_BOTH_DEFAULT
 * keys wherever a SystemConfig has them stored as `false`. `inApp` is left
 * untouched, and any row an admin already flipped to `email: true` is a no-op.
 * Institutes with an empty `notificationChannels` array need nothing — they
 * already read straight from the policy.
 *
 * Usage:  pnpm --filter @srm-portal/api backfill-billing-notification-email          (dry run)
 *         pnpm --filter @srm-portal/api backfill-billing-notification-email --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { SystemConfig } from '../models/SystemConfig';

const EXECUTE = process.argv.includes('--yes');

const BILLING_EMAIL_ON_KEYS = [
  'billing.payment-succeeded',
  'billing.reactivated',
  'billing.subscription-continued',
  'billing.subscription-cancelled',
  'billing.subscription-completed',
  'billing.dns-unverified-ending',
  'billing.payment-method-removed',
];

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to write)'}`);

  const keySet = new Set(BILLING_EMAIL_ON_KEYS);
  const docs = await SystemConfig.find({ 'notificationChannels.templateKey': { $in: BILLING_EMAIL_ON_KEYS } })
    .select('_id instituteName notificationChannels');

  console.log(`Found ${docs.length} SystemConfig doc(s) with stored billing channel rows.`);

  let docsChanged = 0;
  let rowsChanged = 0;

  for (const doc of docs) {
    const touched: string[] = [];
    for (const row of doc.notificationChannels) {
      if (keySet.has(row.templateKey) && row.email !== true) {
        row.email = true;
        touched.push(row.templateKey);
      }
    }
    if (touched.length === 0) continue;

    docsChanged++;
    rowsChanged += touched.length;
    console.log(`  ${doc.instituteName ?? doc._id}: ${touched.join(', ')}`);

    if (EXECUTE) {
      doc.markModified('notificationChannels');
      await doc.save();
    }
  }

  console.log(`\n${EXECUTE ? 'Updated' : 'Would update'} ${rowsChanged} row(s) across ${docsChanged} institute(s).`);
  if (!EXECUTE) console.log('Dry run — pass --yes to write.');
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('Backfill crashed:', error);
  process.exit(1);
});
