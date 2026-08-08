/**
 * G14/GD12: DNS TXT domain-ownership verification (docs/plan/GENERALIZATION_PLAN.md).
 * Mocks Node's `dns.promises.Resolver` — these tests must never depend on a
 * real network lookup. Covers:
 *  - getDnsVerificationStatus/isDnsVerificationComplete pure set-coverage logic.
 *  - checkDnsTxtRecord's chunk-joining compare (a TXT record's value may be
 *    split into multiple strings) and its "never throws" contract.
 *  - runDnsVerificationCheck's monotonic guarantee: an already-verified
 *    domain is never re-checked, so it can't be un-verified by a later
 *    resolver failure.
 *  - POST /institutes/admin/:id/approve refusing (even via direct API call)
 *    an institute with an unverified domain, then succeeding once verified —
 *    the plan's actual verification criteria for this phase.
 *  - POST /institutes/onboarding/:token/verify-dns end-to-end.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { Institute, IInstitute } from '../../models/Institute';
import { generateAccessToken } from '../../services/jwtService';
import { invalidateInstituteCache } from '../../services/instituteService';

const mockResolveTxt = jest.fn();
jest.mock('dns', () => ({
  promises: {
    Resolver: jest.fn(),
  },
}));

// Imported after the mock so instituteService's `import dns from 'dns'` picks up the mock.
import dns from 'dns';
import {
  getDnsVerificationStatus,
  isDnsVerificationComplete,
  checkDnsTxtRecord,
  runDnsVerificationCheck,
} from '../../services/instituteService';

process.env.RESEND_API_KEY = '';

describe('G14 — DNS TXT domain-ownership verification', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(() => {
    // jest.config.js sets `resetMocks: true`, which wipes every mock's
    // implementation (including the Resolver constructor's, set once at
    // module-load time inside the jest.mock('dns', ...) factory above)
    // before each test — re-establish it here every time.
    mockResolveTxt.mockReset();
    (dns.promises.Resolver as jest.Mock).mockImplementation(() => ({ resolveTxt: mockResolveTxt }));
  });

  describe('getDnsVerificationStatus / isDnsVerificationComplete — pure set coverage', () => {
    const base = { emailDomains: ['a.example', 'b.example'], requireDnsVerification: true } as unknown as IInstitute;

    it('reports every domain unverified when dnsVerifications is empty', () => {
      const status = getDnsVerificationStatus({ ...base, dnsVerifications: [] } as unknown as IInstitute);
      expect(status).toEqual([
        { domain: 'a.example', verified: false },
        { domain: 'b.example', verified: false },
      ]);
      expect(isDnsVerificationComplete({ ...base, dnsVerifications: [] } as unknown as IInstitute)).toBe(false);
    });

    it('is complete only once every current domain has a verified entry', () => {
      const partial = { ...base, dnsVerifications: [{ domain: 'a.example', verifiedAt: new Date() }] } as unknown as IInstitute;
      expect(isDnsVerificationComplete(partial)).toBe(false);

      const full = {
        ...base,
        dnsVerifications: [
          { domain: 'a.example', verifiedAt: new Date() },
          { domain: 'b.example', verifiedAt: new Date() },
        ],
      } as unknown as IInstitute;
      expect(isDnsVerificationComplete(full)).toBe(true);
    });

    it('always passes when requireDnsVerification is false, regardless of domains', () => {
      const inst = { emailDomains: ['a.example'], requireDnsVerification: false, dnsVerifications: [] } as unknown as IInstitute;
      expect(isDnsVerificationComplete(inst)).toBe(true);
    });

    it('never passes for an institute with no domains yet, even if the toggle is on', () => {
      const inst = { emailDomains: [], requireDnsVerification: true, dnsVerifications: [] } as unknown as IInstitute;
      expect(isDnsVerificationComplete(inst)).toBe(false);
    });
  });

  describe('checkDnsTxtRecord', () => {
    it('matches a token against a single-chunk TXT record', async () => {
      mockResolveTxt.mockResolvedValue([['secret-token-123']]);
      await expect(checkDnsTxtRecord('example.edu', 'secret-token-123')).resolves.toBe(true);
      expect(mockResolveTxt).toHaveBeenCalledWith('_colabhub-verify.example.edu');
    });

    it('joins a chunked TXT record before comparing', async () => {
      mockResolveTxt.mockResolvedValue([['secret-', 'token-', '123']]);
      await expect(checkDnsTxtRecord('example.edu', 'secret-token-123')).resolves.toBe(true);
    });

    it('checks every returned record, not just the first', async () => {
      mockResolveTxt.mockResolvedValue([['unrelated-record'], ['secret-token-123']]);
      await expect(checkDnsTxtRecord('example.edu', 'secret-token-123')).resolves.toBe(true);
    });

    it('returns false, never throws, on a mismatched record', async () => {
      mockResolveTxt.mockResolvedValue([['wrong-value']]);
      await expect(checkDnsTxtRecord('example.edu', 'secret-token-123')).resolves.toBe(false);
    });

    it('returns false, never throws, when the record does not resolve yet (ENOTFOUND)', async () => {
      mockResolveTxt.mockRejectedValue(Object.assign(new Error('queryTxt ENOTFOUND'), { code: 'ENOTFOUND' }));
      await expect(checkDnsTxtRecord('example.edu', 'secret-token-123')).resolves.toBe(false);
    });
  });

  describe('runDnsVerificationCheck — monotonic', () => {
    let instituteId: mongoose.Types.ObjectId;

    afterEach(async () => {
      await Institute.deleteOne({ _id: instituteId });
      invalidateInstituteCache();
    });

    it('never re-checks or un-verifies an already-verified domain', async () => {
      const institute = await Institute.create({
        name: 'G14 Monotonic Test', status: 'pending',
        emailDomains: [`g14-mono-${Date.now()}.example`, `g14-mono2-${Date.now()}.example`],
        timezone: 'Asia/Kolkata',
        submittedAt: new Date(),
        requireDnsVerification: true,
        dnsVerificationToken: 'tok-abc',
      });
      instituteId = institute._id;
      const [domainA, domainB] = institute.emailDomains;

      // First pass: A verifies, B doesn't.
      mockResolveTxt.mockImplementation(async (host: string) => {
        if (host === `_colabhub-verify.${domainA}`) return [['tok-abc']];
        return [['nope']];
      });
      let status = await runDnsVerificationCheck(institute);
      expect(status.find(s => s.domain === domainA)?.verified).toBe(true);
      expect(status.find(s => s.domain === domainB)?.verified).toBe(false);
      const firstVerifiedAt = institute.dnsVerifications!.find(v => v.domain === domainA)!.verifiedAt;

      // Second pass: resolver now fails for EVERY domain (simulates the TXT
      // record for A being removed) — A must stay verified, only B is re-checked.
      mockResolveTxt.mockReset();
      mockResolveTxt.mockResolvedValue([['nope']]);
      status = await runDnsVerificationCheck(institute);
      expect(status.find(s => s.domain === domainA)?.verified).toBe(true);
      expect(institute.dnsVerifications!.find(v => v.domain === domainA)!.verifiedAt).toEqual(firstVerifiedAt);
      // Only B's (still-unverified) domain should have been looked up again.
      expect(mockResolveTxt).toHaveBeenCalledTimes(1);
      expect(mockResolveTxt).toHaveBeenCalledWith(`_colabhub-verify.${domainB}`);

      // Third pass: B now verifies too — dnsVerifiedAt (display convenience) gets set.
      mockResolveTxt.mockResolvedValue([['tok-abc']]);
      status = await runDnsVerificationCheck(institute);
      expect(status.every(s => s.verified)).toBe(true);
      expect(institute.dnsVerifiedAt).toBeDefined();

      const reloaded = await Institute.findById(instituteId);
      expect(reloaded!.dnsVerifications!.map(v => v.domain).sort()).toEqual([domainA, domainB].sort());
      expect(reloaded!.dnsVerifiedAt).toBeDefined();
    });
  });

  describe('POST /institutes/admin/:id/approve — server-side DNS gate', () => {
    async function adminToken(): Promise<string> {
      const admin = await User.create({
        name: 'G14 Test Admin', email: `g14-admin-${Date.now()}@srmap.edu.in`,
        googleId: `g-g14-admin-${Date.now()}`, role: 'admin',
      });
      return generateAccessToken({ userId: admin._id.toString(), email: admin.email, name: admin.name, role: 'admin' as any });
    }

    afterEach(async () => {
      await Institute.deleteMany({ name: /^G14 Approve Test/ });
      invalidateInstituteCache();
    });

    it('refuses approval when a required domain is not yet verified, even via a direct API call', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'G14 Approve Test Unverified', status: 'pending',
        emailDomains: [`g14-approve-${Date.now()}.example`],
        timezone: 'Asia/Kolkata',
        pointOfContact: { name: 'POC', email: 'poc@g14-approve.example' },
        studentIdFormat: { mask: 'G1#####', pattern: '^G1\\d{5}$', example: 'G112345' },
        submittedAt: new Date(),
        requireDnsVerification: true,
        dnsVerificationToken: 'tok-xyz',
      });

      const res = await request(app)
        .post(`/api/v1/institutes/admin/${institute._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('DNS_VERIFICATION_REQUIRED');
      expect(res.body.error.unverifiedDomains).toEqual(institute.emailDomains);

      const reloaded = await Institute.findById(institute._id);
      expect(reloaded!.status).toBe('pending');
    });

    it('approves once every domain is verified', async () => {
      const token = await adminToken();
      const domain = `g14-approve-ok-${Date.now()}.example`;
      const institute = await Institute.create({
        name: 'G14 Approve Test Verified', status: 'pending',
        emailDomains: [domain],
        timezone: 'Asia/Kolkata',
        pointOfContact: { name: 'POC', email: 'poc@g14-approve-ok.example' },
        studentIdFormat: { mask: 'G1#####', pattern: '^G1\\d{5}$', example: 'G112345' },
        submittedAt: new Date(),
        requireDnsVerification: true,
        dnsVerificationToken: 'tok-xyz',
        dnsVerifications: [{ domain, verifiedAt: new Date() }],
      });

      const res = await request(app)
        .post(`/api/v1/institutes/admin/${institute._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.institute.status).toBe('active');
    });

    it('is unaffected when the toggle is off (G2 behavior unchanged)', async () => {
      const token = await adminToken();
      const institute = await Institute.create({
        name: 'G14 Approve Test ToggleOff', status: 'pending',
        emailDomains: [`g14-approve-off-${Date.now()}.example`],
        timezone: 'Asia/Kolkata',
        pointOfContact: { name: 'POC', email: 'poc@g14-approve-off.example' },
        studentIdFormat: { mask: 'G1#####', pattern: '^G1\\d{5}$', example: 'G112345' },
        submittedAt: new Date(),
        // requireDnsVerification defaults false — never set here.
      });

      const res = await request(app)
        .post(`/api/v1/institutes/admin/${institute._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.institute.status).toBe('active');
    });
  });

  describe('POST /institutes/onboarding/:token/verify-dns', () => {
    afterEach(async () => {
      await Institute.deleteMany({ name: /^G14 Verify Route Test/ });
      invalidateInstituteCache();
    });

    it('verifies a submitted domain and reports completion', async () => {
      const domain = `g14-verify-route-${Date.now()}.example`;
      const enrollmentToken = `g14-tok-${Date.now()}`;
      await Institute.create({
        name: 'G14 Verify Route Test', status: 'pending',
        emailDomains: [domain],
        timezone: 'Asia/Kolkata',
        submittedAt: new Date(),
        enrollmentToken,
        requireDnsVerification: true,
        dnsVerificationToken: 'tok-route',
      });

      mockResolveTxt.mockResolvedValue([['tok-route']]);

      const res = await request(app).post(`/api/v1/institutes/onboarding/${enrollmentToken}/verify-dns`);

      expect(res.status).toBe(200);
      expect(res.body.data.complete).toBe(true);
      expect(res.body.data.status).toEqual([{ domain, verified: true, verifiedAt: expect.any(String) }]);
    });

    it('refuses when the link does not require DNS verification', async () => {
      const enrollmentToken = `g14-tok-off-${Date.now()}`;
      await Institute.create({
        name: 'G14 Verify Route Test Off', status: 'pending',
        emailDomains: [`g14-verify-off-${Date.now()}.example`],
        timezone: 'Asia/Kolkata',
        submittedAt: new Date(),
        enrollmentToken,
      });

      const res = await request(app).post(`/api/v1/institutes/onboarding/${enrollmentToken}/verify-dns`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('DNS_VERIFICATION_NOT_REQUIRED');
    });

    it('404s an unknown token', async () => {
      const res = await request(app).post('/api/v1/institutes/onboarding/not-a-real-token/verify-dns');
      expect(res.status).toBe(404);
    });
  });
});
