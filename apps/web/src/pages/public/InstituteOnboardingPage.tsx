import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { Wordmark } from '../../components/common/Wordmark';
import { InstituteOnboardingWizard } from './instituteOnboarding/InstituteOnboardingWizard';
import { InstituteOnboardingSkeleton } from './instituteOnboarding/InstituteOnboardingSkeleton';
import { InstituteOnboardingCheckout } from './instituteOnboarding/InstituteOnboardingCheckout';
import { EnrollmentSubmitted } from './instituteOnboarding/illustrations';
import { DnsVerificationChallenge } from './instituteOnboarding/DnsVerificationChallenge';
import { funnelCtaPrimary } from '../../utils/funnelTheme';

interface OnboardingState {
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  submitted: boolean;
  // Global-admin master switch. Only acted on for a not-yet-submitted row — one that already
  // submitted or paid is past the funnel gate and finishes normally.
  onboardingPaused?: boolean;
  name?: string;
  rejectionReason?: string;
  mobileVerificationEnabled: boolean;
  // G14/GD12: only meaningful once submitted — the challenge has no domains
  // to show before then, and the wizard itself never renders this.
  requireDnsVerification: boolean;
  dnsVerificationTxtHost: string;
  dnsVerificationToken?: string;
  dnsVerificationStatus: { domain: string; verified: boolean; verifiedAt?: string }[];
  // M2: tier-aware branching + payment/DNS state machine.
  requestedTier?: 'standard' | 'institution';
  plan?: 'standard' | 'institution';
  accessState?: 'frozen-pending-dns' | 'active' | 'overdue' | 'suspended-non-payment';
  billingStatus?: string;
  adminSetPriceRupees?: number;
  standardTierMonthlyPriceRupees: number;
  pointOfContactEmailVerified: boolean;
  pointOfContactEmail?: string;
  pointOfContactPhone?: string;
  pointOfContactName?: string;
  billToUniversity?: boolean;
  legalName?: string;
  gstin?: string;
  billingAddress?: { line1: string; line2?: string; city: string; district?: string; state: string; pin: string; country?: string };
  payerAddress?: { line1: string; line2?: string; city: string; district?: string; state: string; pin: string; country?: string };
  seatLimit?: number;
  expectedStudentCount?: { min: number; max: number };
}

function TerminalShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="w-full max-w-md rounded-2xl border border-[#E7E0D4] bg-[#FFFDF9] p-8 text-center shadow-sm"
      >
        <Wordmark className="mb-5 justify-center" />
        {children}
      </motion.div>
    </div>
  );
}

export function InstituteOnboardingPage() {
  const { token } = useParams<{ token: string }>();

  const stateQuery = useApiQuery<OnboardingState>(
    ['institute-onboarding', token],
    () => api.get(`/institutes/onboarding/${token}`)
  );

  if (stateQuery.isLoading) {
    return <InstituteOnboardingSkeleton variant="resolving" />;
  }

  if (stateQuery.isError) {
    return (
      <TerminalShell>
        <XCircle className="mx-auto mb-3 h-10 w-10 text-[#BE4D3A]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">This link is invalid or has expired</h2>
        <p className="mt-1 text-sm text-[#7A736A]">Contact the platform admin for a fresh enrollment link.</p>
      </TerminalShell>
    );
  }

  const state = stateQuery.data!;

  if (state.status === 'rejected') {
    return (
      <TerminalShell>
        <XCircle className="mx-auto mb-3 h-10 w-10 text-[#BE4D3A]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">This enrollment request was not approved</h2>
        {state.rejectionReason && <p className="mt-1 text-sm text-[#7A736A]">{state.rejectionReason}</p>}
      </TerminalShell>
    );
  }

  // Legacy, pre-M2 admin-generated-link path only (requestedTier unset): submit -> DNS check ->
  // admin approves, no payment step at all. Every self-serve row also carries
  // requireDnsVerification=true (set unconditionally at /onboarding/start), so without the
  // `!state.requestedTier` guard this clause fired the instant a Standard-tier submit succeeded —
  // pre-empting the payment screen below with the DNS challenge before any payment had happened,
  // since accessState only ever becomes 'frozen-pending-dns' from a real captured payment.
  const isLegacyPrePaymentDnsGate = !state.requestedTier && state.requireDnsVerification && state.submitted && state.status === 'pending';
  if (isLegacyPrePaymentDnsGate) {
    return (
      <DnsVerificationChallenge
        token={token!}
        name={state.name}
        txtHost={state.dnsVerificationTxtHost}
        dnsToken={state.dnsVerificationToken}
        initialStatus={state.dnsVerificationStatus}
      />
    );
  }

  // M2/M3.2/MD15: a paid self-serve institute is frozen-pending-dns the instant the webhook
  // lands — DNS verification for this path now happens inside the authenticated dashboard
  // (the VerifyDomainPage, the only nav item of the frozen shell in AppLayout.tsx), not on
  // this public, unauthenticated token page, so the POC signs in first. This is a deliberate
  // deviation from MONETIZATION_PLAN.md's original MD3 mechanics (public-page DNS challenge)
  // — see MONETIZATION_STATUS.md M3.2.
  if (state.accessState === 'frozen-pending-dns') {
    return (
      <TerminalShell>
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">Payment received</h2>
        <p className="mt-1 text-sm text-[#7A736A]">
          Sign in to finish setting up {state.name ?? 'your institute'} — you'll verify domain ownership from your
          dashboard.
        </p>
        <a
          href="/login"
          className={funnelCtaPrimary('mt-5 h-11 w-full text-sm')}
        >
          Sign in to continue
        </a>
      </TerminalShell>
    );
  }

  if (state.status === 'active' || state.status === 'approved') {
    return (
      <TerminalShell>
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">{state.name} is already set up</h2>
        <p className="mt-1 text-sm text-[#7A736A]">Your institute has been approved — head to the login page.</p>
      </TerminalShell>
    );
  }

  if (state.submitted) {
    // M2: Standard tier pays right after submit; Institution tier pays once the platform owner
    // has set a price (adminSetPriceRupees) — both funnel into the same checkout surface.
    const readyToPay = !state.accessState && (
      state.requestedTier === 'standard'
        ? true
        : state.requestedTier === 'institution' && state.adminSetPriceRupees !== undefined
    );
    if (readyToPay) {
      return (
        <InstituteOnboardingCheckout
          token={token!}
          name={state.name}
          tier={state.requestedTier}
          contactEmail={state.pointOfContactEmail}
          contactPhone={state.pointOfContactPhone}
          contactName={state.pointOfContactName}
          amountRupees={state.requestedTier === 'standard' ? state.standardTierMonthlyPriceRupees : state.adminSetPriceRupees!}
          seatLimit={state.seatLimit}
          expectedStudentCount={state.expectedStudentCount}
          billing={{
            billToUniversity: state.billToUniversity,
            legalName: state.legalName,
            gstin: state.gstin,
            billingAddress: state.billingAddress,
            payerAddress: state.payerAddress,
          }}
          onPaid={() => stateQuery.refetch()}
        />
      );
    }

    return (
      <TerminalShell>
        <EnrollmentSubmitted className="mx-auto mb-2 w-full max-w-[220px]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">Thanks — your request is in review</h2>
        <p className="mt-1 text-sm text-[#7A736A]">
          {state.requestedTier === 'institution'
            ? "We're pricing your plan — you'll get a payment link by email once it's ready."
            : 'An admin will approve or follow up soon.'}
        </p>
      </TerminalShell>
    );
  }

  // Master switch is off and this row hasn't been submitted yet — there's nothing to proceed to.
  // (A submitted or paid row returned above and is unaffected.)
  if (state.onboardingPaused) {
    return (
      <TerminalShell>
        <XCircle className="mx-auto mb-3 h-10 w-10 text-[#BE4D3A]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">New sign-ups are paused</h2>
        <p className="mt-1 text-sm text-[#7A736A]">
          We&apos;re not taking new institutions onto ColabHub right now. This link will still work once it reopens —
          check back soon.
        </p>
      </TerminalShell>
    );
  }

  return (
    <InstituteOnboardingWizardGate
      token={token!}
      name={state.name}
      tier={state.requestedTier}
      mobileVerificationEnabled={state.mobileVerificationEnabled}
      onSubmitted={() => stateQuery.refetch()}
    />
  );
}

/**
 * Shows a brief transitional spinner after submit, then hands off to the
 * parent query's own refetch — once that resolves with `submitted: true`
 * (and, when the link requires it, the DNS challenge data), the parent
 * stops rendering this gate at all in favor of its own `submitted` branch
 * above. This is what lets that branch show the DNS challenge instead of a
 * static "thanks" screen without the wizard needing to know anything about it.
 */
function InstituteOnboardingWizardGate({ token, name, tier, mobileVerificationEnabled, onSubmitted }: { token: string; name?: string; tier?: 'standard' | 'institution'; mobileVerificationEnabled: boolean; onSubmitted: () => void }) {
  const [transitioning, setTransitioning] = useState(false);

  if (transitioning) {
    return (
      <TerminalShell>
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#7A736A]" />
      </TerminalShell>
    );
  }

  return (
    <InstituteOnboardingWizard
      token={token}
      prefillName={name}
      tier={tier}
      mobileVerificationEnabled={mobileVerificationEnabled}
      onSubmitted={() => { setTransitioning(true); onSubmitted(); }}
    />
  );
}
