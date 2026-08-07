import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useForceLightMode } from '../../hooks/useForceLightMode';
import { InstituteOnboardingWizard } from './instituteOnboarding/InstituteOnboardingWizard';
import { InstituteOnboardingSkeleton } from './instituteOnboarding/InstituteOnboardingSkeleton';
import { EnrollmentSubmitted } from './instituteOnboarding/illustrations';

interface OnboardingState {
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  submitted: boolean;
  name?: string;
  rejectionReason?: string;
  mobileVerificationEnabled: boolean;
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
    />
  );
}

/** Owns the "just submitted" transition locally so the wizard doesn't need to
 * know about the parent query's refetch timing. */
function InstituteOnboardingWizardGate({ token, name, mobileVerificationEnabled }: { token: string; name?: string; mobileVerificationEnabled: boolean }) {
  const [justSubmitted, setJustSubmitted] = useState(false);

  if (justSubmitted) {
    return (
      <TerminalShell>
        <EnrollmentSubmitted className="mx-auto mb-2 w-full max-w-[220px]" />
        <h2 className="font-heading text-lg font-bold text-[#2E2A26]">Thanks — your request is in review</h2>
        <p className="mt-1 text-sm text-[#7A736A]">An admin will approve or follow up soon.</p>
      </TerminalShell>
    );
  }

  return (
    <InstituteOnboardingWizard
      token={token}
      prefillName={name}
      mobileVerificationEnabled={mobileVerificationEnabled}
      onSubmitted={() => setJustSubmitted(true)}
    />
  );
}

