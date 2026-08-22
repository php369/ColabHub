/**
 * Email provider resolution (D17, post-Resend-migration). The core property
 * under test: there is no automatic runtime SES->Resend fallback on a send
 * failure — the resolved provider depends only on (in precedence order) the
 * PlatformEmailConfig DB override, the EMAIL_PROVIDER env var, and which
 * credentials are present. See emailAdapter.ts's getEmailAdapter() comment
 * for why an automatic fallback was rejected, and why the DB override exists
 * (a global admin can flip providers without a Render redeploy). The DB
 * override is read fresh on every call — no cache — specifically so the
 * switch is instant on every server instance, not just whichever one served
 * the admin's PUT; see the "reflects a DB change immediately" test below.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { config } from '../../config/environment';
import { getEmailAdapter } from '../../services/notifications/emailAdapter';
import { PlatformEmailConfig } from '../../models/PlatformEmailConfig';

describe('emailAdapter — provider resolution', () => {
  const original = {
    EMAIL_PROVIDER: config.EMAIL_PROVIDER,
    AWS_SES_REGION: config.AWS_SES_REGION,
    AWS_SES_ACCESS_KEY_ID: config.AWS_SES_ACCESS_KEY_ID,
    AWS_SES_SECRET_ACCESS_KEY: config.AWS_SES_SECRET_ACCESS_KEY,
    RESEND_API_KEY: config.RESEND_API_KEY,
  };

  function setConfig(overrides: Partial<typeof original>): void {
    Object.assign(config as any, { ...original, ...overrides });
  }

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  afterEach(async () => {
    Object.assign(config as any, original);
    await PlatformEmailConfig.deleteOne({ _id: 'singleton' });
  });

  it('resolves to log-only when neither SES nor Resend is configured and no DB override exists', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: undefined, AWS_SES_ACCESS_KEY_ID: undefined, AWS_SES_SECRET_ACCESS_KEY: undefined, RESEND_API_KEY: undefined });
    expect((await getEmailAdapter()).mode).toBe('log-only');
  });

  it('resolves to Resend when only Resend is configured', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: undefined, AWS_SES_ACCESS_KEY_ID: undefined, AWS_SES_SECRET_ACCESS_KEY: undefined, RESEND_API_KEY: 're_test_key' });
    expect((await getEmailAdapter()).mode).toBe('resend');
  });

  it('resolves to SES when only SES is configured', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: undefined });
    expect((await getEmailAdapter()).mode).toBe('ses');
  });

  it('prefers SES over Resend when both are configured and neither override nor EMAIL_PROVIDER is set', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: 're_test_key' });
    expect((await getEmailAdapter()).mode).toBe('ses');
  });

  it('EMAIL_PROVIDER=resend overrides the SES default when no DB override exists', async () => {
    setConfig({ EMAIL_PROVIDER: 'resend', AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: 're_test_key' });
    expect((await getEmailAdapter()).mode).toBe('resend');
  });

  it('the DB override takes precedence over EMAIL_PROVIDER (the no-redeploy admin switch actually wins)', async () => {
    setConfig({ EMAIL_PROVIDER: 'ses', AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: 're_test_key' });
    await PlatformEmailConfig.findOneAndUpdate({ _id: 'singleton' }, { $set: { provider: 'resend' } }, { upsert: true });

    expect((await getEmailAdapter()).mode).toBe('resend');
  });

  it('reflects a DB change on the very next call — no cache, no invalidation step needed', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: 're_test_key' });
    expect((await getEmailAdapter()).mode).toBe('ses');

    await PlatformEmailConfig.findOneAndUpdate({ _id: 'singleton' }, { $set: { provider: 'resend' } }, { upsert: true });
    expect((await getEmailAdapter()).mode).toBe('resend'); // immediately visible, not stale

    await PlatformEmailConfig.findOneAndUpdate({ _id: 'singleton' }, { $unset: { provider: '' } });
    expect((await getEmailAdapter()).mode).toBe('ses'); // falls back through to auto-detect
  });

  it('a DB override requesting a provider whose credentials are missing falls back to log-only, not to the other provider', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: undefined, AWS_SES_ACCESS_KEY_ID: undefined, AWS_SES_SECRET_ACCESS_KEY: undefined, RESEND_API_KEY: 're_test_key' });
    await PlatformEmailConfig.findOneAndUpdate({ _id: 'singleton' }, { $set: { provider: 'ses' } }, { upsert: true });

    expect((await getEmailAdapter()).mode).toBe('log-only');
  });

  it('fails open to "no override" (never throws, never blocks sending) when the DB lookup itself errors', async () => {
    setConfig({ EMAIL_PROVIDER: undefined, AWS_SES_REGION: 'ap-south-1', AWS_SES_ACCESS_KEY_ID: 'AKIATEST', AWS_SES_SECRET_ACCESS_KEY: 'secret', RESEND_API_KEY: 're_test_key' });
    const findByIdSpy = jest.spyOn(PlatformEmailConfig, 'findById').mockImplementation(() => {
      throw new Error('simulated Mongo outage');
    });

    try {
      await expect(getEmailAdapter()).resolves.toMatchObject({ mode: 'ses' });
    } finally {
      findByIdSpy.mockRestore();
    }
  });
});
