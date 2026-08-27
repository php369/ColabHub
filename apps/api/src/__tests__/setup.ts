// Set test environment variables BEFORE anything imports config/environment —
// the zod schema requires the R2 vars, and dotenv won't override values that
// are already present, so these dummies win regardless of local .env contents.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-only';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-for-testing-only';
process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
process.env.R2_ACCOUNT_ID = 'test-r2-account-id';
process.env.R2_ACCESS_KEY_ID = 'test-r2-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-r2-secret-key';
process.env.R2_BUCKET = 'test-bucket';
process.env.FRONTEND_URL = 'http://localhost:3000';
// Global (cross-institute) admin address — set before config/environment.ts's zod
// parse, same reasoning as the vars above. Used by the global-admin login-bypass
// tests; no other suite depends on a specific value here.
process.env.ADMIN_EMAIL = 'global-admin@example.com';
// EMAIL_FROM has no schema default (see config/environment.ts) — a real value is required to
// parse at all, distinct from RESEND_API_KEY/AWS_SES_*/EMAIL_PROVIDER below, which stay log-only.
process.env.EMAIL_FROM = 'Test Sender <test@example.com>';
// D28/Phase 10: fixed throwaway test cert (see __tests__/utils/testSigningCert.ts) — must be set
// before config/environment.ts's zod parse runs, same reasoning as the vars above.
process.env.MOM_SIGNING_CERT_P12_BASE64 = require('./utils/testSigningCert').TEST_SIGNING_CERT.p12Base64;
process.env.MOM_SIGNING_CERT_PASSPHRASE = require('./utils/testSigningCert').TEST_SIGNING_CERT.passphrase;
// M4: dummy Razorpay credentials so getRazorpayGateway() resolves to the real (non-log-only)
// adapter class in tests — verifyWebhookSignature is pure crypto (no network call), so webhook
// tests can exercise real HMAC verification against a signature they compute themselves.
// Nothing in the test suite calls the network-hitting methods (createPlan/createSubscription)
// without mocking razorpayGateway.ts first.
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy_key_id';
process.env.RAZORPAY_KEY_SECRET = 'dummy_key_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'dummy_webhook_secret';
process.env.PROVIDER_GSTIN = '27AAAAA0000A1Z5';
process.env.PROVIDER_LEGAL_NAME = 'Test Provider Pvt Ltd';
process.env.PROVIDER_ADDRESS_LINE1 = '1 Test Street';
process.env.PROVIDER_ADDRESS_CITY = 'Mumbai';
process.env.PROVIDER_ADDRESS_STATE = 'Maharashtra';
process.env.PROVIDER_ADDRESS_PIN = '400001';

// The "log-only when absent" adapters (email, SMS OTP, Turnstile) must stay log-only in every
// test run regardless of what a developer's local .env has configured for live manual testing —
// dotenv.config() (config/environment.ts) only fills in *missing* process.env keys, so a real
// RESEND_API_KEY/MSG91_*/TURNSTILE_SECRET already present in .env would otherwise leak through
// and make `npm test` place real API calls (real emails, real SMS, real Cloudflare verification)
// instead of exercising the log-only code paths these suites assert against. Explicitly delete
// rather than set to '' so a stray falsy-string edge case can't reintroduce the leak.
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_PROVIDER;
delete process.env.AWS_SES_REGION;
delete process.env.AWS_SES_ACCESS_KEY_ID;
delete process.env.AWS_SES_SECRET_ACCESS_KEY;
delete process.env.MSG91_AUTH_KEY;
delete process.env.MSG91_TEMPLATE_ID;
delete process.env.MSG91_SENDER_ID;
delete process.env.TURNSTILE_SECRET;

// Increase timeout for database operations
jest.setTimeout(30000);

// Mock external services
jest.mock('../services/googleAuth', () => ({
  verifyGoogleIdToken: jest.fn(),
  verifyDomainRestriction: jest.fn(),
  generateAuthUrl: jest.fn(),
  exchangeCodeForTokens: jest.fn(),
}));

jest.mock('../services/storageService', () => ({
  R2_URL_SCHEME: 'r2://',
  StorageService: {
    uploadFile: jest.fn(),
    deleteFile: jest.fn(),
    fileExists: jest.fn(),
    downloadObject: jest.fn(),
    isObjectRef: (v: unknown) => typeof v === 'string' && v.startsWith('r2://'),
    keyFromRef: (v: string) => v.replace(/^r2:\/\//, ''),
    getSignedUrl: jest.fn(async (p: string) => p),
  },
}));

// Mock Winston logger to avoid console spam during tests
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Global test utilities
declare global {
  namespace NodeJS {
    interface Global {
      __MONGO_URI__: string;
      __MONGO_DB_NAME__: string;
    }
  }
}

export {};