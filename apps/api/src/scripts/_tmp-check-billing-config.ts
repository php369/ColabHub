import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
async function main() {
  await mongoose.connect(process.env.MONGODB_URI!);
  const { PlatformBillingConfig } = await import('../models/PlatformBillingConfig');
  const existing = await PlatformBillingConfig.findById('singleton');
  console.log('PlatformBillingConfig singleton:', existing ? JSON.stringify(existing) : 'none');
  await mongoose.disconnect();
}
main();
