import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
async function main() {
  await mongoose.connect(process.env.MONGODB_URI!);
  const { Institute } = await import('../models/Institute');
  const institute = await Institute.create({
    name: 'ZZZ_M4_UI_VERIFICATION_TEST — DELETE ME',
    status: 'active',
    emailDomains: [`zzz-m4-verify-${Date.now()}.example`],
    timezone: 'Asia/Kolkata',
    plan: 'standard',
    billToUniversity: true,
    legalName: 'ZZZ Test University (verification only)',
    gstin: '27AAAAA0000A1Z5',
    billingAddress: { line1: '1 Test Campus Road', city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
    pointOfContact: { name: 'Test POC', email: 'test-poc@example.com', phone: '9876543210' },
  });
  console.log('Created test institute:', institute._id.toString());
  await mongoose.disconnect();
}
main();
