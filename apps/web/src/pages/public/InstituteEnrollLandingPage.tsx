import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiMutation, useApiQuery } from '../../hooks/api/useApiQuery';
import { queryKeys } from '../../lib/queryKeys';
import { TurnstileWidget } from '../../components/common/TurnstileWidget';
import { Wordmark } from '../../components/common/Wordmark';
import { InstituteOnboardingSkeleton } from './instituteOnboarding/InstituteOnboardingSkeleton';
import { FUNNEL_INK } from '../../utils/funnelTheme';

/**
 * M2/M6: the self-serve enrollment entry point. A tier arriving via `?tier=` (the landing
 * page's pricing-card CTA, MONETIZATION_PLAN.md M6) means the visitor already chose a plan —
 * this page must not make them choose again. It runs Turnstile (GD11 — the row-creation write
 * below is now public, unlike the old admin-only flow) and fires POST /institutes/onboarding/start
 * the instant both a selection and a Turnstile pass exist, with no button to click for the
 * preselected path, landing straight in the wizard. The two-tier picker only ever renders for
 * a bare, un-preselected visit to /enroll (e.g. a bookmarked link) — picking there is the first
 * and only selection, not a repeat of one already made.
 */

type Tier = 'standard' | 'institution';

const TIERS: Array<{
  id: Tier;
  name: string;
  price: string;
  priceNote: string;
  seatNote: string;
  popular?: boolean;
  features: string[];
}> = [
  {
    id: 'standard',
    name: 'Standard',
    price: '₹40,000',
    priceNote: '/month + GST',
    seatNote: 'Up to 3,000 seats',
    features: ['Self-serve setup', 'Recurring billing, no manual invoicing', 'Full portal — term plans, eligibility, control panel'],
  },
  {
    id: 'institution',
    name: 'Institution',
    price: 'Custom',
    priceNote: 'priced for your scale',
    seatNote: 'More than 3,000 seats',
    popular: true,
    features: ['Everything in Standard', 'Pricing tailored to your institution', 'A real person prices your deal before you pay'],
  },
];

function isTier(value: string | null): value is Tier {
  return value === 'standard' || value === 'institution';
}

/**
 * Shown at every funnel entry point (`/enroll`, `/enroll?tier=…`) while the global-admin's
 * onboarding master switch is off. Deliberately a real terminal state, not a spinner — the
 * status read has resolved, there is simply nothing to proceed to right now.
 */
function OnboardingPausedNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-14" style={{ background: FUNNEL_INK.bg }}>
      <div
        className="w-full max-w-md rounded-lg border p-8 text-center"
        style={{ borderColor: FUNNEL_INK.border, background: FUNNEL_INK.surface }}
      >
        <div className="mb-5 flex justify-center">
          <Wordmark />
        </div>
        <h1 className="font-heading text-xl font-bold tracking-tight" style={{ color: FUNNEL_INK.charcoal }}>
          New sign-ups are paused
        </h1>
        <p className="mt-2 text-[13.5px] font-medium leading-relaxed" style={{ color: FUNNEL_INK.sub }}>
          We&apos;re not taking new institutions onto ColabHub right now. Please check back soon — nothing
          already in progress is affected.
        </p>
        <a
          href="/"
          className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-bold"
          style={{ color: FUNNEL_INK.terra }}
        >
          Back to home <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

// Same env var TurnstileWidget itself reads — checked directly here so this page can tell
// "not configured, onVerify will never fire" apart from "configured but taking a moment",
// which need different fallbacks (fire immediately vs. keep waiting).
const TURNSTILE_CONFIGURED = !!(import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined);
const STUCK_AFTER_MS = 8000;

export function InstituteEnrollLandingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselected = isTier(searchParams.get('tier')) ? (searchParams.get('tier') as Tier) : null;

  // Global-admin master switch (GET /public/onboarding-status). Fail-safe: while the status is
  // still loading OR the request failed, `onboardingEnabled` is treated as true so a slow/broken
  // status read never strands a legitimate visitor — but the auto-start effect below also waits
  // for `!statusQuery.isLoading`, so a genuine "paused" result is seen before /start can fire.
  const statusQuery = useApiQuery<{ enabled: boolean }>(
    queryKeys.publicData.onboardingStatus(),
    () => api.get('/public/onboarding-status'),
  );
  const onboardingEnabled = statusQuery.data?.enabled ?? true;
  const onboardingPaused = statusQuery.isSuccess && !statusQuery.data.enabled;

  const [selected, setSelected] = useState<Tier | null>(preselected);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0);
  const [stuck, setStuck] = useState(false);
  const startedRef = useRef(false);

  // Warm the onboarding route chunk while Turnstile runs so navigation to the token URL
  // does not flash a second Suspense fallback.
  useEffect(() => {
    void import('./InstituteOnboardingPage');
  }, []);

  const startMutation = useApiMutation<{ token: string }, { tier: Tier; turnstileToken?: string }>(
    // Turnstile tokens are single-use — retries: 0 so a transient server error never resends
    // this exact body (the generic client auto-retries 5xx by default, which here would
    // resubmit an already-consumed token and get rejected as a *different* failure).
    (payload) => api.post('/institutes/onboarding/start', payload, undefined, 0),
    {
      onSuccess: (data) => navigate(`/institute-onboarding/${data.token}`, { replace: true }),
      onError: () => {
        startedRef.current = false;
        // The token that just failed is spent either way — clear it and force the widget to
        // fetch a fresh challenge, rather than the effect below immediately re-firing with the
        // same dead token in a tight loop.
        setTurnstileToken(undefined);
        setTurnstileWidgetKey((k) => k + 1);
      },
    }
  );

  // The single place /start actually fires: as soon as a tier is selected (preselected via
  // query param, or picked from the fallback grid) and either Turnstile has actually passed,
  // or it's clearly not configured in this environment (onVerify would never fire at all) —
  // never fires on a bare timeout while Turnstile is configured but just slow, which would
  // send a token-less request a real verifier rejects outright.
  useEffect(() => {
    if (!selected || startedRef.current) return;
    // Wait for the master-switch read to resolve, and never start when it came back paused —
    // otherwise a `?tier=` deep link fires /start on first render, before the status is known.
    if (statusQuery.isLoading || !onboardingEnabled) return;
    if (turnstileToken || !TURNSTILE_CONFIGURED) {
      startedRef.current = true;
      startMutation.mutate({ tier: selected, turnstileToken });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, turnstileToken, statusQuery.isLoading, onboardingEnabled]);

  // Only meaningful when Turnstile IS configured and genuinely hasn't resolved (network
  // blocked, ad-blocker, script failure) — surfaces a way out instead of a silent hang.
  useEffect(() => {
    if (!selected || !TURNSTILE_CONFIGURED || turnstileToken) return;
    const timer = setTimeout(() => setStuck(true), STUCK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [selected, turnstileToken]);

  // Master switch is off — every funnel entry point (picker and `?tier=` deep link alike) lands
  // here instead of a spinner that would never resolve.
  if (onboardingPaused) {
    return <OnboardingPausedNotice />;
  }

  if (preselected) {
    return (
      <InstituteOnboardingSkeleton
        variant="enroll"
        statusMessage={`Setting up your ${preselected === 'standard' ? 'Standard' : 'Institution'} plan enrollment…`}
        statusHint={
          stuck
            ? 'Taking longer than expected — check your connection or disable content blockers, then refresh.'
            : 'This only takes a moment.'
        }
        statusSlot={
          <TurnstileWidget key={turnstileWidgetKey} onVerify={setTurnstileToken} />
        }
      />
    );
  }

  return (
    <div className="min-h-screen px-4 py-14 sm:py-20" style={{ background: FUNNEL_INK.bg }}>
      <div className="mx-auto max-w-3xl">
        <div className="mb-3 flex items-center justify-center">
          <Wordmark />
        </div>
        <div className="text-center">
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl" style={{ color: FUNNEL_INK.charcoal }}>Bring your institution onto ColabHub</h1>
          <p className="mt-2 text-[14px] font-medium" style={{ color: FUNNEL_INK.sub }}>Pick the plan that fits your scale — you'll be set up in minutes.</p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {TIERS.map((tier) => {
            const isSelected = selected === tier.id;
            return (
              <motion.button
                key={tier.id}
                type="button"
                onClick={() => setSelected(tier.id)}
                disabled={startMutation.isPending || !onboardingEnabled}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="relative rounded-lg border p-6 text-left transition-colors disabled:opacity-60"
                style={
                  isSelected
                    ? { borderColor: FUNNEL_INK.terra, background: FUNNEL_INK.creamText, boxShadow: '0 12px 28px -16px rgba(184,92,56,0.4)' }
                    : { borderColor: FUNNEL_INK.border, background: FUNNEL_INK.surface }
                }
              >
                {tier.popular && (
                  <span
                    className="absolute -top-2.5 right-5 flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-white"
                    style={{ background: FUNNEL_INK.terra }}
                  >
                    <Sparkles className="h-3 w-3" /> Institution-wide
                  </span>
                )}
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-lg font-bold" style={{ color: FUNNEL_INK.charcoal }}>{tier.name}</h2>
                  {isSelected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full text-white" style={{ background: FUNNEL_INK.terra }}>
                      {startMutation.isPending ? (
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                    </span>
                  )}
                </div>
                <p className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-heading text-2xl font-bold" style={{ color: FUNNEL_INK.charcoal }}>{tier.price}</span>
                  <span className="text-[12.5px] font-medium" style={{ color: FUNNEL_INK.sub }}>{tier.priceNote}</span>
                </p>
                <p className="mt-1 text-[12.5px] font-semibold" style={{ color: FUNNEL_INK.terra }}>{tier.seatNote}</p>
                <ul className="mt-4 space-y-1.5">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-[12.5px]" style={{ color: FUNNEL_INK.sub }}>
                      <Check className="mt-0.5 h-3 w-3 shrink-0" style={{ color: FUNNEL_INK.terra }} />
                      {f}
                    </li>
                  ))}
                </ul>
                <span className="mt-4 flex items-center gap-1 text-[12.5px] font-bold" style={{ color: FUNNEL_INK.terra }}>
                  Select {tier.name} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </motion.button>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col items-center gap-3">
          <TurnstileWidget key={turnstileWidgetKey} onVerify={setTurnstileToken} />
          {selected && stuck && (
            <p className="max-w-sm text-center text-[12px]" style={{ color: FUNNEL_INK.error }}>
              Taking longer than expected — check your connection or disable content blockers, then refresh.
            </p>
          )}
          {selected === 'institution' && !stuck && (
            <p className="max-w-sm text-center text-[12px]" style={{ color: FUNNEL_INK.faint }}>
              No payment yet — submit your details and we'll price your plan before anything is charged.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
