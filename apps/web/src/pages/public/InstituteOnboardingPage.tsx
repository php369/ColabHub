import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useForceLightMode } from '../../hooks/useForceLightMode';
import { InstituteOnboardingWizard } from './instituteOnboarding/InstituteOnboardingWizard';
import { InstituteOnboardingSkeleton } from './instituteOnboarding/InstituteOnboardingSkeleton';
import { EnrollmentSubmitted } from './instituteOnboarding/illustrations';
import { DnsVerificationChallenge } from './instituteOnboarding/DnsVerificationChallenge';

interface OnboardingState {
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  submitted: boolean;
  name?: string;
  rejectionReason?: string;
  mobileVerificationEnabled: boolean;
  // G14/GD12: only meaningful once submitted — the challenge has no domains
  // to show before then, and the wizard itself never renders this.
  requireDnsVerification: boolean;
  dnsVerificationTxtHost: string;
  dnsVerificationToken?: string;
  dnsVerificationStatus: { domain: string; verified: boolean; verifiedAt?: string }[];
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
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-7 w-7 object-contain" />
          <span className="font-geist text-lg font-bold tracking-tight text-[#2E2A26]">ColabHub</span>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

export function InstituteOnboardingPage() {
  const { token } = useParams<{ token: string }>();
  useForceLightMode(true);

  const stateQuery = useApiQuery<OnboardingState>(
    ['institute-onboarding', token],
    () => api.get(`/institutes/onboarding/${token}`)
  );

  if (stateQuery.isLoading) {
    return <InstituteOnboardingSkeleton />;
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
    // GD12: the DNS challenge only has domains to show once the form is
    // submitted — it's the outer state machine's job, not the wizard's.
    if (state.requireDnsVerification) {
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
    return (
      <TerminalShell>
        <EnrollmentSubmitted className="mx-auto mb-2 w-full max-w-[220px]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">Thanks — your request is in review</h2>
        <p className="mt-1 text-sm text-[#7A736A]">An admin will approve or follow up soon.</p>
      </TerminalShell>
    );
  }

  return (
    <InstituteOnboardingWizardGate
      token={token!}
      name={state.name}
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
function InstituteOnboardingWizardGate({ token, name, mobileVerificationEnabled, onSubmitted }: { token: string; name?: string; mobileVerificationEnabled: boolean; onSubmitted: () => void }) {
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
      mobileVerificationEnabled={mobileVerificationEnabled}
      onSubmitted={() => { setTransitioning(true); onSubmitted(); }}
    />
  );
}

