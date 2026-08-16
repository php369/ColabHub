import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiMutation } from '../../hooks/api/useApiQuery';
import { useForceLightMode } from '../../hooks/useForceLightMode';
import { TurnstileWidget } from '../../components/common/TurnstileWidget';

/**
 * M2: the self-serve tier-selection landing page — replaces "an admin must
 * generate a link before any lead can do anything" (MONETIZATION_PLAN.md
 * M2 objective). Picking a tier here calls POST /institutes/onboarding/start,
 * which mints a fresh Institute row + enrollment token with no admin
 * involvement, then hands off into the existing token-scoped wizard at
 * /institute-onboarding/:token — everything past this screen is the same
 * flow an admin-generated link already used.
 *
 * MD5 pricing: Standard is a fixed, self-serve price; Institution is
 * custom-priced (no self-serve price shown), tagged "Popular".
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

export function InstituteEnrollLandingPage() {
  useForceLightMode(true);
  const navigate = useNavigate();
  // M6: the landing page's pricing-section CTAs preselect a tier via ?tier= so a visitor who
  // already picked one there doesn't have to choose it again here.
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<Tier | null>(() => {
    const requested = searchParams.get('tier');
    return isTier(requested) ? requested : null;
  });
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
  const [isStarting, setIsStarting] = useState(false);

  const startMutation = useApiMutation<{ token: string }, { tier: Tier; turnstileToken?: string }>(
    (payload) => api.post('/institutes/onboarding/start', payload),
    {
      onSuccess: (data) => navigate(`/institute-onboarding/${data.token}`),
    }
  );

  const handleStart = async () => {
    if (!selected) return;
    setIsStarting(true);
    try {
      await startMutation.mutateAsync({ tier: selected, turnstileToken });
    } catch {
      toast.error("Couldn't start your enrollment — try again in a moment.");
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] px-4 py-14 sm:py-20">
      <div className="mx-auto max-w-3xl">
        <div className="mb-3 flex items-center justify-center gap-2.5">
          <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-7 w-7 object-contain" />
          <span className="font-brand text-lg font-bold tracking-tight text-[#2E2A26]">ColabHub</span>
        </div>
        <div className="text-center">
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-[#2E2A26] sm:text-3xl">Bring your institution onto ColabHub</h1>
          <p className="mt-2 text-[14px] font-medium text-[#7A736A]">Pick the plan that fits your scale — you'll be set up in minutes.</p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {TIERS.map((tier) => {
            const isSelected = selected === tier.id;
            return (
              <motion.button
                key={tier.id}
                type="button"
                onClick={() => setSelected(tier.id)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className={`relative rounded-2xl border p-6 text-left transition-colors ${
                  isSelected ? 'border-[#B85C38] bg-[#FFF8F2] shadow-[0_12px_28px_-16px_rgba(184,92,56,0.4)]' : 'border-[#E7E0D4] bg-[#FFFDF9] hover:border-[#C9BFAF]'
                }`}
              >
                {tier.popular && (
                  <span className="absolute -top-2.5 right-5 flex items-center gap-1 rounded-full bg-[#B85C38] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-white">
                    <Sparkles className="h-3 w-3" /> Popular
                  </span>
                )}
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-lg font-bold text-[#2E2A26]">{tier.name}</h2>
                  {isSelected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#B85C38] text-white">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <p className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-heading text-2xl font-extrabold text-[#2E2A26]">{tier.price}</span>
                  <span className="text-[12.5px] font-medium text-[#7A736A]">{tier.priceNote}</span>
                </p>
                <p className="mt-1 text-[12.5px] font-semibold text-[#B85C38]">{tier.seatNote}</p>
                <ul className="mt-4 space-y-1.5">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-[12.5px] text-[#7A736A]">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-[#B85C38]" />
                      {f}
                    </li>
                  ))}
                </ul>
              </motion.button>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col items-center gap-4">
          <TurnstileWidget onVerify={setTurnstileToken} />
          <button
            type="button"
            onClick={handleStart}
            disabled={!selected || isStarting}
            className="group flex h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-50"
          >
            {isStarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>}
          </button>
          {selected === 'institution' && (
            <p className="max-w-sm text-center text-[12px] text-[#A8A094]">
              No payment yet — submit your details and we'll price your plan before anything is charged.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
