import { z } from 'zod';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';

// Load environment variables from .env file only if not in production
// This prevents local .env from overriding production environment variables
if (process.env.NODE_ENV !== 'production') {
  dotenv.config();
}

// Environment validation schema
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform(Number).default('3001'),

  // Database
  MONGODB_URI: z.string().min(1, 'MongoDB URI is required'),

  // JWT
  // IMPORTANT: Keep these in sync with frontend/src/utils/persistent-auth.ts
  // ACCESS TOKEN: Short-lived, refreshed silently in the background every ~10 min.
  // REFRESH TOKEN: Long-lived. This defines the true "stay logged in" duration.
  //   Frontend SESSION_DURATION and ACTIVITY_TIMEOUT must be <= JWT_REFRESH_EXPIRES_IN.
  JWT_SECRET: z.string().min(32, 'JWT secret must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT refresh secret must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'),          // Access token: 15 minutes
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),  // Refresh token: 30 days (frontend SESSION_DURATION=30d)

  // Google OAuth
  GOOGLE_CLIENT_ID: z.string().min(1, 'Google Client ID is required'),
  GOOGLE_CLIENT_SECRET: z.string().min(1, 'Google Client Secret is required'),
  GOOGLE_REDIRECT_URI: z.string().url('Invalid Google Redirect URI'),
  // P4 (D12): per-user Calendar OAuth consent, separate from the login flow above.
  // Optional — defaults to `${FRONTEND_URL}/dashboard/meetings/settings/calendar/callback`.
  // Requires the Calendar API to be enabled and this redirect URI registered in
  // Google Cloud Console.
  GOOGLE_CALENDAR_REDIRECT_URI: z.string().url().optional(),

  // Cloudflare R2 storage (D18 — replaced Supabase Storage in P9B.1).
  // Credentials come from an R2 API token with Object Read & Write on the
  // bucket; the account ID forms the S3-compatible endpoint.
  R2_ACCOUNT_ID: z.string().min(1, 'Cloudflare R2 account ID is required'),
  R2_ACCESS_KEY_ID: z.string().min(1, 'Cloudflare R2 access key ID is required'),
  R2_SECRET_ACCESS_KEY: z.string().min(1, 'Cloudflare R2 secret access key is required'),
  R2_BUCKET: z.string().min(1).default('srm-portal-files'),
  // How long presigned download links stay valid (seconds)
  R2_SIGNED_URL_TTL_SECONDS: z.string().transform(Number).default('3600'),

  // App Configuration
  FRONTEND_URL: z.string().url('Invalid Frontend URL').default('http://localhost:5173').transform(url => url.replace(/\/$/, '')),
  ALLOWED_ORIGINS: z.string().optional(),
  ADMIN_EMAIL: z.string().email('Invalid admin email').optional(),

  // Security
  BCRYPT_ROUNDS: z.string().transform(Number).default('12'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('900000'), // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default('100'),

  // Email — Amazon SES is the default provider (D17, migrated off Resend for cost — Resend's
  // flat $20/mo Pro tier vs. SES's ~$0.10/1000 pay-as-you-go). Resend stays wired as a MANUAL
  // kill-switch only (EMAIL_PROVIDER=resend), never an automatic per-send fallback — see
  // emailAdapter.ts's getEmailAdapter() for why: an automatic fallback can't tell a transient
  // SES blip from a permanent misconfiguration (bad IAM key, wrong region), and silently
  // succeeding on Resend in the latter case would mask the failure indefinitely while quietly
  // burning Resend's free tier — worse than a loud, visible failure. EMAIL_PROVIDER left unset
  // auto-selects SES when its credentials are present, else Resend, else log-only.
  EMAIL_PROVIDER: z.enum(['ses', 'resend']).optional(),
  AWS_SES_REGION: z.string().optional().transform(v => v || undefined),
  AWS_SES_ACCESS_KEY_ID: z.string().optional().transform(v => v || undefined),
  AWS_SES_SECRET_ACCESS_KEY: z.string().optional().transform(v => v || undefined),
  RESEND_API_KEY: z.string().optional().transform(v => v || undefined),
  // No default: SES rejects any "From" that isn't a verified identity in the account, so a
  // leftover Resend-domain placeholder here would make every SES send fail with a confusing
  // provider error instead of an obvious config error at boot. Must be the verified
  // domain/address from SES (or Resend's) setup.
  EMAIL_FROM: z.string().min(1, 'EMAIL_FROM is required (must be a verified sender identity)'),
  // MD11/MD12: the contact address shown ON invoices (provider block + hosted invoice page) —
  // deliberately separate from EMAIL_FROM, which is the transactional-notification sender and
  // may be a no-reply/onboarding address unsuited for someone replying about a bill.
  INVOICE_EMAIL: z.string().optional().transform(v => v || undefined),
  // SES bounce/complaint events arrive via an SNS HTTPS subscription (see
  // routes/sesEvents.ts) — every inbound message is cryptographically signature-verified
  // regardless of this var, but pinning the expected TopicArn additionally stops a *different*
  // legitimate AWS account from subscribing this same public URL to their own topic and mixing
  // unrelated bounce data into ours. Absent means any correctly-signed AWS SNS topic is accepted.
  SES_EVENTS_SNS_TOPIC_ARN: z.string().optional().transform(v => v || undefined),

  // Input hardening (P0): global JSON body limit; large uploads go through multer
  JSON_BODY_LIMIT: z.string().default('1mb'),

  // Error tracking (9B.1) — absent DSN means Sentry is a no-op
  SENTRY_DSN: z.string().optional().transform(v => v || undefined),

  // Mongoose connection pool (9B.1) — default 10 on free Atlas; raise to 25
  // when M10 is purchased (9B.2)
  MONGODB_MAX_POOL_SIZE: z.string().transform(Number).default('10'),

  // MoM cryptographic signing (D28/Phase 10). A single env var holds the *current* signing
  // cert — rotation (once/Term) overwrites it in place via the Render dashboard; history of
  // past cert versions lives in the SigningCertificate collection, not here. Absent means the
  // signing pipeline fails closed with a clear error (same "log-only when absent" spirit as
  // RESEND_API_KEY) rather than crashing the whole API on boot.
  MOM_SIGNING_CERT_P12_BASE64: z.string().optional().transform(v => v || undefined),
  MOM_SIGNING_CERT_PASSPHRASE: z.string().optional().transform(v => v || undefined),

  // Cloudflare Turnstile (GD11) — absent secret means the verifier is a
  // no-op/log-only pass, same "log-only when absent" pattern as RESEND_API_KEY.
  TURNSTILE_SECRET: z.string().optional().transform(v => v || undefined),

  // SMS OTP (GD2, G13) — MSG91 Send OTP API. Absent auth key/template id
  // means the adapter runs log-only, same pattern as RESEND_API_KEY.
  // MSG91_TEMPLATE_ID is the id from MSG91 → OTP → Templates (##OTP##),
  // not the Jio DLT id and not an SMS/Flow template id. MSG91_SENDER_ID is
  // optional — the OTP template already has a sender; pass it only if you
  // need to override.
  MSG91_AUTH_KEY: z.string().optional().transform(v => v?.trim() || undefined),
  MSG91_TEMPLATE_ID: z.string().optional().transform(v => v?.trim() || undefined),
  MSG91_SENDER_ID: z.string().optional().transform(v => v?.trim() || undefined),

  // Razorpay (M4) — absent key/secret means the gateway adapter runs log-only
  // (no real order/subscription/webhook-verify calls), same "log-only when
  // absent" pattern as RESEND_API_KEY/MSG91_AUTH_KEY. RAZORPAY_WEBHOOK_SECRET
  // is separate per Test/Live mode on Razorpay's own dashboard — swapping to
  // Live means swapping all three together, not just the key pair.
  RAZORPAY_KEY_ID: z.string().optional().transform(v => v || undefined),
  RAZORPAY_KEY_SECRET: z.string().optional().transform(v => v || undefined),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().transform(v => v || undefined),
  // Provider identity for our own itemized invoices (MD11/MD12) — never hardcoded.
  PROVIDER_GSTIN: z.string().optional().transform(v => v || undefined),
  PROVIDER_LEGAL_NAME: z.string().optional().transform(v => v || undefined),
  PROVIDER_ADDRESS_LINE1: z.string().optional().transform(v => v || undefined),
  PROVIDER_ADDRESS_CITY: z.string().optional().transform(v => v || undefined),
  PROVIDER_ADDRESS_STATE: z.string().optional().transform(v => v || undefined),
  PROVIDER_ADDRESS_PIN: z.string().optional().transform(v => v || undefined),
  PROVIDER_ADDRESS_COUNTRY: z.string().optional().transform(v => v || undefined),
});

// Validate environment variables
const parseResult = envSchema.safeParse(process.env);

if (!parseResult.success) {
  logger.error('❌ Invalid environment variables:');
  parseResult.error.issues.forEach((issue) => {
    logger.error(`  ${issue.path.join('.')}: ${issue.message}`);
  });
  process.exit(1);
}

export const config = parseResult.data;

// OAuth Configuration Validation and Logging
export function validateOAuthConfig() {
  logger.info('🔐 OAuth Configuration:');
  logger.info(`  Client ID: ${config.GOOGLE_CLIENT_ID.substring(0, 20)}...`);
  logger.info(`  Redirect URI: ${config.GOOGLE_REDIRECT_URI}`);
  logger.info(`  Frontend URL: ${config.FRONTEND_URL}`);

  // Validate redirect URI format
  try {
    new URL(config.GOOGLE_REDIRECT_URI);
  } catch (error) {
    logger.error('❌ Invalid GOOGLE_REDIRECT_URI format');
    process.exit(1);
  }

  // Check if redirect URI matches expected pattern
  const expectedRedirectUri = `${config.FRONTEND_URL}/auth/callback`;
  if (config.GOOGLE_REDIRECT_URI !== expectedRedirectUri) {
    logger.warn(`⚠️  Redirect URI mismatch:`);
    logger.warn(`  Configured: ${config.GOOGLE_REDIRECT_URI}`);
    logger.warn(`  Expected:   ${expectedRedirectUri}`);
  }

  logger.info('✅ OAuth configuration validated');
}

// Export individual configs for convenience
export const {
  NODE_ENV,
  PORT,
  MONGODB_URI,
  JWT_SECRET,
  JWT_REFRESH_SECRET,
  JWT_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
  GOOGLE_CALENDAR_REDIRECT_URI,
  R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY,
  R2_BUCKET,
  FRONTEND_URL,
  ALLOWED_ORIGINS,
  ADMIN_EMAIL,
  BCRYPT_ROUNDS,
  RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_MAX_REQUESTS,
  EMAIL_PROVIDER,
  AWS_SES_REGION,
  AWS_SES_ACCESS_KEY_ID,
  AWS_SES_SECRET_ACCESS_KEY,
  RESEND_API_KEY,
  EMAIL_FROM,
  INVOICE_EMAIL,
  SES_EVENTS_SNS_TOPIC_ARN,
  JSON_BODY_LIMIT,
  MOM_SIGNING_CERT_P12_BASE64,
  MOM_SIGNING_CERT_PASSPHRASE,
  TURNSTILE_SECRET,
  MSG91_AUTH_KEY,
  MSG91_TEMPLATE_ID,
  MSG91_SENDER_ID,
  RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET,
  PROVIDER_GSTIN,
  PROVIDER_LEGAL_NAME,
  PROVIDER_ADDRESS_LINE1,
  PROVIDER_ADDRESS_CITY,
  PROVIDER_ADDRESS_STATE,
  PROVIDER_ADDRESS_PIN,
  PROVIDER_ADDRESS_COUNTRY,
} = config;