import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, Building2, Info, Loader2, Mail, Phone, ShieldAlert, ShieldCheck, User } from 'lucide-react';
import { api } from '../../../utils/api';
import { useApiMutation } from '../../../hooks/api/useApiQuery';
import { TurnstileWidget } from '../../../components/common/TurnstileWidget';
import { Wordmark } from '../../../components/common/Wordmark';
import { FieldError, FloatingInput, GroupLabel } from '../../../components/modals/onboarding/fields';
import { ContextBand } from '../../../components/modals/onboarding/illustrations';
import { EnrollmentHero } from './illustrations';
import { TimezoneCombobox } from './TimezoneCombobox';
import { CountryCodeCombobox } from './CountryCodeCombobox';
import { MaskBuilderField } from './MaskBuilderField';
import { PocOtpVerificationPanel } from './PocOtpVerificationPanel';
import { buildIdFormatPattern } from '../../../utils/idFormatMask';
import { DOMAIN_REGEX, EMAIL_REGEX, matchesAnyDomain } from '../../../utils/emailValidation';
import { PUBLIC_EMAIL_PROVIDER_DOMAINS } from '../../../utils/publicEmailProviders';
import { WEBSITE_REGEX } from '../../../utils/urlValidation';
import { cn } from '../../../lib/utils';
import { INSTITUTION_SEAT_MAX, INSTITUTION_SEAT_MIN, STANDARD_SEAT_CAP } from '../../../utils/pricing';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../../components/ui/tooltip';

type StepId = 'welcome' | 'basics' | 'contact' | 'idFormats' | 'billing' | 'review';
type WizardTier = 'standard' | 'institution' | undefined;

interface WizardForm {
  name: string;
  shortName: string;
  website: string;
  timezone: string;
  emailDomains: string;
  mobileCountryCode: string;
  seatsRequired: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  studentMask: string;
  studentExample: string;
  facultyMask: string;
  facultyExample: string;
  billToUniversity: 'university' | 'individual' | '';
  legalName: string;
  gstin: string;
  billingLine1: string;
  billingLine2: string;
  billingCity: string;
  billingState: string;
  billingPin: string;
  billingCountry: string;
  payerLine1: string;
  payerLine2: string;
  payerCity: string;
  payerState: string;
  payerPin: string;
  payerCountry: string;
}

const EMPTY_FORM: WizardForm = {
  name: '', shortName: '', website: '', timezone: 'Asia/Kolkata', emailDomains: '',
  mobileCountryCode: '',
  seatsRequired: '',
  contactName: '', contactEmail: '', contactPhone: '',
  studentMask: '', studentExample: '', facultyMask: '', facultyExample: '',
  billToUniversity: '', legalName: '', gstin: '',
  billingLine1: '', billingLine2: '', billingCity: '', billingState: '', billingPin: '', billingCountry: 'India',
  payerLine1: '', payerLine2: '', payerCity: '', payerState: '', payerPin: '', payerCountry: 'India',
};

function parseSeatsRequired(raw: string): { n?: number; error?: string } {
  const digits = raw.trim();
  if (!digits) return { error: 'Enter how many seats you need' };
  if (!/^\d+$/.test(digits)) return { error: 'Enter a whole number, with no decimals or commas' };
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || n < 1) return { error: 'Enter a valid seat count' };
  if (n < INSTITUTION_SEAT_MIN) {
    return {
      error: `Institution is for more than ${STANDARD_SEAT_CAP.toLocaleString('en-IN')} seats. Choose Standard for up to ${STANDARD_SEAT_CAP.toLocaleString('en-IN')}.`,
    };
  }
  if (n > INSTITUTION_SEAT_MAX) {
    return { error: `Enter at most ${INSTITUTION_SEAT_MAX.toLocaleString('en-IN')} seats` };
  }
  return { n };
}

const stepSpring = { type: 'spring' as const, stiffness: 420, damping: 38 };

interface InstituteOnboardingWizardProps {
  token: string;
  prefillName?: string;
  tier: WizardTier;
  mobileVerificationEnabled: boolean;
  onSubmitted: () => void;
}

export function InstituteOnboardingWizard({ token, prefillName, tier, mobileVerificationEnabled, onSubmitted }: InstituteOnboardingWizardProps) {
  // Standard: no seat field (cap is stamped server-side). Institution: a single
  // all-roles "seats required" figure that becomes seatLimit.
  const isStandard = tier === 'standard';
  const isInstitution = tier === 'institution';
  const STEPS: StepId[] = ['welcome', 'basics', 'contact', 'idFormats', 'billing', 'review'];
  const DATA_STEPS: StepId[] = ['basics', 'contact', 'idFormats', 'billing', 'review'];

  // The institution-name field always starts empty — the enrolling institution types its own
  // official name rather than inheriting whatever shorthand an admin typed at link-generation
  // time (and a self-serve row has no name to inherit at all). `prefillName`, when present, is
  // still shown as the welcome greeting below: that's the sanity check against a misdirected
  // link, which doesn't require seeding the field.
  const [form, setForm] = useState<WizardForm>(EMPTY_FORM);
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  // Errors are always derived live from `form` (see getBasicsErrors() etc.
  // below) rather than stored — that's what makes a fixed field's error
  // disappear immediately instead of lingering until the next step change.
  // `touched`/`attemptedSteps` control *visibility* only: a field's error is
  // shown once the user has blurred that field, or once they've tried to
  // leave the step it's on (so clicking "Continue" with several untouched
  // fields still surfaces all of them at once, as before).
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [attemptedSteps, setAttemptedSteps] = useState<Partial<Record<StepId, boolean>>>({});
  const touch = (field: string) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [phoneVerified, setPhoneVerified] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);

  const currentStep = STEPS[stepIndex];
  const set = <K extends keyof WizardForm>(key: K, value: WizardForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const domainsList = useMemo(
    () => form.emailDomains.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean),
    [form.emailDomains]
  );
  const contactEmailDomain = form.contactEmail.split('@')[1]?.toLowerCase();
  const contactEmailDomainMatches = !EMAIL_REGEX.test(form.contactEmail.trim()) || domainsList.length === 0
    ? null
    : matchesAnyDomain(contactEmailDomain ?? '', domainsList);

  const goToStep = (id: StepId, dir: number) => {
    setDirection(dir);
    setStepIndex(STEPS.indexOf(id));
  };

  const submitMutation = useApiMutation<{ status: string }, Record<string, unknown>>(
    (payload) => api.post(`/institutes/onboarding/${token}/submit`, payload),
    { onSuccess: () => onSubmitted() }
  );

  const getBasicsErrors = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Institution name is required';
    if (!form.shortName.trim()) e.shortName = 'Short name is required';
    if (!form.website.trim()) e.website = 'Website is required';
    else if (!WEBSITE_REGEX.test(form.website.trim())) e.website = 'Enter a full URL, e.g. https://university.edu';
    if (domainsList.length === 0) e.emailDomains = 'At least one email domain is required';
    else if (domainsList.some((d) => !DOMAIN_REGEX.test(d))) e.emailDomains = 'Enter valid domains, e.g. university.edu (comma-separated)';
    else if (domainsList.some((d) => matchesAnyDomain(d, PUBLIC_EMAIL_PROVIDER_DOMAINS))) e.emailDomains = "Enter your institution's own domain, not a public provider like Gmail or Yahoo";
    if (!form.timezone) e.timezone = 'Please select a timezone';
    if (!form.mobileCountryCode.trim()) e.mobileCountryCode = 'Country code is required';
    if (isInstitution) {
      const parsed = parseSeatsRequired(form.seatsRequired);
      if (parsed.error) e.seatsRequired = parsed.error;
    }
    return e;
  };

  const getContactErrors = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.contactName.trim()) e.contactName = 'Name is required';
    if (!form.contactEmail.trim()) e.contactEmail = 'Email is required';
    else if (!EMAIL_REGEX.test(form.contactEmail.trim())) e.contactEmail = 'Enter a valid email address';
    else if (contactEmailDomainMatches === false) e.contactEmail = `Must be on one of your email domains (${domainsList.join(', ')})`;
    if (!/^\d{10}$/.test(form.contactPhone)) e.contactPhone = 'Enter a 10-digit mobile number';
    return e;
  };

  const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

  const getIdFormatErrors = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.studentMask.trim()) e.studentMask = 'Required';
    if (!form.studentExample.trim()) e.studentExample = 'Required';
    else if (form.studentMask && !new RegExp(buildIdFormatPattern(form.studentMask)).test(form.studentExample)) e.studentExample = 'Doesn\'t match the format above';
    if (!form.facultyMask.trim()) e.facultyMask = 'Required';
    if (!form.facultyExample.trim()) e.facultyExample = 'Required';
    else if (form.facultyMask && !new RegExp(buildIdFormatPattern(form.facultyMask)).test(form.facultyExample)) e.facultyExample = 'Doesn\'t match the format above';
    return e;
  };

  // MD12: the reimbursement checkbox + its two conditional branches — mirrors the server's own
  // cross-field requiredness (institutes.ts submit route) so the error surfaces here first.
  const getBillingErrors = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.billToUniversity) { e.billToUniversity = 'Choose who this should be billed to'; return e; }
    if (form.billToUniversity === 'university') {
      if (!form.legalName.trim()) e.legalName = 'Required';
      if (!GSTIN_REGEX.test(form.gstin.trim())) e.gstin = 'Enter a valid 15-character GSTIN';
      if (!form.billingLine1.trim()) e.billingLine1 = 'Required';
      if (!form.billingCity.trim()) e.billingCity = 'Required';
      if (!form.billingState.trim()) e.billingState = 'Required';
      if (!form.billingPin.trim()) e.billingPin = 'Required';
      if (!form.billingCountry.trim()) e.billingCountry = 'Required';
    } else {
      if (!form.payerLine1.trim()) e.payerLine1 = 'Required';
      if (!form.payerCity.trim()) e.payerCity = 'Required';
      if (!form.payerState.trim()) e.payerState = 'Required';
      if (!form.payerPin.trim()) e.payerPin = 'Required';
      if (!form.payerCountry.trim()) e.payerCountry = 'Required';
    }
    return e;
  };

  const allErrors: Record<string, string> = { ...getBasicsErrors(), ...getContactErrors(), ...getIdFormatErrors(), ...getBillingErrors() };
  const shown = (field: string): string | undefined =>
    (touched[field] || attemptedSteps[currentStep]) ? allErrors[field] : undefined;

  const handleNext = () => {
    if (currentStep === 'welcome') { goToStep('basics', 1); return; }
    if (currentStep === 'basics') {
      setAttemptedSteps((s) => ({ ...s, basics: true }));
      if (Object.keys(getBasicsErrors()).length > 0) return;
      goToStep('contact', 1);
      return;
    }
    if (currentStep === 'contact') {
      setAttemptedSteps((s) => ({ ...s, contact: true }));
      if (Object.keys(getContactErrors()).length > 0) return;
      if (mobileVerificationEnabled && !phoneVerified) return;
      if (!emailVerified) return;
      goToStep('idFormats', 1);
      return;
    }
    if (currentStep === 'idFormats') {
      setAttemptedSteps((s) => ({ ...s, idFormats: true }));
      if (Object.keys(getIdFormatErrors()).length > 0) return;
      goToStep('billing', 1);
      return;
    }
    if (currentStep === 'billing') {
      setAttemptedSteps((s) => ({ ...s, billing: true }));
      if (Object.keys(getBillingErrors()).length > 0) return;
      goToStep('review', 1);
    }
  };

  const handleBack = () => {
    if (stepIndex <= 0) return;
    goToStep(STEPS[stepIndex - 1], -1);
  };

  const handleSubmit = async () => {
    const basicsErrors = getBasicsErrors();
    const contactErrors = getContactErrors();
    const idFormatErrors = getIdFormatErrors();
    const billingErrors = getBillingErrors();
    setAttemptedSteps((s) => ({ ...s, basics: true, contact: true, idFormats: true, billing: true }));
    if (Object.keys(basicsErrors).length > 0) { toast.error('Please fix the institution details'); goToStep('basics', -1); return; }
    if (Object.keys(contactErrors).length > 0) { toast.error('Please fix the point-of-contact details'); goToStep('contact', -1); return; }
    if (mobileVerificationEnabled && !phoneVerified) { toast.error('Please verify the contact phone number'); goToStep('contact', -1); return; }
    if (!emailVerified) { toast.error('Please verify the contact email address'); goToStep('contact', -1); return; }
    if (Object.keys(idFormatErrors).length > 0) { toast.error('Please fix the ID formats'); goToStep('idFormats', -1); return; }
    if (Object.keys(billingErrors).length > 0) { toast.error('Please fix the billing details'); goToStep('billing', -1); return; }

    setIsSubmitting(true);
    try {
      await submitMutation.mutateAsync({
        name: form.name.trim(),
        shortName: form.shortName.trim(),
        website: form.website.trim(),
        emailDomains: domainsList,
        // Standard never sends a seat count. Institution sends the all-roles total.
        ...(isInstitution ? { seatLimit: parseSeatsRequired(form.seatsRequired).n } : {}),
        pointOfContact: {
          name: form.contactName.trim(),
          email: form.contactEmail.trim(),
          // Always E.164 — matches whatever the OTP-verify step wrote, so a
          // verified phone survives this submit (see institutes.ts's
          // "compare, don't overwrite" merge on pointOfContact).
          phone: `+91${form.contactPhone}`,
        },
        studentIdFormat: { mask: form.studentMask.trim(), example: form.studentExample.trim() },
        facultyIdFormat: { mask: form.facultyMask.trim(), example: form.facultyExample.trim() },
        timezone: form.timezone,
        mobileCountryCode: form.mobileCountryCode.trim(),
        // MD12: the reimbursement checkbox + its two conditional branches.
        billToUniversity: form.billToUniversity === 'university',
        ...(form.billToUniversity === 'university' ? {
          legalName: form.legalName.trim(),
          gstin: form.gstin.trim().toUpperCase(),
          billingAddress: {
            line1: form.billingLine1.trim(),
            line2: form.billingLine2.trim() || undefined,
            city: form.billingCity.trim(),
            state: form.billingState.trim(),
            pin: form.billingPin.trim(),
            country: form.billingCountry.trim(),
          },
        } : {
          payerAddress: {
            line1: form.payerLine1.trim(),
            line2: form.payerLine2.trim() || undefined,
            city: form.payerCity.trim(),
            state: form.payerState.trim(),
            pin: form.payerPin.trim(),
            country: form.payerCountry.trim(),
          },
        }),
        turnstileToken,
      });
    } catch {
      // useApiMutation already surfaced an error toast
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepMeta: Record<Exclude<StepId, 'welcome'>, { title: string; subtitle: string }> = {
    basics: { title: 'Tell us about your institution', subtitle: 'The basics — name, domains, and where you are.' },
    contact: { title: 'Who should we reach?', subtitle: 'The point of contact for this enrollment.' },
    idFormats: { title: 'Registration number formats', subtitle: 'How student and faculty IDs are structured.' },
    billing: { title: 'Billing details', subtitle: 'Who should the invoice be addressed to?' },
    review: { title: 'Ready to submit?', subtitle: 'One last look before it goes to review.' },
  };
  const stepNumber = DATA_STEPS.indexOf(currentStep) + 1;

  return (
    <div className="flex min-h-screen bg-[#FAF7F2]">
      <aside className="relative hidden w-[40%] min-w-[360px] max-w-[540px] shrink-0 flex-col justify-between overflow-hidden bg-[#1C3641] px-10 py-9 lg:flex xl:px-12">
        <Wordmark tone="inverse" />
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
          <EnrollmentHero className="mx-auto my-4 w-full max-w-[320px]" />
        </motion.div>
        <div>
          <div className="mb-3 h-[2px] w-8 rounded-full bg-[#B85C38]" />
          <p className="font-heading text-lg font-semibold leading-snug text-[#F3EDE2]">Bring your institution onto ColabHub.</p>
          <div className="mt-3 flex items-center gap-2">
            <p className="text-xs font-medium text-[#9FC1CB]/80">Institute enrollment</p>
            {/* M2/M6: the plan was already chosen on the pricing/enroll screen — this
                replaces re-confirming it as a decision, just keeps it visible. */}
            {tier && (
              <span className="rounded-full bg-[#B85C38]/20 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#F3EDE2]">
                {tier === 'standard' ? 'Standard plan' : 'Institution plan'}
              </span>
            )}
          </div>
        </div>
      </aside>

      <section className="relative flex min-w-0 flex-1 flex-col">
        <div className="shrink-0 lg:hidden">
          <ContextBand subtitle={tier ? `Institute enrollment · ${tier === 'standard' ? 'Standard plan' : 'Institution plan'}` : 'Institute enrollment'} />
        </div>

        <div className="relative z-10 -mt-7 flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[28px] bg-[#FFFDF9] shadow-[0_-16px_40px_-20px_rgba(28,54,65,0.45)] lg:mt-0 lg:rounded-none lg:shadow-none">
          <div className="flex min-h-0 flex-1 flex-col lg:items-center lg:justify-center lg:px-14">
            <div className="flex min-h-0 w-full flex-1 flex-col lg:h-[680px] lg:max-h-[calc(100dvh-5rem)] lg:max-w-[520px] lg:flex-none">
              {currentStep !== 'welcome' && (
                <div className="shrink-0 px-5 pb-4 pt-6 sm:px-8 lg:px-0 lg:pt-0">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 rounded-full bg-[#E3EDEF] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#3E6570]">
                      <Building2 className="h-3 w-3" /> Enrollment
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8A094]">Step {stepNumber} of {DATA_STEPS.length}</span>
                  </div>
                  <div className="mt-3.5 flex gap-1.5 lg:hidden">
                    {DATA_STEPS.map((s, i) => (
                      <div key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-[#EDE7DC]">
                        <motion.div className="h-full rounded-full bg-[#B85C38]" initial={false} animate={{ width: i < stepNumber ? '100%' : '0%' }} transition={{ type: 'spring', stiffness: 300, damping: 30 }} />
                      </div>
                    ))}
                  </div>
                  <h2 className="mt-5 font-heading text-[1.4rem] font-extrabold tracking-tight text-[#2E2A26] sm:text-2xl">{stepMeta[currentStep as Exclude<StepId, 'welcome'>].title}</h2>
                  <p className="mt-1 text-[13.5px] font-medium text-[#7A736A]">{stepMeta[currentStep as Exclude<StepId, 'welcome'>].subtitle}</p>
                </div>
              )}

              <div
                data-lenis-prevent
                className="min-h-0 flex-1 overflow-y-auto px-5 py-2 sm:px-8 lg:px-0 [scrollbar-color:#D8D2C6_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]"
              >
                <div className={cn('w-full', currentStep === 'welcome' && 'my-auto')}>
                  <AnimatePresence mode="wait" custom={direction}>
                    <motion.div
                      key={currentStep}
                      custom={direction}
                      initial={{ opacity: 0, x: direction > 0 ? 28 : -28 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: direction > 0 ? -28 : 28 }}
                      transition={{ x: stepSpring, opacity: { duration: 0.16 } }}
                    >
                      {currentStep === 'welcome' && (
                        <div className="space-y-6 py-8 text-center lg:hidden">
                          <EnrollmentHero className="mx-auto w-full max-w-[260px]" />
                          <div>
                            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-[#2E2A26]">{prefillName ? `Welcome, ${prefillName}` : 'Enroll your institution'}</h1>
                            <p className="mt-2 text-[13.5px] font-medium text-[#7A736A]">A few details and you're on your way to a ColabHub portal of your own.</p>
                          </div>
                        </div>
                      )}
                      {currentStep === 'welcome' && (
                        <div className="hidden space-y-4 lg:block">
                          <h1 className="font-heading text-3xl font-extrabold tracking-tight text-[#2E2A26]">{prefillName ? `Welcome, ${prefillName}` : 'Enroll your institution'}</h1>
                          <p className="text-[15px] font-medium text-[#7A736A]">A few details about your institution, its point of contact, and how student/faculty IDs look — and you're on your way to a ColabHub portal of your own.</p>
                        </div>
                      )}

                      {currentStep === 'basics' && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-2 gap-3">
                            <FloatingInput label="Institution name" value={form.name} onChange={(e) => set('name', e.target.value)} onBlur={() => touch('name')} error={shown('name')} autoFocus />
                            <FloatingInput label="Short name" value={form.shortName} onChange={(e) => set('shortName', e.target.value)} onBlur={() => touch('shortName')} error={shown('shortName')} />
                          </div>
                          <FloatingInput label="Website (https://...)" value={form.website} onChange={(e) => set('website', e.target.value)} onBlur={() => touch('website')} error={shown('website')} />
                          <TimezoneCombobox label="Timezone" value={form.timezone} onChange={(v) => { set('timezone', v); touch('timezone'); }} onBlur={() => touch('timezone')} error={shown('timezone')} />
                          <div>
                            <FloatingInput label="Email domain(s)" value={form.emailDomains} onChange={(e) => set('emailDomains', e.target.value)} onBlur={() => touch('emailDomains')} error={shown('emailDomains')} />
                            <p className="mt-1 pl-1 text-[11px] text-[#A8A094]">Comma-separated — e.g. university.edu, cs.university.edu</p>
                          </div>
                          <CountryCodeCombobox label="SMS OTP country code" value={form.mobileCountryCode} onChange={(v) => { set('mobileCountryCode', v); touch('mobileCountryCode'); }} onBlur={() => touch('mobileCountryCode')} error={shown('mobileCountryCode')} />
                          {isInstitution && (
                            <div>
                              <div className="relative">
                                <FloatingInput
                                  label="Seats required"
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="off"
                                  className="pr-11"
                                  value={form.seatsRequired}
                                  onChange={(e) => set('seatsRequired', e.target.value.replace(/\D/g, '').slice(0, 7))}
                                  onBlur={() => touch('seatsRequired')}
                                  error={shown('seatsRequired')}
                                />
                                <TooltipProvider delayDuration={150}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button
                                        type="button"
                                        className="absolute right-3 top-7 z-10 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#A8A094] transition-colors hover:text-[#5B5449] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40"
                                        aria-label="What counts as a seat"
                                      >
                                        <Info className="h-4 w-4" />
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent
                                      side="top"
                                      className="max-w-[260px] border-0 bg-[#2E2A26] text-[12px] leading-relaxed text-[#FFF8F2] dark:bg-[#2E2A26] dark:text-[#FFF8F2]"
                                    >
                                      Total across every role — students, faculty, coordinators, and admins.
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              </div>
                              {!shown('seatsRequired') && (
                                <p className="mt-1 pl-1 text-[11px] text-[#A8A094]">
                                  Must be more than {STANDARD_SEAT_CAP.toLocaleString('en-IN')}. Standard covers up to that.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {currentStep === 'contact' && (
                        <div className="space-y-4">
                          <FloatingInput label="Point of contact name" value={form.contactName} onChange={(e) => set('contactName', e.target.value)} onBlur={() => touch('contactName')} error={shown('contactName')} autoFocus />
                          <div>
                            <FloatingInput
                              label="Email"
                              type="email"
                              value={form.contactEmail}
                              onChange={(e) => {
                                set('contactEmail', e.target.value);
                                setEmailVerified(false);
                              }}
                              onBlur={() => touch('contactEmail')}
                              error={shown('contactEmail')}
                            />
                            {!shown('contactEmail') && contactEmailDomainMatches === true && (
                              <p className="mt-1 pl-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><ShieldCheck className="h-3 w-3" /> Matches your email domain</p>
                            )}
                            {!shown('contactEmail') && contactEmailDomainMatches === false && (
                              <p className="mt-1 pl-1 flex items-center gap-1 text-[11px] font-semibold text-[#BE4D3A]"><ShieldAlert className="h-3 w-3" /> Doesn't match {domainsList.join(', ')}</p>
                            )}
                          </div>
                          <FloatingInput
                            label="Mobile number"
                            type="tel"
                            inputMode="numeric"
                            prefix="+91"
                            value={form.contactPhone}
                            onChange={(e) => {
                              set('contactPhone', e.target.value.replace(/\D/g, '').slice(0, 10));
                              setPhoneVerified(false);
                            }}
                            onBlur={() => touch('contactPhone')}
                            error={shown('contactPhone')}
                          />
                          {mobileVerificationEnabled && (
                            <PocOtpVerificationPanel
                              token={token}
                              channel="mobile"
                              target={form.contactPhone}
                              targetValid={/^\d{10}$/.test(form.contactPhone)}
                              verified={phoneVerified}
                              onVerified={() => setPhoneVerified(true)}
                              sendIcon={<Phone className="h-3.5 w-3.5" />}
                              sendLabel="Send verification code via SMS"
                              sentHint="Enter the 6-digit code sent to that number"
                            />
                          )}
                          <PocOtpVerificationPanel
                            token={token}
                            channel="email"
                            target={form.contactEmail.trim()}
                            targetValid={EMAIL_REGEX.test(form.contactEmail.trim()) && contactEmailDomainMatches !== false}
                            verified={emailVerified}
                            onVerified={() => setEmailVerified(true)}
                            sendIcon={<Mail className="h-3.5 w-3.5" />}
                            sendLabel="Send verification code via email"
                            sentHint="Enter the 6-digit code sent to that address"
                          />
                        </div>
                      )}

                      {currentStep === 'idFormats' && (
                        <div className="space-y-6">
                          <MaskBuilderField
                            title="Student registration number"
                            exampleVariant="student"
                            mask={form.studentMask}
                            example={form.studentExample}
                            onMaskChange={(v) => set('studentMask', v)}
                            onExampleChange={(v) => set('studentExample', v)}
                            onMaskBlur={() => touch('studentMask')}
                            onExampleBlur={() => touch('studentExample')}
                            maskError={shown('studentMask')}
                            exampleError={shown('studentExample')}
                          />
                          <div className="h-px bg-[#E7E0D4]" />
                          <MaskBuilderField
                            title="Faculty employee ID"
                            exampleVariant="faculty"
                            mask={form.facultyMask}
                            example={form.facultyExample}
                            onMaskChange={(v) => set('facultyMask', v)}
                            onExampleChange={(v) => set('facultyExample', v)}
                            onMaskBlur={() => touch('facultyMask')}
                            onExampleBlur={() => touch('facultyExample')}
                            maskError={shown('facultyMask')}
                            exampleError={shown('facultyExample')}
                          />
                        </div>
                      )}

                      {currentStep === 'billing' && (
                        <div className="space-y-4">
                          <div>
                            <GroupLabel>Bill this to</GroupLabel>
                            <div className="grid grid-cols-2 gap-3">
                              <button
                                type="button"
                                onClick={() => set('billToUniversity', 'university')}
                                className={cn(
                                  'flex flex-col items-start gap-2.5 rounded-xl border px-4 py-3.5 text-left transition-colors',
                                  form.billToUniversity === 'university' ? 'border-[#B85C38] bg-[#FFF8F2]' : 'border-[#E7E0D4] bg-white hover:border-[#C9BFAF]'
                                )}
                              >
                                <span className={cn(
                                  'flex h-9 w-9 items-center justify-center rounded-lg',
                                  form.billToUniversity === 'university' ? 'bg-[#B85C38] text-white' : 'bg-[#F3EDE2] text-[#7A736A]'
                                )}>
                                  <Building2 className="h-[18px] w-[18px]" />
                                </span>
                                <span>
                                  <span className="block text-[13px] font-semibold text-[#2E2A26]">My institution</span>
                                  <span className="mt-0.5 block text-[11px] font-normal leading-snug text-[#A8A094]">Billed to the university, with GST details on file</span>
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => set('billToUniversity', 'individual')}
                                className={cn(
                                  'flex flex-col items-start gap-2.5 rounded-xl border px-4 py-3.5 text-left transition-colors',
                                  form.billToUniversity === 'individual' ? 'border-[#B85C38] bg-[#FFF8F2]' : 'border-[#E7E0D4] bg-white hover:border-[#C9BFAF]'
                                )}
                              >
                                <span className={cn(
                                  'flex h-9 w-9 items-center justify-center rounded-lg',
                                  form.billToUniversity === 'individual' ? 'bg-[#B85C38] text-white' : 'bg-[#F3EDE2] text-[#7A736A]'
                                )}>
                                  <User className="h-[18px] w-[18px]" />
                                </span>
                                <span>
                                  <span className="block text-[13px] font-semibold text-[#2E2A26]">Myself</span>
                                  <span className="mt-0.5 block text-[11px] font-normal leading-snug text-[#A8A094]">Billed directly to you, as an individual</span>
                                </span>
                              </button>
                            </div>
                            <FieldError message={shown('billToUniversity')} />
                          </div>

                          {form.billToUniversity === 'university' && (
                            <div className="space-y-3">
                              <FloatingInput label="University legal name" value={form.legalName} onChange={(e) => set('legalName', e.target.value)} onBlur={() => touch('legalName')} error={shown('legalName')} />
                              <FloatingInput label="GSTIN" value={form.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} onBlur={() => touch('gstin')} error={shown('gstin')} />
                              <FloatingInput label="Address line 1" value={form.billingLine1} onChange={(e) => set('billingLine1', e.target.value)} onBlur={() => touch('billingLine1')} error={shown('billingLine1')} />
                              <FloatingInput label="Address line 2 (optional)" value={form.billingLine2} onChange={(e) => set('billingLine2', e.target.value)} />
                              <div className="grid grid-cols-2 gap-3">
                                <FloatingInput label="City" value={form.billingCity} onChange={(e) => set('billingCity', e.target.value)} onBlur={() => touch('billingCity')} error={shown('billingCity')} />
                                <FloatingInput label="State" value={form.billingState} onChange={(e) => set('billingState', e.target.value)} onBlur={() => touch('billingState')} error={shown('billingState')} />
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <FloatingInput label="PIN code" value={form.billingPin} onChange={(e) => set('billingPin', e.target.value)} onBlur={() => touch('billingPin')} error={shown('billingPin')} />
                                <FloatingInput label="Country" value={form.billingCountry} onChange={(e) => set('billingCountry', e.target.value)} onBlur={() => touch('billingCountry')} error={shown('billingCountry')} />
                              </div>
                              <p className="pl-1 text-[11px] text-[#A8A094]">The GSTIN's state must match the address above — we check this before payment.</p>
                            </div>
                          )}
                          {form.billToUniversity === 'individual' && (
                            <div className="space-y-3">
                              <FloatingInput label="Address line 1" value={form.payerLine1} onChange={(e) => set('payerLine1', e.target.value)} onBlur={() => touch('payerLine1')} error={shown('payerLine1')} />
                              <FloatingInput label="Address line 2 (optional)" value={form.payerLine2} onChange={(e) => set('payerLine2', e.target.value)} />
                              <div className="grid grid-cols-2 gap-3">
                                <FloatingInput label="City" value={form.payerCity} onChange={(e) => set('payerCity', e.target.value)} onBlur={() => touch('payerCity')} error={shown('payerCity')} />
                                <FloatingInput label="State" value={form.payerState} onChange={(e) => set('payerState', e.target.value)} onBlur={() => touch('payerState')} error={shown('payerState')} />
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <FloatingInput label="PIN code" value={form.payerPin} onChange={(e) => set('payerPin', e.target.value)} onBlur={() => touch('payerPin')} error={shown('payerPin')} />
                                <FloatingInput label="Country" value={form.payerCountry} onChange={(e) => set('payerCountry', e.target.value)} onBlur={() => touch('payerCountry')} error={shown('payerCountry')} />
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {currentStep === 'review' && (
                        <div className="space-y-4">
                          <div className="space-y-2 rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] p-4 text-[13px]">
                            <ReviewRow label="Institution" value={form.name} />
                            <ReviewRow label="Domains" value={domainsList.join(', ')} />
                            <ReviewRow label="Timezone" value={form.timezone} />
                            {isInstitution && (
                              <ReviewRow
                                label="Seats required"
                                value={form.seatsRequired ? Number(form.seatsRequired).toLocaleString('en-IN') : ''}
                              />
                            )}
                            <ReviewRow label="Point of contact" value={`${form.contactName} · ${form.contactEmail}${emailVerified ? ' ✓' : ''}`} />
                            <ReviewRow label="Phone" value={`+91 ${form.contactPhone}${phoneVerified ? ' ✓' : ''}`} />
                            <ReviewRow label="Student ID format" value={`${form.studentMask} (e.g. ${form.studentExample})`} />
                            <ReviewRow label="Faculty ID format" value={`${form.facultyMask} (e.g. ${form.facultyExample})`} />
                            <ReviewRow
                              label="Billed to"
                              value={form.billToUniversity === 'university' ? (form.legalName || 'the university') : `${form.contactName || 'you'} (individual)`}
                            />
                          </div>
                          <TurnstileWidget onVerify={setTurnstileToken} />
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>

              <div className="shrink-0 border-t border-[#EFE9DF] bg-[#FFFDF9] px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:px-8 lg:px-0">
                {currentStep === 'welcome' ? (
                  <button type="button" onClick={handleNext} className="group flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] active:scale-[0.99]">
                    Get started <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <button type="button" onClick={handleBack} aria-label="Back" className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#E7E0D4] bg-white text-[#7A736A] transition-colors hover:border-[#C9BFAF] hover:text-[#2E2A26]">
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    {currentStep === 'review' ? (
                      <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={isSubmitting}
                        className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-60"
                      >
                        {isSubmitting
                          ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</>
                          : isStandard
                            ? <><ArrowRight className="h-4 w-4" /> Continue to payment</>
                            : <><Mail className="h-4 w-4" /> Submit for review</>}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleNext}
                        disabled={currentStep === 'contact' && ((mobileVerificationEnabled && !phoneVerified) || !emailVerified)}
                        className="group flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] disabled:opacity-50"
                      >
                        Continue <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-[#7A736A]">{label}</span>
      <span className="text-right font-semibold text-[#2E2A26]">{value || '—'}</span>
    </div>
  );
}
