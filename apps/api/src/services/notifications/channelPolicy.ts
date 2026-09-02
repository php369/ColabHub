/**
 * Forced + default notification routing. Resend is costly; in-app is cheap.
 * Digest is gone — email is immediate or off. Call sites still pass `channels`;
 * this layer intersects the institute matrix, then applies locks so OTP never
 * lands in-app and billing failures cannot be silenced.
 */

export interface ChannelFlags {
  inApp: boolean;
  email: boolean;
}

export interface ChannelPolicy extends ChannelFlags {
  lockInApp: boolean;
  lockEmail: boolean;
}

const EMAIL_ONLY = new Set([
  'onboarding.email-otp',
  'enrollment.resume-link',
  'enrollment.payment-link',
  'billing.resume-link',
  'admin.test-email',
]);

const FORCED_BOTH = new Set([
  'billing.payment-failed',
  'billing.suspended',
  'billing.access-ending-soon',
  'billing.access-revoked-dns',
  'billing.access-revoked-payment-method',
  'billing.data-purged',
  // Platform-ops alerts to ColabHub's own global admins (not any institute).
  // Locked so the per-institute matrix — which has no bearing on a no-institute
  // recipient — can never gate them: ColabHub must not miss a restore/export ask.
  'billing.resume-requested',
  'billing.export-requested',
  // MD20: an institute-admin's Institution-upgrade request needs the platform owner to price it.
  'billing.plan-change-requested',
]);

// Billing is money — every billing event lands in-app AND emails by default
// (the payment-succeeded email carries our itemized invoice). Unlocked, unlike
// FORCED_BOTH: an admin can still turn either channel off per institute.
const BILLING_BOTH_DEFAULT = new Set([
  'billing.payment-succeeded',
  'billing.reactivated',
  'billing.subscription-continued',
  'billing.subscription-cancelled',
  'billing.subscription-completed',
  'billing.dns-unverified-ending',
  'billing.payment-method-removed',
  // MD17–MD20 tier-change lifecycle — money events, in-app + email, admin-adjustable.
  'billing.plan-change-approved',
  'billing.plan-changed',
  'billing.plan-change-aborted',
  'billing.plan-downgraded-over-seats',
]);

const EMAIL_DEFAULT = new Set([
  'billing.upcoming-renewal',
  'enrollment.welcome',
  'generic',
]);

// Batch 2: infrequent, high-signal lifecycle events — a track's window opening
// or closing, and onboarding completion. In-app AND email by default, but
// unlocked so an institute admin can turn either channel down.
const LIFECYCLE_BOTH_DEFAULT = new Set([
  'window.opened',
  'window.closed',
  'window.reschedule',
  'user.onboarding-complete',
]);

export function channelPolicyFor(templateKey: string): ChannelPolicy {
  if (EMAIL_ONLY.has(templateKey)) {
    return { inApp: false, email: true, lockInApp: true, lockEmail: true };
  }
  if (FORCED_BOTH.has(templateKey)) {
    return { inApp: true, email: true, lockInApp: true, lockEmail: true };
  }
  if (BILLING_BOTH_DEFAULT.has(templateKey) || LIFECYCLE_BOTH_DEFAULT.has(templateKey)) {
    return { inApp: true, email: true, lockInApp: false, lockEmail: false };
  }
  if (EMAIL_DEFAULT.has(templateKey)) {
    return { inApp: false, email: true, lockInApp: false, lockEmail: false };
  }
  return { inApp: true, email: false, lockInApp: false, lockEmail: false };
}

export function clampChannelRule(templateKey: string, rule: ChannelFlags): ChannelFlags {
  const policy = channelPolicyFor(templateKey);
  return {
    inApp: policy.lockInApp ? policy.inApp : rule.inApp,
    email: policy.lockEmail ? policy.email : rule.email,
  };
}

export function resolveEffectiveChannels(
  templateKey: string,
  requested: Array<'in-app' | 'email'>,
  stored?: ChannelFlags,
): Array<'in-app' | 'email'> {
  const policy = channelPolicyFor(templateKey);
  const rule = stored ? clampChannelRule(templateKey, stored) : { inApp: policy.inApp, email: policy.email };
  const fromRequest = requested.filter((c) => (c === 'in-app' ? rule.inApp : rule.email));
  const next = new Set(fromRequest);
  if (policy.lockEmail && policy.email) next.add('email');
  if (policy.lockInApp && policy.inApp) next.add('in-app');
  if (policy.lockInApp && !policy.inApp) next.delete('in-app');
  if (policy.lockEmail && !policy.email) next.delete('email');
  return (['in-app', 'email'] as const).filter((c) => next.has(c));
}

export function defaultChannelSeed(keys: string[]): Array<{ templateKey: string; inApp: boolean; email: boolean }> {
  return keys.map((templateKey) => {
    const policy = channelPolicyFor(templateKey);
    return { templateKey, inApp: policy.inApp, email: policy.email };
  });
}
