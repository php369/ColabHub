/**
 * The global admin (config.ADMIN_EMAIL) is cross-institute (GD8) and must be able
 * to sign in irrespective of DB state — no matching institute domain, no
 * SystemConfig, not on any institute's allowlistEmails. Before this fix, login
 * was coupled to the owner's Gmail sitting on SRM-AP's SystemConfig.allowlistEmails
 * (GENERALIZATION_STATUS.md's G2 landmine #1): remove that institute or that row
 * and the platform owner was locked out with a 403 DOMAIN_RESTRICTION_FAILED.
 *
 * The suite's globalSetup seeds exactly one Institute ("Test University", domains
 * ['srmap.edu.in'], no allowlistEmails). beforeEach wipes SystemConfig, so
 * getEffectiveSystemConfig falls back to bootstrap defaults (allowlistEmails: []).
 * That is a faithful "admin email matches nothing" state — the bypass short-
 * circuits before any DB read, so it also covers a genuinely empty DB.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { config } from '../../config/environment';
import { isGlobalAdminEmail } from '../../utils/globalAdmin';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { checkUserAuthorization } from '../../services/authService';

// setup.ts globally mocks ../../services/googleAuth — exercise the real
// verifyDomainRestriction (the 403 gate on both OAuth routes) instead.
const { verifyDomainRestriction } = jest.requireActual(
  '../../services/googleAuth'
) as typeof import('../../services/googleAuth');

const ADMIN_EMAIL = config.ADMIN_EMAIL as string;

describe('global admin login is not bound to any institute', () => {
  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([SystemConfig.deleteMany({}), User.deleteMany({})]);
    invalidateSystemConfigCache();
  });

  it('isGlobalAdminEmail matches the configured address, trimmed + case-insensitively', () => {
    expect(ADMIN_EMAIL).toBeTruthy();
    expect(isGlobalAdminEmail(ADMIN_EMAIL)).toBe(true);
    expect(isGlobalAdminEmail(`  ${ADMIN_EMAIL.toUpperCase()}  `)).toBe(true);
    expect(isGlobalAdminEmail('someone-else@example.com')).toBe(false);
    expect(isGlobalAdminEmail('')).toBe(false);
    expect(isGlobalAdminEmail(undefined)).toBe(false);
  });

  it('verifyDomainRestriction passes the global admin though its domain/allowlist match nothing', async () => {
    // Sole seeded institute's domain is srmap.edu.in; admin email is @example.com;
    // no SystemConfig row => allowlistEmails: []. Pre-fix this returned false.
    expect(await verifyDomainRestriction(ADMIN_EMAIL)).toBe(true);
    // Bypass is not over-broad: an unrelated non-institutional email is still rejected.
    expect(await verifyDomainRestriction('random-outsider@example.com')).toBe(false);
  });

  it('a global-admin User doc saves with no instituteId even when nothing resolves', async () => {
    const admin = new User({
      googleId: 'g-global-admin',
      email: ADMIN_EMAIL,
      role: 'admin',
    });
    await expect(admin.save()).resolves.toBeDefined();
    expect(admin.instituteId).toBeUndefined();
  });

  it('the User.email allowlist validator is still enforced for everyone else', async () => {
    const outsider = new User({
      googleId: 'g-outsider',
      email: 'random-outsider@example.com',
      role: 'admin', // role=admin only skips the instituteId check, not the email validator
    });
    await expect(outsider.save()).rejects.toThrow(/email/i);
  });

  it('checkUserAuthorization grants admin (no instituteId) regardless of input casing', async () => {
    const lower = await checkUserAuthorization(ADMIN_EMAIL);
    expect(lower).toMatchObject({ isAuthorized: true, role: 'admin' });
    expect(lower.instituteId).toBeUndefined();

    const mixed = await checkUserAuthorization(`  ${ADMIN_EMAIL.toUpperCase()}  `);
    expect(mixed).toMatchObject({ isAuthorized: true, role: 'admin' });
  });
});
