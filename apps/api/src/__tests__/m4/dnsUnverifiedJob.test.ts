import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { Institute } from '../../models/Institute';
import { invalidateInstituteCache } from '../../services/instituteService';
import { runUnverifiedDnsSubscriptionExpiry } from '../../services/paymentGateway/dnsUnverifiedJob';

const mockCancelSubscription = jest.fn(async () => undefined);
jest.mock('../../services/paymentGateway/razorpayGateway', () => ({
  getRazorpayGateway: () => ({
    mode: 'razorpay',
    cancelSubscription: (...args: unknown[]) => mockCancelSubscription(...args),
  }),
}));

describe('M4 — unpaid DNS cycle-end cancellation job', () => {
  let instituteId: mongoose.Types.ObjectId;
  const domain = () => `m4-dns-job-${Date.now()}-${Math.floor(Math.random() * 1e6)}.example`;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    mockCancelSubscription.mockResolvedValue(undefined);
    const institute = await Institute.create({
      name: 'M4 DNS Job University',
      status: 'active',
      emailDomains: [domain()],
      timezone: 'Asia/Kolkata',
      plan: 'standard',
      requireDnsVerification: true,
      accessState: 'frozen-pending-dns',
      billingStatus: 'active',
      razorpaySubscriptionId: `sub_dns_${Date.now()}`,
      nextBillingDate: new Date(Date.now() + 60 * 60 * 1000),
      pointOfContact: { name: 'Jane POC', email: 'poc@example.com', phone: '9876543210' },
    });
    instituteId = institute._id;
    invalidateInstituteCache();
  });

  afterEach(async () => {
    await Institute.deleteMany({ _id: instituteId });
    invalidateInstituteCache();
  });

  it('schedules cycle-end cancel when DNS is still pending near the next charge', async () => {
    const result = await runUnverifiedDnsSubscriptionExpiry();
    expect(result.scheduled).toBe(1);
    const institute = await Institute.findById(instituteId);
    expect(institute!.cancelAtCycleEnd).toBe(true);
    expect(institute!.cancelReason).toBe('dns-unverified');
    expect(mockCancelSubscription).toHaveBeenCalledWith(institute!.razorpaySubscriptionId, true);
  });

  it('does not schedule when the next charge is still far away', async () => {
    await Institute.updateOne({ _id: instituteId }, {
      nextBillingDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    });
    const result = await runUnverifiedDnsSubscriptionExpiry();
    expect(result.scheduled).toBe(0);
    const institute = await Institute.findById(instituteId);
    expect(institute!.cancelAtCycleEnd).toBeFalsy();
  });
});
