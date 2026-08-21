import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../../stores/authStore';
import { userService } from '../../services/userService';
import { DEPARTMENTS, SPECIALISATIONS, INITIALS, DESIGNATIONS, GENDERS, isStudentRole } from '../../utils/constants';
import { toast } from 'sonner';
import { useFormGuard } from '../../contexts/FormGuardContext';
import { useDraftForm } from '../../hooks/useDraftForm';
import { api } from '../../utils/api';
import { queryKeys } from '../../lib/queryKeys';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import {
    ArrowLeft,
    ArrowRight,
    BadgeCheck,
    Briefcase,
    Building2,
    CalendarDays,
    Check,
    CheckCircle2,
    Clock,
    GraduationCap,
    Hash,
    Loader2,
    Lock,
    Pencil,
    Phone,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useForceLightMode } from '../../hooks/useForceLightMode';
import { useInstituteInfo } from '../../pages/legal/useInstituteInfo';
import { TurnstileWidget } from '../common/TurnstileWidget';
import { formatOtpCountdown } from '../../utils/mobileOtpResendCooldown';
import { FieldError, FloatingDateField, FloatingInput, FloatingSelect, GroupLabel, PillGroup } from './onboarding/fields';
import { MaskedIdInput } from './onboarding/MaskedIdInput';
import { ClusterHero, ContextBand, DiplomaSigning, JourneyScene } from './onboarding/illustrations';
import { buildIdFormatPattern } from '../../utils/idFormatMask';

interface UserOnboardingModalProps {
    isOpen: boolean;
}

const ONBOARDING_FORM_ID = 'user-onboarding';

type StepId = 'welcome' | 'about' | 'details' | 'calendar' | 'review';
// Calendar connection is a core dependency for meeting scheduling/sync — mandatory
// for every role except view-only, whose Calendar routes are already 403'd server-side.
const JOURNEY_STEP_FOR: Record<StepId, number> = { welcome: 0, about: 1, details: 2, calendar: 3, review: 3 };

interface OnboardingDraft {
    firstName: string;
    lastName: string;
    mobileNumber: string;
    gender: string;
    department: string;
    departmentOther: string;
    specialisation: string;
    specialisationOther: string;
    /** Full registration number including any literal prefix from the institute's mask (e.g. "AP12345678901"). */
    studentId: string;
    initial: string;
    designation: string;
    facultyId: string;
    dateOfJoining: string | null;
    cabinLocation: string;
    stepIndex: number;
}

const EMPTY_DRAFT: OnboardingDraft = {
    firstName: '',
    lastName: '',
    mobileNumber: '',
    gender: '',
    department: '',
    departmentOther: '',
    specialisation: '',
    specialisationOther: '',
    studentId: '',
    initial: '',
    designation: '',
    facultyId: '',
    dateOfJoining: null,
    cabinLocation: '',
    stepIndex: 0,
};

const stepSpring = { type: 'spring' as const, stiffness: 420, damping: 38 };
/** Fallback while studentIdFormat hasn't loaded yet, or predates the mask migration. */
const DEFAULT_STUDENT_ID_MASK = '#'.repeat(11);

export function UserOnboardingModal({ isOpen }: UserOnboardingModalProps) {
    const { user, updateUser } = useAuthStore();
    const isStudent = isStudentRole(user?.role);
    const isViewOnly = user?.role === 'view-only';
    const { instituteName, isLoading: instituteLoading, studentIdFormat, facultyIdFormat, mobileVerificationEnabled } = useInstituteInfo();
    // G13: only gates the flow once real Meta credentials + an approved
    // template exist server-side — ships disabled (no UI, no gate) otherwise.
    const mobileGateActive = Boolean(mobileVerificationEnabled);
    const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
    // R21 groups onboarding with the public/unauthenticated surfaces — strict
    // light-mode only while this full-screen modal is up, regardless of the
    // user's saved dark-mode preference.
    useForceLightMode(isOpen);

    const STEPS: StepId[] = useMemo(
        () => isViewOnly ? ['welcome', 'about', 'details', 'review'] : ['welcome', 'about', 'details', 'calendar', 'review'],
        [isViewOnly]
    );
    const DATA_STEPS: StepId[] = useMemo(
        () => isViewOnly ? ['about', 'details', 'review'] : ['about', 'details', 'calendar', 'review'],
        [isViewOnly]
    );

    // Calendar is a core dependency for meeting sync — the same status/connect
    // flow as CalendarConnectCard, just gating "Continue" instead of a settings toggle.
    const calendarStatusQuery = useApiQuery<{ connected: boolean }>(
        queryKeys.settings.calendarStatus(),
        () => api.get('/google-calendar/status'),
        { enabled: isOpen && !isViewOnly }
    );
    const calendarConnected = calendarStatusQuery.data?.connected ?? false;
    const connectCalendar = useApiMutation<{ url: string }, void>(
        () => api.get('/google-calendar/connect'),
        {
            onSuccess: (data) => {
                if (data?.url) window.location.href = data.url;
                else toast.error('Failed to start Google Calendar connection');
            },
        }
    );

    // G13: SMS OTP mobile verification. Hook calls live here (unconditional,
    // before the `if (!isOpen) return null` below) — the handler functions that
    // use them are defined further down, alongside the other step handlers.
    // errorToast disabled on both — the resend ladder (30s/1m/2m/5m, then a
    // 6h lock — see mobileOtpResendCooldown.ts) and verify failures are shown
    // inline instead, same convention as the institute-onboarding POC panel.
    const sendOtpMutation = useApiMutation<
        { sent: boolean; loggedOnly: boolean; sendCount: number; attemptsLeft: number; resendAfterSeconds: number },
        void
    >(
        () => api.post('/mobile-verification/send'),
        {
            errorToast: false,
            onSuccess: (data) => {
                setOtpStage('sent');
                setOtpCode('');
                setOtpVerifyError(null);
                setOtpSendError(null);
                setOtpAttemptsLeft(data.attemptsLeft);
                // The 5th send itself succeeds, but it's the one that puts the
                // account into the 6h lock tier for the *next* resend — so the
                // lock must show immediately here, not only once a further
                // (already button-disabled) attempt comes back as RESEND_LOCKED.
                setOtpLocked(data.attemptsLeft === 0);
                setOtpCooldownSec(data.resendAfterSeconds);
                toast.success(data.loggedOnly
                    ? 'Verification code generated (dev mode — check server logs)'
                    : 'Verification code sent via SMS');
            },
            onError: (err: any) => {
                if (err?.retryAfterSeconds) setOtpCooldownSec(err.retryAfterSeconds);
                if (err?.attemptsLeft != null) setOtpAttemptsLeft(err.attemptsLeft);
                setOtpLocked(err?.code === 'RESEND_LOCKED');
                setOtpSendError(err?.message ?? 'Could not send the verification code');
            },
        }
    );
    const verifyOtpMutation = useApiMutation<{ verified: boolean }, { code: string }>(
        (vars) => api.post('/mobile-verification/verify', vars),
        {
            errorToast: false,
            onSuccess: () => {
                setVerifiedNumber(draft.mobileNumber);
                setOtpVerifyError(null);
                toast.success('Mobile number verified');
            },
            onError: (err: any) => {
                setOtpVerifyError(err?.message ?? 'Incorrect code');
            },
        }
    );

    // P9A.8 + P9A.2 (item 7): the wizard's in-progress input (including which
    // step the user is on) survives a background token refresh, an inactivity
    // re-auth cycle, or an accidental tab close — restored verbatim on remount.
    const { value: draft, setValue: setDraft, restored, clear: clearDraft } = useDraftForm(
        ONBOARDING_FORM_ID,
        EMPTY_DRAFT
    );
    useFormGuard(ONBOARDING_FORM_ID, isOpen);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    // G13: mobile OTP verification — local to this modal instance (not part
    // of the autosaved draft), so a restored/mid-session draft always starts
    // unverified rather than trusting stale client-side state.
    const [otpStage, setOtpStage] = useState<'idle' | 'sent'>('idle');
    const [otpCode, setOtpCode] = useState('');
    const [isSavingNumber, setIsSavingNumber] = useState(false);
    const [verifiedNumber, setVerifiedNumber] = useState<string | null>(null);
    // Resend ladder state (30s/1m/2m/5m, then a 6h account-level lock — see
    // mobileOtpResendCooldown.ts). otpCooldownSec counts down either the
    // short per-step wait or the 6h lock depending on otpLocked.
    const [otpAttemptsLeft, setOtpAttemptsLeft] = useState(0);
    const [otpCooldownSec, setOtpCooldownSec] = useState(0);
    const [otpLocked, setOtpLocked] = useState(false);
    const [otpSendError, setOtpSendError] = useState<string | null>(null);
    const [otpVerifyError, setOtpVerifyError] = useState<string | null>(null);
    const mobileVerified = !mobileGateActive || (verifiedNumber !== null && verifiedNumber === draft.mobileNumber);
    const [isChecked, setIsChecked] = useState(false);
    const [direction, setDirection] = useState(1);
    // Suppresses the body-zone scrollbar for the duration of the step-slide
    // animation. Without this, the outgoing (taller) step's content is still
    // in the DOM mid-exit while the incoming step mounts, and that transient
    // combined height can momentarily exceed the viewport — a scrollbar
    // flashes in, then out, once the animation settles. True scroll (for a
    // genuinely tall step's resting state) is unaffected, since this only
    // hides overflow for the brief transition window, not permanently.
    const [isStepTransitioning, setIsStepTransitioning] = useState(false);
    const stepTransitionTimer = useRef<ReturnType<typeof setTimeout>>();
    // 'form' → 'success' (diploma-signing sequence) → 'leaving' (fade out, then
    // commit the updated user, which unmounts the modal and reveals the dashboard).
    const [phase, setPhase] = useState<'form' | 'success' | 'leaving'>('form');
    const pendingUser = useRef<any>(null);

    const currentStep = STEPS[draft.stepIndex] ?? 'welcome';

    const set = <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
    };

    const goToStep = (id: StepId, dir: number) => {
        setDirection(dir);
        setIsStepTransitioning(true);
        clearTimeout(stepTransitionTimer.current);
        // Covers the full exit (~opacity 0.16s / x-spring ~350ms, whichever
        // is longer under mode="wait") + enter sequence with margin — see
        // isStepTransitioning's own comment for why this exists at all.
        stepTransitionTimer.current = setTimeout(() => setIsStepTransitioning(false), 700);
        set('stepIndex', STEPS.indexOf(id));
    };

    useEffect(() => () => clearTimeout(stepTransitionTimer.current), []);

    // Prefill from the authenticated name only when no draft was restored —
    // never clobber input the user already typed.
    useEffect(() => {
        if (restored) return;
        if (!user?.name || draft.firstName || draft.lastName) return;
        const parts = user.name.split(' ');
        if (parts.length >= 2) {
            setDraft((prev) => ({ ...prev, firstName: parts[0], lastName: parts.slice(1).join(' ') }));
        } else {
            setDraft((prev) => ({ ...prev, firstName: user.name }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, restored]);

    useEffect(() => {
        if (restored && (draft.stepIndex > 0 || draft.firstName || draft.mobileNumber)) {
            toast.info('Welcome back — we restored where you left off.');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (otpCooldownSec <= 0) return undefined;
        const timer = setInterval(() => {
            setOtpCooldownSec((s) => {
                if (s <= 1) {
                    setOtpLocked(false);
                    return 0;
                }
                return s - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [otpCooldownSec]);

    if (!isOpen) return null;

    // The number lives in draft (local) until final submit — OTP send needs
    // it on the User doc first (mobileOtpService reads the saved profile,
    // not request-body overrides), so this persists it a step early via the
    // same PATCH /me the final submit uses.
    const handleSendOtp = async () => {
        if (otpCooldownSec > 0 || isSavingNumber || sendOtpMutation.isPending) return;
        if (!/^\d{10}$/.test(draft.mobileNumber)) {
            setErrors((e) => ({ ...e, mobileNumber: 'Mobile number must be 10 digits' }));
            return;
        }
        setOtpSendError(null);
        setIsSavingNumber(true);
        try {
            await userService.updateProfile({ mobileNumber: draft.mobileNumber.trim() });
        } catch (error: any) {
            setIsSavingNumber(false);
            toast.error(error.response?.data?.error?.message || 'Could not save your mobile number');
            return;
        }
        setIsSavingNumber(false);
        sendOtpMutation.mutate();
    };

    const handleVerifyOtp = () => {
        if (!/^\d{6}$/.test(otpCode) || verifyOtpMutation.isPending) return;
        setOtpVerifyError(null);
        verifyOtpMutation.mutate({ code: otpCode });
    };

    const getAboutErrors = (): Record<string, string> => {
        const e: Record<string, string> = {};
        if (!draft.firstName.trim()) e.firstName = 'First name is required';
        if (!draft.lastName.trim()) e.lastName = 'Last name is required';
        if (!draft.mobileNumber || !/^\d{10}$/.test(draft.mobileNumber)) {
            e.mobileNumber = 'Mobile number must be 10 digits';
        }
        if (!draft.gender) e.gender = 'Please pick one';
        if (!isStudent && !draft.initial) e.initial = 'Please pick one';
        return e;
    };

    const getDetailsErrors = (): Record<string, string> => {
        const e: Record<string, string> = {};
        if (!draft.department) e.department = 'Department is required';
        if (draft.department === 'Others' && !draft.departmentOther.trim()) {
            e.departmentOther = 'Please specify your department';
        }
        if (!draft.specialisation) e.specialisation = 'Specialisation is required';
        if (draft.specialisation === 'Others' && !draft.specialisationOther.trim()) {
            e.specialisationOther = 'Please specify your specialisation';
        }
        if (isStudent) {
            // G3: mask comes from the resolved institute's studentIdFormat
            // (falls back to 11 plain digits only while that hasn't loaded
            // yet, or for an institute whose format predates the mask
            // migration — never a hardcoded institution literal).
            const mask = studentIdFormat?.mask ?? DEFAULT_STUDENT_ID_MASK;
            const pattern = studentIdFormat?.pattern ?? buildIdFormatPattern(mask);
            if (!draft.studentId || !new RegExp(pattern).test(draft.studentId)) {
                e.studentId = `Registration number must match the format ${mask}`;
            }
        } else {
            if (!draft.designation) e.designation = 'Please pick one';
            if (!draft.facultyId.trim()) {
                e.facultyId = 'Employee ID is required';
            } else if (facultyIdFormat && !new RegExp(facultyIdFormat.pattern).test(draft.facultyId.trim())) {
                e.facultyId = `Employee ID must match the format ${facultyIdFormat.example}`;
            }
            if (!draft.dateOfJoining) e.dateOfJoining = 'Date of joining is required';
        }
        return e;
    };

    const getReviewErrors = (): Record<string, string> => {
        return isChecked ? {} : { agreement: 'You must confirm that all details are accurate to proceed' };
    };

    const handleNext = () => {
        if (currentStep === 'welcome') {
            goToStep('about', 1);
            return;
        }
        if (currentStep === 'about') {
            const e = getAboutErrors();
            setErrors(e);
            if (Object.keys(e).length > 0) return;
            if (mobileGateActive && !mobileVerified) return;
            goToStep('details', 1);
            return;
        }
        if (currentStep === 'details') {
            const e = getDetailsErrors();
            setErrors(e);
            if (Object.keys(e).length > 0) return;
            goToStep(isViewOnly ? 'review' : 'calendar', 1);
            return;
        }
        if (currentStep === 'calendar') {
            if (!calendarConnected) return;
            goToStep('review', 1);
        }
    };

    const handleBack = () => {
        const idx = STEPS.indexOf(currentStep);
        if (idx <= 0) return;
        goToStep(STEPS[idx - 1], -1);
    };

    const handleSubmit = async () => {
        const aboutErrors = getAboutErrors();
        const detailsErrors = getDetailsErrors();
        const reviewErrors = getReviewErrors();
        const all = { ...aboutErrors, ...detailsErrors, ...reviewErrors };
        setErrors(all);

        if (Object.keys(aboutErrors).length > 0) {
            toast.error('Please fix the errors in About You');
            goToStep('about', -1);
            return;
        }
        if (Object.keys(detailsErrors).length > 0) {
            toast.error(`Please fix the errors in ${isStudent ? 'Academic' : 'Professional'} Details`);
            goToStep('details', -1);
            return;
        }
        if (mobileGateActive && !mobileVerified) {
            toast.error('Please verify your mobile number to continue');
            goToStep('about', -1);
            return;
        }
        if (!isViewOnly && !calendarConnected) {
            toast.error('Please connect Google Calendar to continue');
            goToStep('calendar', -1);
            return;
        }
        if (Object.keys(reviewErrors).length > 0) {
            toast.error('Please confirm the details above are accurate');
            return;
        }

        setIsSubmitting(true);

        try {
            const profileData: any = {
                firstName: draft.firstName.trim(),
                lastName: draft.lastName.trim(),
                name: `${draft.firstName.trim()} ${draft.lastName.trim()}`,
                mobileNumber: draft.mobileNumber.trim(),
                gender: draft.gender,
                department: draft.department === 'Others' ? draft.departmentOther.trim() : draft.department,
                specialisation: draft.specialisation === 'Others' ? draft.specialisationOther.trim() : draft.specialisation,
                turnstileToken,
            };

            if (isStudent) {
                profileData.studentId = draft.studentId;
            } else {
                profileData.initial = draft.initial;
                profileData.designation = draft.designation;
                profileData.facultyId = draft.facultyId.trim();
                profileData.dateOfJoining = draft.dateOfJoining;
                if (draft.cabinLocation.trim()) profileData.cabinLocation = draft.cabinLocation.trim();
            }

            const updatedUser = await userService.updateProfile(profileData);

            if (updatedUser) {
                // Hold the committed user until the success sequence finishes —
                // updateUser() sets user.name, which unmounts this modal.
                pendingUser.current = updatedUser;
                clearDraft();
                setPhase('success');
            }
        } catch (error: any) {
            console.error('Failed to update profile:', error);
            const errorMessage = error.response?.data?.error?.message || 'Failed to update profile. Please try again.';
            toast.error(errorMessage);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleStepKeyDown = (e: React.KeyboardEvent) => {
        const target = e.target as HTMLElement;
        if (e.key !== 'Enter' || target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        if (currentStep === 'review') {
            void handleSubmit();
        } else {
            handleNext();
        }
    };

    const stepNumber = DATA_STEPS.indexOf(currentStep) + 1;
    const firstName = draft.firstName.trim();
    const stepMeta: Record<Exclude<StepId, 'welcome'>, { title: string; subtitle: string }> = {
        about: {
            title: 'Tell us about yourself',
            subtitle: 'Just the basics — this is how you\'ll appear across the portal.',
        },
        details: {
            title: isStudent ? 'Your academic identity' : 'Your role at the university',
            subtitle: isStudent
                ? `Nice to meet you${firstName ? `, ${firstName}` : ''}! Now your registration and department.`
                : `Nice to meet you${firstName ? `, ${firstName}` : ''}! So students know who you are and where to find you.`,
        },
        calendar: {
            title: 'Connect Google Calendar',
            subtitle: 'One last piece of setup — this is what keeps meetings in sync.',
        },
        review: {
            title: 'Everything look right?',
            subtitle: 'One last look before we create your profile.',
        },
    };

    // JourneyScene's illustration only has 3 fixed milestone nodes — calendar
    // shares the final node with review rather than commissioning a 4th.
    const journeyLabels: [string, string, string] = ['About you', isStudent ? 'Academics' : 'Your role', 'Review'];
    const journeyStep = phase !== 'form' ? 4 : JOURNEY_STEP_FOR[currentStep];
    const captions: Record<string, string> = {
        welcome: 'Every great project begins with a hello.',
        about: 'First, the person behind the profile.',
        details: isStudent ? 'Your identity on campus.' : 'Where students will find you.',
        review: 'Almost there — one last look.',
        success: 'Welcome aboard.',
    };
    const captionKey = phase !== 'form' ? 'success' : currentStep;

    const formatDate = (d: string | null) => {
        if (!d) return '—';
        const parsed = new Date(d);
        return Number.isNaN(parsed.getTime())
            ? d
            : parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    };

    const RoleIcon = isStudent ? GraduationCap : Briefcase;
    const roleText = isStudent ? 'Student onboarding' : 'Faculty onboarding';
    const brandSubtitle = instituteLoading ? roleText : `${instituteName} · ${roleText}`;

    const ctaClass =
        'flex h-[52px] items-center justify-center gap-2 rounded-xl bg-[#B85C38] text-[15px] font-bold text-[#FFF8F2] shadow-[0_12px_28px_-12px_rgba(184,92,56,0.55)] transition-all hover:bg-[#A04E2E] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40 focus-visible:ring-offset-2';

    return (
        <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-title"
            className="fixed inset-0 z-[100] flex bg-[#FAF7F2]"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === 'leaving' ? 0 : 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            onAnimationComplete={() => {
                if (phase === 'leaving' && pendingUser.current) {
                    updateUser(pendingUser.current);
                }
            }}
        >
            {/* ---- Desktop left panel: illustrative context ---- */}
            <aside className="relative hidden w-[40%] min-w-[360px] max-w-[540px] shrink-0 flex-col justify-between overflow-hidden bg-[#1C3641] px-10 py-9 lg:flex xl:px-12">
                <div>
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3EDE2] shadow-md">
                            <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-6 w-6 object-contain" />
                        </div>
                        <span className="font-brand text-xl font-bold tracking-tight text-[#F3EDE2]">ColabHub</span>
                    </div>
                    <p className="mt-2 text-[11.5px] font-medium text-[#9FC1CB]">{brandSubtitle}</p>
                </div>

                <JourneyScene
                    step={journeyStep}
                    labels={journeyLabels}
                    className="mx-auto my-4 w-full max-w-[330px] flex-1"
                />

                <div>
                    <div className="mb-3 h-[2px] w-8 rounded-full bg-[#B85C38]" />
                    <AnimatePresence mode="wait">
                        <motion.p
                            key={captionKey}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.25 }}
                            className="font-heading text-lg font-semibold leading-snug text-[#F3EDE2]"
                        >
                            {captions[captionKey]}
                        </motion.p>
                    </AnimatePresence>
                    <p className="mt-2 text-xs font-medium text-[#9FC1CB]/80">Profile setup</p>
                </div>
            </aside>

            {/* ---- Main column ---- */}
            <section className="relative flex min-w-0 flex-1 flex-col">
                {/* Mobile context layer: the same illustrated world, behind and above the card */}
                <div className="shrink-0 lg:hidden">
                    <ContextBand subtitle={brandSubtitle} />
                </div>

                <div className="relative z-10 -mt-7 flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[28px] bg-[#FFFDF9] shadow-[0_-16px_40px_-20px_rgba(28,54,65,0.45)] lg:mt-0 lg:rounded-none lg:shadow-none">
                    {phase !== 'form' ? (
                        <SuccessScreen firstName={firstName} onDone={() => setPhase('leaving')} />
                    ) : (
                        <div className="flex min-h-0 flex-1 flex-col lg:items-center lg:justify-center lg:px-14" onKeyDown={handleStepKeyDown}>
                            <div className="flex min-h-0 w-full flex-1 flex-col lg:h-[640px] lg:max-h-[calc(100dvh-5rem)] lg:max-w-[520px] lg:flex-none">
                                    {/* Header zone (fixed) */}
                                    {currentStep !== 'welcome' && (
                                        <div className="shrink-0 px-5 pb-4 pt-6 sm:px-8 lg:px-0 lg:pt-0">
                                            <div className="flex items-center justify-between">
                                                <span className="flex items-center gap-1.5 rounded-full bg-[#E3EDEF] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#3E6570]">
                                                    <RoleIcon className="h-3 w-3" />
                                                    {isStudent ? 'Student profile' : 'Faculty profile'}
                                                </span>
                                                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#A8A094]">
                                                    Step {stepNumber} of {DATA_STEPS.length}
                                                </span>
                                            </div>
                                            <div className="mt-3.5 flex gap-1.5 lg:hidden">
                                                {DATA_STEPS.map((s, i) => (
                                                    <div key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-[#EDE7DC]">
                                                        <motion.div
                                                            className="h-full rounded-full bg-[#B85C38]"
                                                            initial={false}
                                                            animate={{ width: i < stepNumber ? '100%' : '0%' }}
                                                            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                            <h2 id="onboarding-title" className="mt-5 font-heading text-[1.4rem] font-extrabold tracking-tight text-[#2E2A26] sm:text-2xl">
                                                {stepMeta[currentStep as Exclude<StepId, 'welcome'>].title}
                                            </h2>
                                            <p className="mt-1 text-[13.5px] font-medium text-[#7A736A]">
                                                {stepMeta[currentStep as Exclude<StepId, 'welcome'>].subtitle}
                                            </p>
                                        </div>
                                    )}

                                    {/* Body zone (scrollable). overflow-x is hidden outright — the step
                                        slide animation offsets content ±28px, which would otherwise flash
                                        a horizontal scrollbar (and, by eating height, a vertical one too)
                                        on every transition. scrollbar-gutter keeps layout stable when a
                                        real vertical scrollbar does appear. */}
                                    <div className={cn(
                                        'min-h-0 flex-1 overscroll-contain px-5 py-2 sm:px-8 lg:px-0 [scrollbar-color:#D8D2C6_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]',
                                        isStepTransitioning ? 'overflow-hidden' : 'overflow-x-hidden overflow-y-auto'
                                    )}>
                                        <div className="flex min-h-full flex-col">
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
                                                <div className="flex flex-col items-center pb-2 pt-5 text-center lg:pt-0">
                                                    <ClusterHero className="w-[240px] sm:w-[264px]" />
                                                    <h1 id="onboarding-title" className="mt-5 font-heading text-[1.7rem] font-extrabold leading-tight tracking-tight text-[#2E2A26] sm:text-3xl">
                                                        Let's set up your profile
                                                    </h1>
                                                    <p className="mx-auto mt-2.5 max-w-sm text-sm font-medium leading-relaxed text-[#7A736A]">
                                                        {isStudent
                                                            ? 'Your projects, team, meetings and grades all live here. Tell us a little about yourself and you\'re in.'
                                                            : 'Your proposals, applications, panels and meetings all live here. Tell us a little about yourself and you\'re in.'}
                                                    </p>

                                                    <div className="mt-5 flex items-center gap-2 rounded-full border border-[#E7E0D4] bg-white py-1.5 pl-2.5 pr-3.5">
                                                        <span className="relative flex h-2 w-2">
                                                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#5E8E9C] opacity-50" />
                                                            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#5E8E9C]" />
                                                        </span>
                                                        <span className="max-w-[16rem] truncate text-xs font-semibold text-[#7A736A]">{user?.email}</span>
                                                    </div>

                                                    <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                                                        {[
                                                            { icon: Phone, label: 'Mobile number' },
                                                            isStudent
                                                                ? { icon: Hash, label: 'Registration no.' }
                                                                : { icon: BadgeCheck, label: 'Employee ID' },
                                                            { icon: Building2, label: 'Department' },
                                                        ].map(({ icon: ChipIcon, label }, i) => (
                                                            <span
                                                                key={label}
                                                                className="flex items-center gap-1.5 rounded-full border border-[#E7E0D4] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#7A736A]"
                                                            >
                                                                <ChipIcon className={`h-3 w-3 ${i % 2 ? 'text-[#5E8E9C]' : 'text-[#B85C38]'}`} />
                                                                {label}
                                                            </span>
                                                        ))}
                                                    </div>

                                                    <div className="mt-6 w-full max-w-sm">
                                                        <svg className="mx-auto mb-4 h-[2px] w-44" viewBox="0 0 176 2" aria-hidden="true">
                                                            <line x1="1" y1="1" x2="175" y2="1" stroke="#C9BFAF" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="1 8" />
                                                        </svg>
                                                        <p className="text-center text-xs font-medium leading-relaxed text-[#5C554C]">
                                                            Please ensure your official details exactly match your institution's records. They cannot be modified after submission.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            {currentStep === 'about' && (
                                                <div className="space-y-4">
                                                    {!isStudent && (
                                                        <div>
                                                            <GroupLabel>How should we address you? *</GroupLabel>
                                                            <PillGroup
                                                                options={INITIALS}
                                                                value={draft.initial}
                                                                onChange={(v) => set('initial', v)}
                                                                cols="grid-cols-4"
                                                                hasError={!!errors.initial}
                                                            />
                                                            <FieldError message={!draft.initial ? errors.initial : undefined} />
                                                        </div>
                                                    )}

                                                    <div className="grid grid-cols-2 gap-3">
                                                        <FloatingInput
                                                            label="First name"
                                                            autoFocus
                                                            value={draft.firstName}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                set('firstName', val.charAt(0).toUpperCase() + val.slice(1));
                                                            }}
                                                            error={errors.firstName && !draft.firstName.trim() ? errors.firstName : undefined}
                                                        />
                                                        <FloatingInput
                                                            label="Last name"
                                                            value={draft.lastName}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                set('lastName', val.charAt(0).toUpperCase() + val.slice(1));
                                                            }}
                                                            error={errors.lastName && !draft.lastName.trim() ? errors.lastName : undefined}
                                                        />
                                                    </div>

                                                    <FloatingInput
                                                        label="Mobile number"
                                                        type="tel"
                                                        inputMode="numeric"
                                                        value={draft.mobileNumber}
                                                        onChange={(e) => {
                                                            set('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10));
                                                            if (mobileGateActive) {
                                                                setOtpStage('idle');
                                                                setOtpCode('');
                                                                setOtpVerifyError(null);
                                                                // otpCooldownSec/otpLocked deliberately NOT reset here —
                                                                // the resend limit is per account, not per number, so
                                                                // editing the number can't be used to dodge the cooldown.
                                                            }
                                                        }}
                                                        className="tracking-wide"
                                                        error={errors.mobileNumber && !/^\d{10}$/.test(draft.mobileNumber) ? errors.mobileNumber : undefined}
                                                    />

                                                    {mobileGateActive && (
                                                        <div className="rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] px-4 py-3.5">
                                                            {mobileVerified ? (
                                                                <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700">
                                                                    <ShieldCheck className="h-4 w-4" />
                                                                    Mobile number verified
                                                                </div>
                                                            ) : otpStage === 'idle' ? (
                                                                <div className="space-y-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleSendOtp}
                                                                        disabled={!/^\d{10}$/.test(draft.mobileNumber) || isSavingNumber || sendOtpMutation.isPending || otpCooldownSec > 0}
                                                                        className="flex items-center gap-2 text-[13px] font-bold text-[#B85C38] disabled:opacity-50"
                                                                    >
                                                                        {(isSavingNumber || sendOtpMutation.isPending)
                                                                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                            : <ShieldAlert className="h-3.5 w-3.5" />}
                                                                        Send verification code via SMS
                                                                    </button>
                                                                    {otpSendError && (
                                                                        <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{otpSendError}</p>
                                                                    )}
                                                                    {otpCooldownSec > 0 && (
                                                                        <p className="text-[11.5px] leading-snug text-[#7A736A]">
                                                                            {otpLocked
                                                                                ? `Too many codes requested — try again in ${formatOtpCountdown(otpCooldownSec)}.`
                                                                                : `You can request another code in ${formatOtpCountdown(otpCooldownSec)}.`}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <div className="space-y-2.5">
                                                                    <p className="text-[12px] font-medium text-[#7A736A]">Enter the 6-digit code sent via SMS</p>
                                                                    <div className="flex items-center gap-2">
                                                                        <input
                                                                            inputMode="numeric"
                                                                            maxLength={6}
                                                                            value={otpCode}
                                                                            onChange={(e) => {
                                                                                setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                                                                                setOtpVerifyError(null);
                                                                            }}
                                                                            className="h-10 w-28 rounded-lg border border-[#E7E0D4] bg-white px-3 text-[15px] font-semibold tracking-[0.2em] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30"
                                                                            placeholder="000000"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            onClick={handleVerifyOtp}
                                                                            disabled={otpCode.length !== 6 || verifyOtpMutation.isPending}
                                                                            className="flex h-10 items-center gap-1.5 rounded-lg bg-[#B85C38] px-3.5 text-[13px] font-bold text-white disabled:opacity-50"
                                                                        >
                                                                            {verifyOtpMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                                                            Verify
                                                                        </button>
                                                                    </div>
                                                                    {otpVerifyError && (
                                                                        <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{otpVerifyError}</p>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleSendOtp}
                                                                        disabled={isSavingNumber || sendOtpMutation.isPending || otpCooldownSec > 0}
                                                                        className="text-[11.5px] font-semibold text-[#7A736A] underline decoration-dotted underline-offset-2 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
                                                                    >
                                                                        {otpCooldownSec > 0 ? `Resend in ${formatOtpCountdown(otpCooldownSec)}` : 'Resend code'}
                                                                    </button>
                                                                    {otpSendError && (
                                                                        <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{otpSendError}</p>
                                                                    )}
                                                                    <p className="text-[11px] font-medium text-[#A8A094]">
                                                                        {otpLocked
                                                                            ? `Too many codes requested — try again in ${formatOtpCountdown(otpCooldownSec)}.`
                                                                            : `${otpAttemptsLeft} resend${otpAttemptsLeft === 1 ? '' : 's'} left before a 6-hour wait.`}
                                                                    </p>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    <div>
                                                        <GroupLabel>Gender *</GroupLabel>
                                                        <PillGroup
                                                            options={GENDERS}
                                                            value={draft.gender}
                                                            onChange={(v) => set('gender', v)}
                                                            cols="grid-cols-3"
                                                            hasError={!!errors.gender}
                                                        />
                                                        <FieldError message={!draft.gender ? errors.gender : undefined} />
                                                    </div>

                                                    <div className="flex items-center gap-2.5 rounded-xl bg-[#F3EFE8]/60 px-4 py-3">
                                                        <Lock className="h-3.5 w-3.5 shrink-0 text-[#A8A094]" />
                                                        <div className="min-w-0">
                                                            <p className="truncate text-[13px] font-semibold text-[#7A736A]">{user?.email}</p>
                                                            <p className="text-[11px] font-medium text-[#A8A094]">Institutional email, from your sign-in</p>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {currentStep === 'details' && (
                                                <div className="space-y-4">
                                                    {isStudent ? (
                                                        <MaskedIdInput
                                                            label="Registration number"
                                                            mask={studentIdFormat?.mask ?? DEFAULT_STUDENT_ID_MASK}
                                                            autoFocus
                                                            value={draft.studentId}
                                                            onChange={(v) => set('studentId', v)}
                                                            className="font-semibold tracking-widest"
                                                            error={
                                                                errors.studentId
                                                                && !new RegExp(studentIdFormat?.pattern ?? buildIdFormatPattern(DEFAULT_STUDENT_ID_MASK)).test(draft.studentId)
                                                                    ? errors.studentId
                                                                    : undefined
                                                            }
                                                        />
                                                    ) : (
                                                        <>
                                                            <div>
                                                                <GroupLabel>Designation *</GroupLabel>
                                                                <PillGroup
                                                                    options={DESIGNATIONS}
                                                                    value={draft.designation}
                                                                    onChange={(v) => set('designation', v)}
                                                                    cols="grid-cols-2"
                                                                    hasError={!!errors.designation}
                                                                />
                                                                <FieldError message={!draft.designation ? errors.designation : undefined} />
                                                            </div>
                                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
                                                                {facultyIdFormat?.mask ? (
                                                                    <MaskedIdInput
                                                                        label="Employee ID"
                                                                        mask={facultyIdFormat.mask}
                                                                        value={draft.facultyId}
                                                                        onChange={(v) => set('facultyId', v)}
                                                                        error={
                                                                            errors.facultyId
                                                                            && !new RegExp(facultyIdFormat.pattern).test(draft.facultyId.trim())
                                                                                ? errors.facultyId
                                                                                : undefined
                                                                        }
                                                                    />
                                                                ) : (
                                                                    <FloatingInput
                                                                        label="Employee ID"
                                                                        value={draft.facultyId}
                                                                        onChange={(e) => set('facultyId', e.target.value)}
                                                                        error={errors.facultyId && !draft.facultyId.trim() ? errors.facultyId : undefined}
                                                                    />
                                                                )}
                                                                <FloatingDateField
                                                                    label="Date of joining"
                                                                    value={draft.dateOfJoining}
                                                                    onChange={(v) => set('dateOfJoining', v)}
                                                                    error={errors.dateOfJoining && !draft.dateOfJoining ? errors.dateOfJoining : undefined}
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
                                                        <div>
                                                            <FloatingSelect
                                                                label="Department"
                                                                value={draft.department}
                                                                onValueChange={(v) => set('department', v)}
                                                                options={DEPARTMENTS}
                                                                error={errors.department && !draft.department ? errors.department : undefined}
                                                            />
                                                            {draft.department === 'Others' && (
                                                                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-2">
                                                                    <FloatingInput
                                                                        label="Your department"
                                                                        value={draft.departmentOther}
                                                                        onChange={(e) => set('departmentOther', e.target.value)}
                                                                        error={errors.departmentOther && !draft.departmentOther.trim() ? errors.departmentOther : undefined}
                                                                    />
                                                                </motion.div>
                                                            )}
                                                        </div>
                                                        <div>
                                                            <FloatingSelect
                                                                label="Specialisation"
                                                                value={draft.specialisation}
                                                                onValueChange={(v) => set('specialisation', v)}
                                                                options={SPECIALISATIONS}
                                                                error={errors.specialisation && !draft.specialisation ? errors.specialisation : undefined}
                                                            />
                                                            {draft.specialisation === 'Others' && (
                                                                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-2">
                                                                    <FloatingInput
                                                                        label="Your specialisation"
                                                                        value={draft.specialisationOther}
                                                                        onChange={(e) => set('specialisationOther', e.target.value)}
                                                                        error={errors.specialisationOther && !draft.specialisationOther.trim() ? errors.specialisationOther : undefined}
                                                                    />
                                                                </motion.div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {!isStudent && (
                                                        <div>
                                                            <FloatingInput
                                                                label="Cabin / office location (optional)"
                                                                value={draft.cabinLocation}
                                                                onChange={(e) => set('cabinLocation', e.target.value)}
                                                                maxLength={200}
                                                            />
                                                            <p className="mt-1.5 text-[11px] font-medium text-[#A8A094]">
                                                                Shown to students — you can change it anytime from the Meetings page.
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {currentStep === 'calendar' && (
                                                <div className="space-y-4">
                                                    <div className="rounded-2xl bg-[#F7F3EC] p-5 text-center">
                                                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-sm">
                                                            <CalendarDays className="h-6 w-6 text-[#B85C38]" />
                                                        </div>
                                                        <p className="mt-3 text-[13.5px] font-medium leading-relaxed text-[#5C554C]">
                                                            {isStudent
                                                                ? 'Meetings with your faculty mentor and group are scheduled and synced through Google Calendar — connecting now means every invite lands where you\'ll actually see it.'
                                                                : 'Meetings you schedule with students are synced through Google Calendar — connecting now means invites go out automatically, with no extra step per meeting.'}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-3 rounded-xl border border-[#E7E0D4] bg-white px-4 py-3.5">
                                                        {calendarConnected ? (
                                                            <>
                                                                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                                                <div className="min-w-0">
                                                                    <p className="text-[13px] font-bold text-[#2E2A26]">Google Calendar connected</p>
                                                                    <p className="text-[11.5px] font-medium text-[#A8A094]">You can manage this later from the Meetings page.</p>
                                                                </div>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <div className="min-w-0 flex-1">
                                                                    <p className="text-[13px] font-bold text-[#2E2A26]">Not connected yet</p>
                                                                    <p className="text-[11.5px] font-medium text-[#A8A094]">Required to continue</p>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => connectCalendar.mutate()}
                                                                    disabled={connectCalendar.isPending || calendarStatusQuery.isLoading}
                                                                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#B85C38] px-3.5 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-[#A04E2E] disabled:opacity-60"
                                                                >
                                                                    {connectCalendar.isPending
                                                                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                        : <CalendarDays className="h-3.5 w-3.5" />}
                                                                    Connect
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>

                                                    <div className="flex items-start gap-2 px-1">
                                                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A8A094]" />
                                                        <p className="text-[11px] font-medium leading-relaxed text-[#A8A094]">
                                                            We only ever create, update, or cancel meeting events on your calendar —
                                                            never read your existing events. See the Privacy Policy for details.
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            {currentStep === 'review' && (
                                                <div className="space-y-4">
                                                    <ReviewCard
                                                        icon={<RoleIcon className="h-4 w-4 text-[#B85C38]" />}
                                                        title="About you"
                                                        onEdit={() => goToStep('about', -1)}
                                                        rows={[
                                                            ['Name', `${draft.initial ? draft.initial + ' ' : ''}${draft.firstName} ${draft.lastName}`.trim()],
                                                            ['Mobile', draft.mobileNumber],
                                                            ['Gender', draft.gender],
                                                            ['Email', user?.email || ''],
                                                        ]}
                                                    />
                                                    <ReviewCard
                                                        icon={isStudent ? <Hash className="h-4 w-4 text-[#B85C38]" /> : <BadgeCheck className="h-4 w-4 text-[#B85C38]" />}
                                                        title={isStudent ? 'Academic details' : 'Professional details'}
                                                        onEdit={() => goToStep('details', -1)}
                                                        rows={[
                                                            ...(isStudent
                                                                ? ([['Registration no.', draft.studentId]] as [string, string][])
                                                                : ([
                                                                    ['Designation', draft.designation],
                                                                    ['Employee ID', draft.facultyId],
                                                                    ['Date of joining', formatDate(draft.dateOfJoining)],
                                                                    ['Cabin / office', draft.cabinLocation || '—'],
                                                                ] as [string, string][])),
                                                            ['Department', draft.department === 'Others' ? draft.departmentOther : draft.department],
                                                            ['Specialisation', draft.specialisation === 'Others' ? draft.specialisationOther : draft.specialisation],
                                                        ]}
                                                    />

                                                    <div className="rounded-2xl border border-[#EAD9C4] bg-[#FBF4E8] p-4">
                                                        <div className="flex gap-2.5">
                                                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B08640]" />
                                                            <p className="text-xs font-medium leading-relaxed text-[#7C5F33]">
                                                                <span className="font-bold text-[#65491F]">One thing to know: </span>
                                                                upon submission, you will not be able to modify any of your profile details.
                                                                You hold full liability for any incorrect information entered and its consequences.
                                                            </p>
                                                        </div>
                                                        <div className="mt-3 flex items-start gap-2.5 border-t border-[#EAD9C4]/70 pt-3">
                                                            <button
                                                                type="button"
                                                                role="checkbox"
                                                                aria-checked={isChecked}
                                                                onClick={() => setIsChecked((v) => !v)}
                                                                className={cn(
                                                                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40',
                                                                    isChecked ? 'border-[#B85C38] bg-[#B85C38]' : 'border-[#D8CDBB] bg-white',
                                                                    errors.agreement && !isChecked && 'border-[#D26A55]'
                                                                )}
                                                            >
                                                                {isChecked && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                                                            </button>
                                                            <span
                                                                onClick={() => setIsChecked((v) => !v)}
                                                                className="cursor-pointer select-none text-xs font-semibold leading-snug text-[#5C554C]"
                                                            >
                                                                I verify that the entered details are accurate, and I accept full liability
                                                                for any consequences of incorrect information.{' '}
                                                                <span className="text-[#BE4D3A]">*</span>
                                                            </span>
                                                        </div>
                                                        {!isChecked && <FieldError message={errors.agreement} className="ml-8" />}
                                                    </div>

                                                    <div className="flex justify-center">
                                                        <TurnstileWidget onVerify={setTurnstileToken} />
                                                    </div>
                                                </div>
                                            )}
                                        </motion.div>
                                    </AnimatePresence>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Action bar zone (pinned) */}
                                    <div className="shrink-0 border-t border-[#EFE9DF] bg-[#FFFDF9] px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)] shadow-[0_-10px_20px_-14px_rgba(28,54,65,0.18)] sm:px-8 lg:px-0">
                                        {currentStep === 'welcome' ? (
                                            <button type="button" onClick={handleNext} className={cn(ctaClass, 'group w-full')}>
                                                Let's go
                                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                            </button>  
                                        ) : (
                                            <div className="flex items-center gap-2.5">
                                                <button
                                                    type="button"
                                                    onClick={handleBack}
                                                    aria-label="Back"
                                                    className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-[#E7E0D4] bg-white text-[#7A736A] transition-colors hover:border-[#C9BFAF] hover:text-[#2E2A26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40"
                                                >
                                                    <ArrowLeft className="h-4 w-4" />
                                                </button>
                                                {currentStep === 'review' ? (
                                                    <button
                                                        type="button"
                                                        onClick={handleSubmit}
                                                        disabled={isSubmitting}
                                                        className={cn(ctaClass, 'flex-1 disabled:opacity-60 disabled:hover:bg-[#B85C38]')}
                                                    >
                                                        {isSubmitting ? (
                                                            <>
                                                                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                                                Creating your profile…
                                                            </>
                                                        ) : (
                                                            'Create my profile'
                                                        )}
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={handleNext}
                                                        disabled={
                                                            (currentStep === 'calendar' && (calendarStatusQuery.isLoading || !calendarConnected)) ||
                                                            // G3: the registration-number field's validity depends on
                                                            // studentIdFormat, fetched async via useInstituteInfo (which
                                                            // fails silently on error) — block Continue past 'details'
                                                            // rather than let a still-loading fetch fall back to the
                                                            // generic 11-digit default and reject a valid submission.
                                                            (currentStep === 'details' && isStudent && instituteLoading) ||
                                                            (currentStep === 'about' && mobileGateActive && !mobileVerified)
                                                        }
                                                        className={cn(ctaClass, 'group flex-1 disabled:opacity-50 disabled:hover:bg-[#B85C38]')}
                                                    >
                                                        Continue
                                                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                            </div>
                        </div>
                    )}
                </div>
            </section>
        </motion.div>
    );
}

function ReviewCard({
    icon,
    title,
    onEdit,
    rows,
}: {
    icon: React.ReactNode;
    title: string;
    onEdit: () => void;
    rows: [string, string][];
}) {
    return (
        <div className="rounded-2xl bg-[#F7F3EC] p-4">
            <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#2E2A26]">
                    {icon} {title}
                </div>
                <button
                    type="button"
                    onClick={onEdit}
                    className="flex items-center gap-1 text-xs font-bold text-[#B85C38] hover:underline"
                >
                    <Pencil className="h-3 w-3" /> Edit
                </button>
            </div>
            <dl className="divide-y divide-[#E7E0D4]/70">
                {rows.map(([label, val]) => (
                    <div key={label} className="flex items-baseline justify-between gap-4 py-1.5">
                        <dt className="shrink-0 text-xs font-semibold text-[#A8A094]">{label}</dt>
                        <dd className="truncate text-[13px] font-semibold text-[#2E2A26]">{val || '—'}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

function SuccessScreen({ firstName, onDone }: { firstName: string; onDone: () => void }) {
    const phrases = [
        `You're all set${firstName ? `, ${firstName}` : ''}!`,
        'Your profile has been created.',
        'Taking you to your dashboard…',
    ];
    const [idx, setIdx] = useState(0);

    useEffect(() => {
        const timers = [
            window.setTimeout(() => setIdx(1), 1700),
            window.setTimeout(() => setIdx(2), 3200),
            window.setTimeout(onDone, 4600),
        ];
        return () => timers.forEach(clearTimeout);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="flex flex-1 flex-col items-center justify-center px-8 py-14 text-center">
            <DiplomaSigning className="w-[260px] sm:w-[290px]" />
            <div className="mt-5 flex h-16 flex-col items-center justify-start">
                <AnimatePresence mode="wait">
                    <motion.p
                        key={idx}
                        initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                        transition={{ duration: 0.3 }}
                        className="font-heading text-xl font-extrabold tracking-tight text-[#2E2A26]"
                    >
                        {phrases[idx]}
                    </motion.p>
                </AnimatePresence>
                {idx === 2 && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 flex gap-1">
                        {[0, 1, 2].map((i) => (
                            <motion.span
                                key={i}
                                className="h-1.5 w-1.5 rounded-full bg-[#B85C38]"
                                animate={{ opacity: [0.3, 1, 0.3] }}
                                transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
                            />
                        ))}
                    </motion.div>
                )}
            </div>
        </div>
    );
}
