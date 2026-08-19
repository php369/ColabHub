/**
 * One-shot: restore IITM after an immediate e-mandate cancel withdrew access.
 * Razorpay sub is already cancelled — clear it so the Sep ₹1 hold cannot fire.
 * Leaves promo + institute data intact.
 *
 *   pnpm --filter api exec tsx src/scripts/_restore-iitm-access.ts
 */
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { Institute } from '../models/Institute';
import { isDnsVerificationComplete, invalidateInstituteCache } from '../services/instituteService';

const IITM_ID = '6a850aa7d24ba4f19d0a818c';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);

  const institute = await Institute.findById(IITM_ID);
  if (!institute) throw new Error(`Institute ${IITM_ID} not found`);

  const nextAccess = isDnsVerificationComplete(institute) ? 'active' : 'frozen-pending-dns';
  const before = {
    accessState: institute.accessState,
    billingStatus: institute.billingStatus,
    cancelAtCycleEnd: institute.cancelAtCycleEnd,
    cancelReason: institute.cancelReason,
    razorpaySubscriptionId: institute.razorpaySubscriptionId,
  };

  await Institute.updateOne(
    { _id: institute._id },
    {
      $set: { accessState: nextAccess, billingStatus: 'active' },
      $unset: { cancelAtCycleEnd: 1, cancelReason: 1, razorpaySubscriptionId: 1 },
    },
  );
  invalidateInstituteCache();

  const after = await Institute.findById(IITM_ID).select(
    'accessState billingStatus cancelAtCycleEnd cancelReason razorpaySubscriptionId appliedPromoCode',
  );
  console.log('Restored IITM access', { before, after: after?.toJSON() });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
