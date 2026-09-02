import { Link } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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
import { TurnstileWidget, TURNSTILE_ENABLED } from '../common/TurnstileWidget';
import { formatOtpCountdown } from '../../utils/mobileOtpResendCooldown';
import { FieldError, FloatingDateField, FloatingInput, FloatingSelect, GroupLabel, PillGroup } from './onboarding/fields';
import { useFunnelStepTransition } from './onboarding/funnelStepTransition';
import { MaskedIdInput } from './onboarding/MaskedIdInput';
import { ClusterHero, ContextBand, DiplomaSigning, JourneyScene } from './onboarding/illustrations';
import { FunnelOtpPanel } from './onboarding/FunnelOtpPanel';
import { Wordmark } from '../common/Wordmark';
import { buildIdFormatPattern } from '../../utils/idFormatMask';
import {
    DEFAULT_MOBILE_NATIONAL_LENGTH,
    funnelBackButtonClass,
    funnelCtaInlineClass,
    funnelCtaPrimary,
    mobileNationalPattern,
} from '../../utils/funnelTheme';

interface UserOnboardingModalProps {
    isOpen: boolean;
}

const ONBOARDING_FORM_ID = 'user-onboarding';

type StepId = 'welcome' | 'about' | 'details' | 'calendar' | 'review';

const JOURNEY_STEP_WITH_CALENDAR: Record<StepId, number> = {
    welcome: 0, about: 1, details: 2, calendar: 3, review: 4,
};
const JOURNEY_STEP_VIEW_ONLY: Record<StepId, number> = {
    welcome: 0, about: 1, details: 2, calendar: 2, review: 3,
};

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

/** Fallback while studentIdFormat hasn't loaded yet, or predates the mask migration. */
const DEFAULT_STUDENT_ID_MASK = '#'.repeat(11);

export function UserOnboardingModal({ isOpen }: UserOnboardingModalProps) {
    const { user, updateUser } = useAuthStore();
    const isStudent = isStudentRole(user?.role);
    const isViewOnly = user?.role === 'view-only';
    const { instituteName, isLoading: instituteLoading, studentIdFormat, facultyIdFormat, mobileVerificationEnabled, mobileCountryCode } = useInstituteInfo();
    const instituteLabel = instituteLoading ? 'your institution' : instituteName;
    const mobileNationalLen = DEFAULT_MOBILE_NATIONAL_LENGTH;
    const mobileValidPattern = useMemo(() => mobileNationalPattern(mobileNationalLen), [mobileNationalLen]);
    const dialPrefix = mobileCountryCode?.trim() || undefined;
    // G13: only gates the flow once real Meta credentials + an approved
    // template exist server-side — ships disabled (no UI, no gate) otherwise.
    const mobileGateActive = Boolean(mobileVerificationEnabled);
    const [turnstileToken, setTurnstileToken] = useState<string | undefined>();
    const [turnstileFailed, setTurnstileFailed] = useState(false);
    // Verification is satisfied when Turnstile isn't configured, its script
    // failed to load (fail-open, same as the widget's own no-op contract), or
    // a token has come back.
    const turnstileSatisfied = !TURNSTILE_ENABLED || turnstileFailed || Boolean(turnstileToken);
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
    // flow as CalendarConnectCard, but consent runs in a popup (not a full-page
    // redirect) so this modal never unmounts mid-onboarding. The popup posts
    // `code`+`state` back (see CalendarCallbackPage's popup branch); the exchange
    // runs here, and success flips the cached status with no refetch.
    const queryClient = useQueryClient();
    const calendarStatusQuery = useApiQuery<{ connected: boolean }>(
        queryKeys.settings.calendarStatus(),
        () => api.get('/google-calendar/status'),
        { enabled: isOpen && !isViewOnly }
    );
    const calendarConnected = calendarStatusQuery.data?.connected ?? false;
    const calendarPopupRef = useRef<Window | null>(null);
    const calendarMsgHandledRef = useRef(false);
    const [calendarConnecting, setCalendarConnecting] = useState(false);

    const exchangeCalendar = useApiMutation<unknown, { code: string; state: string }>(
        (vars) => api.post('/google-calendar/exchange', vars),
        {
            errorToast: false,
            onSuccess: () => {
                queryClient.setQueryData(queryKeys.settings.calendarStatus(), { connected: true });
                setCalendarConnecting(false);
                toast.success('Google Calendar connected');
            },
            onError: () => {
                setCalendarConnecting(false);
                toast.error('Could not finish connecting Google Calendar. Please try again.');
            },
        }
    );
    const connectCalendar = useApiMutation<{ url: string }, void>(
        () => api.get('/google-calendar/connect'),
        {
            errorToast: false,
            onSuccess: (data) => {
                const popup = calendarPopupRef.current;
                if (data?.url && popup && !popup.closed) {
                    popup.location.href = data.url;
                } else {
                    popup?.close();
                    calendarPopupRef.current = null;
                    setCalendarConnecting(false);
                    toast.error('Failed to start Google Calendar connection');
                }
            },
            onError: () => {
                calendarPopupRef.current?.close();
                calendarPopupRef.current = null;
                setCalendarConnecting(false);
                toast.error('Failed to start Google Calendar connection');
            },
        }
    );

    // Opened synchronously on click (before the async /connect round-trip) so a
    // popup blocker doesn't catch it; the URL is filled in once /connect resolves.
    const startCalendarConnect = () => {
        if (calendarConnecting) return;
        const popup = window.open('about:blank', 'cal_oauth', 'popup,width=520,height=640');
        if (!popup) {
            toast.error('Allow pop-ups for this site to connect Google Calendar.');
            return;
        }
        calendarPopupRef.current = popup;
        calendarMsgHandledRef.current = false;
        setCalendarConnecting(true);
        connectCalendar.mutate();
    };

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
    // Terms/Privacy consent on the review step — a pure client-side gate, same
    // as the institute-onboarding wizard's final-step checkbox (not persisted
    // in the autosaved draft, so a restored mid-session draft re-asks).
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const funnel = useFunnelStepTransition();
    // 'form' → 'success' (diploma-signing sequence) → 'leaving' (fade out, then
    // commit the updated user, which unmounts the modal and reveals the dashboard).
    const [phase, setPhase] = useState<'form' | 'success' | 'leaving'>('form');
    const pendingUser = useRef<any>(null);

    const currentStep = STEPS[draft.stepIndex] ?? 'welcome';

    const set = <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
    };

    const goToStep = (id: StepId, dir: number) => {
        funnel.beginTransition(dir, currentStep, id, () => set('stepIndex', STEPS.indexOf(id)));
    };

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

    // OTP-verified is server truth (User.mobileVerified) — re-seed it from the
    // freshly-booted user so a mid-onboarding remount (token refresh, an
    // accidental tab close) doesn't force a re-verify of a number that's already
    // confirmed. The number is persisted server-side by handleSendOtp, so the
    // draft value matches unless the user edited it after returning.
    const seededVerified = useRef(false);
    useEffect(() => {
        if (seededVerified.current || !isOpen) return;
        seededVerified.current = true;
        if (mobileGateActive && user?.mobileVerified && user.mobileNumber && user.mobileNumber === draft.mobileNumber) {
            setVerifiedNumber(draft.mobileNumber);
        }
    }, [isOpen, mobileGateActive, user?.mobileVerified, user?.mobileNumber, draft.mobileNumber]);

    // Consent popup handshake: it posts { code, state } back here, we run the
    // exchange in this authenticated window.
    useEffect(() => {
        if (!isOpen) return undefined;
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            if (event.data?.source !== 'cal_oauth' || calendarMsgHandledRef.current) return;
            calendarMsgHandledRef.current = true;
            calendarPopupRef.current?.close();
            calendarPopupRef.current = null;
            const { code, state, error } = event.data as { code?: string; state?: string; error?: string };
            if (error || !code || !state) {
                setCalendarConnecting(false);
                if (error && error !== 'access_denied') toast.error('Google Calendar connection failed.');
                return;
            }
            exchangeCalendar.mutate({ code, state });
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [isOpen, exchangeCalendar.mutate]);

    // If the user dismisses the consent popup without granting, drop the spinner
    // back to the idle "Connect" state instead of waiting forever.
    useEffect(() => {
        if (!calendarConnecting) return undefined;
        const iv = window.setInterval(() => {
            if (calendarPopupRef.current?.closed && !calendarMsgHandledRef.current) {
                calendarPopupRef.current = null;
                setCalendarConnecting(false);
            }
        }, 500);
        return () => window.clearInterval(iv);
    }, [calendarConnecting]);

    if (!isOpen) return null;

    // The number lives in draft (local) until final submit — OTP send needs
    // it on the User doc first (mobileOtpService reads the saved profile,
    // not request-body overrides), so this persists it a step early via the
    // same PATCH /me the final submit uses.
    const handleSendOtp = async () => {
        if (otpCooldownSec > 0 || isSavingNumber || sendOtpMutation.isPending) return;
        if (!mobileValidPattern.test(draft.mobileNumber)) {
            setErrors((e) => ({ ...e, mobileNumber: `Mobile number must be ${mobileNationalLen} digits` }));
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
        if (!draft.mobileNumber || !mobileValidPattern.test(draft.mobileNumber)) {
            e.mobileNumber = `Mobile number must be ${mobileNationalLen} digits`;
        }
        if (!draft.gender) e.gender = 'Select an option';
        if (!isStudent && !draft.initial) e.initial = 'Select an option';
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
            if (!draft.designation) e.designation = 'Select an option';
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
        const e: Record<string, string> = {};
        if (!isChecked) e.agreement = 'Confirm your details are accurate before continuing';
        if (!agreedToTerms) e.terms = 'Agree to the Terms of Service and Privacy Policy to continue';
        return e;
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
            toast.error(reviewErrors.terms && !reviewErrors.agreement
                ? 'Please agree to the Terms of Service and Privacy Policy'
                : 'Please confirm the details above before submitting');
            return;
        }
        if (!turnstileSatisfied) {
            toast.error('Please complete the verification challenge to continue');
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
            title: 'About you',
            subtitle: 'This is how you\'ll appear across the portal.',
        },
        details: {
            title: isStudent ? 'Academic details' : 'Professional details',
            subtitle: isStudent
                ? `Enter your registration number and department as they appear on your records${firstName ? `, ${firstName}` : ''}.`
                : `Your role, employee ID, and department — so students know who you are${firstName ? `, ${firstName}` : ''}.`,
        },
        calendar: {
            title: 'Connect Google Calendar',
            subtitle: isStudent
                ? 'Meeting invites from your mentor and project group sync to the calendar you already use.'
                : 'Meeting invites you send to students sync automatically — no extra step per meeting.',
        },
        review: {
            title: 'Review your profile',
            subtitle: 'Check everything looks correct before you submit.',
        },
    };

    const journeyStepMap = isViewOnly ? JOURNEY_STEP_VIEW_ONLY : JOURNEY_STEP_WITH_CALENDAR;
    const journeyLabels = isViewOnly
        ? (['About you', isStudent ? 'Academics' : 'Your role', 'Review'] as const)
        : (['About you', isStudent ? 'Academics' : 'Your role', 'Calendar', 'Review'] as const);
    const journeyStep = phase !== 'form' ? (isViewOnly ? 4 : 5) : journeyStepMap[currentStep];
    const captions: Record<string, string> = {
        welcome: 'Every great project begins with a hello.',
        about: 'First, the person behind the profile.',
        details: isStudent ? 'Your identity on campus.' : `Your role at ${instituteLabel}.`,
        calendar: 'Keep meetings in sync.',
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

    const otpResendHint = otpLocked
        ? null
        : `${otpAttemptsLeft} resend${otpAttemptsLeft === 1 ? '' : 's'} left before a 6-hour wait.`;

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
                    <Wordmark tone="inverse" />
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
                            <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden lg:max-h-[calc(100dvh-5rem)] lg:max-w-[520px] lg:flex-none">
                                    <AnimatePresence mode="wait" custom={funnel.direction}>
                                        <motion.div
                                            key={currentStep}
                                            custom={funnel.direction}
                                            variants={funnel.stepVariants}
                                            initial="enter"
                                            animate="center"
                                            exit="exit"
                                            transition={funnel.stepTransition}
                                            className={funnel.stepPanelClassName}
                                        >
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
                                                                    transition={{ type: 'tween', duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
                                                                />
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <h2 id="onboarding-step-title" className="mt-5 font-heading text-[1.4rem] font-bold tracking-tight text-[#2E2A26] sm:text-2xl">
                                                        {stepMeta[currentStep as Exclude<StepId, 'welcome'>].title}
                                                    </h2>
                                                    <p className="mt-1 text-[13.5px] font-medium text-[#7A736A]">
                                                        {stepMeta[currentStep as Exclude<StepId, 'welcome'>].subtitle}
                                                    </p>
                                                </div>
                                            )}

                                            <div className={cn(funnel.scrollZoneClassName, currentStep === 'welcome' && 'flex flex-col')}>
                                                <div className={cn('w-full', currentStep === 'welcome' && 'my-auto')}>
                                            {currentStep === 'welcome' && (
                                                <div className="flex flex-col items-center pb-2 pt-5 text-center lg:pt-0">
                                                    <ClusterHero className="w-[240px] sm:w-[264px]" />
                                                    <h1 id="onboarding-title" className="mt-5 font-heading text-[1.7rem] font-bold leading-tight tracking-tight text-[#2E2A26] sm:text-3xl">
                                                        Set up your profile
                                                    </h1>
                                                    <p className="mx-auto mt-2.5 max-w-sm text-sm font-medium leading-relaxed text-[#7A736A]">
                                                        {isStudent
                                                            ? 'Your projects, team, meetings, and grades live here. Add your official details to get started — about 3 minutes.'
                                                            : 'Your proposals, applications, panels, and meetings live here. Add your official details to get started — about 3 minutes.'}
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
                                                            Use the same name, ID, and department as your institution&apos;s records. These details cannot be changed after you submit.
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

                                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                                                        label={dialPrefix ? `Mobile number (${dialPrefix})` : 'Mobile number'}
                                                        type="tel"
                                                        inputMode="numeric"
                                                        prefix={dialPrefix}
                                                        value={draft.mobileNumber}
                                                        onChange={(e) => {
                                                            set('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, mobileNationalLen));
                                                            if (mobileGateActive) {
                                                                setOtpStage('idle');
                                                                setOtpCode('');
                                                                setOtpVerifyError(null);
                                                            }
                                                        }}
                                                        className="tracking-wide"
                                                        error={errors.mobileNumber && !mobileValidPattern.test(draft.mobileNumber) ? errors.mobileNumber : undefined}
                                                    />

                                                    {mobileGateActive && (
                                                        <FunnelOtpPanel
                                                            verified={mobileVerified}
                                                            verifiedLabel="Mobile number verified"
                                                            stage={otpStage}
                                                            sendIcon={<ShieldAlert className="h-3.5 w-3.5" />}
                                                            sendLabel="Send verification code"
                                                            sentHint="Enter the 6-digit code we sent by SMS"
                                                            code={otpCode}
                                                            onCodeChange={(v) => {
                                                                setOtpCode(v);
                                                                setOtpVerifyError(null);
                                                            }}
                                                            onSend={() => void handleSendOtp()}
                                                            onVerify={handleVerifyOtp}
                                                            sendPending={isSavingNumber || sendOtpMutation.isPending}
                                                            verifyPending={verifyOtpMutation.isPending}
                                                            sendDisabled={!mobileValidPattern.test(draft.mobileNumber) || otpCooldownSec > 0 || otpLocked}
                                                            verifyDisabled={otpLocked}
                                                            resendDisabled={isSavingNumber || sendOtpMutation.isPending || otpCooldownSec > 0 || otpLocked}
                                                            sendError={otpSendError}
                                                            verifyError={otpVerifyError}
                                                            cooldownSec={otpCooldownSec}
                                                            resendHint={otpResendHint}
                                                            lockoutMessage={
                                                                otpLocked && otpCooldownSec > 0
                                                                    ? `Too many codes requested — try again in ${formatOtpCountdown(otpCooldownSec)}.`
                                                                    : otpStage === 'idle' && otpCooldownSec > 0 && !otpLocked
                                                                        ? `You can request another code in ${formatOtpCountdown(otpCooldownSec)}.`
                                                                        : null
                                                            }
                                                        />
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
                                                            <p className="text-[11px] font-medium text-[#A8A094]">Institutional email (from sign-in)</p>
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
                                                                ? 'Meetings with your faculty mentor and project group are scheduled through Google Calendar — connecting now means every invite lands where you already look.'
                                                                : 'Meetings you schedule with students sync through Google Calendar — connecting now sends invites automatically.'}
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
                                                                    onClick={startCalendarConnect}
                                                                    disabled={calendarConnecting || calendarStatusQuery.isLoading}
                                                                    className={cn(funnelCtaInlineClass, 'shrink-0 px-4')}
                                                                >
                                                                    {calendarConnecting
                                                                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                        : <CalendarDays className="h-3.5 w-3.5" />}
                                                                    {calendarConnecting ? 'Waiting…' : 'Connect'}
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>

                                                    <div className="flex items-start gap-2 px-1">
                                                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A8A094]" />
                                                        <p className="text-[11px] font-medium leading-relaxed text-[#A8A094]">
                                                            We only create, update, or cancel meeting events — never read your existing calendar.{' '}
                                                            <Link to="/privacy" className="font-semibold text-[#7A736A] underline decoration-dotted underline-offset-2 hover:text-[#2E2A26]">
                                                                Privacy Policy
                                                            </Link>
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
                                                            <p id="onboarding-agreement-notice" className="text-xs font-medium leading-relaxed text-[#7C5F33]">
                                                                <span className="font-bold text-[#65491F]">Before you submit: </span>
                                                                profile details are locked after submission and cannot be edited.
                                                            </p>
                                                        </div>
                                                        <div className="mt-3 flex items-start gap-2.5 border-t border-[#EAD9C4]/70 pt-3">
                                                            <button
                                                                type="button"
                                                                role="checkbox"
                                                                aria-checked={isChecked}
                                                                aria-describedby="onboarding-agreement-notice"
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
                                                                I confirm these details are accurate and match my institution&apos;s records.{' '}
                                                                <span className="text-[#BE4D3A]">*</span>
                                                            </span>
                                                        </div>
                                                        {!isChecked && <FieldError message={errors.agreement} className="ml-8" />}
                                                        <div className="mt-3 flex items-start gap-2.5 border-t border-[#EAD9C4]/70 pt-3">
                                                            <button
                                                                type="button"
                                                                role="checkbox"
                                                                aria-checked={agreedToTerms}
                                                                onClick={() => setAgreedToTerms((v) => !v)}
                                                                className={cn(
                                                                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85C38]/40',
                                                                    agreedToTerms ? 'border-[#B85C38] bg-[#B85C38]' : 'border-[#D8CDBB] bg-white',
                                                                    errors.terms && !agreedToTerms && 'border-[#D26A55]'
                                                                )}
                                                            >
                                                                {agreedToTerms && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                                                            </button>
                                                            <span className="select-none text-xs font-semibold leading-snug text-[#5C554C]">
                                                                I agree to the{' '}
                                                                <Link
                                                                    to="/terms"
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="font-bold text-[#B85C38] underline decoration-dotted underline-offset-2 hover:text-[#2E2A26]"
                                                                >
                                                                    Terms of Service
                                                                </Link>{' '}
                                                                and{' '}
                                                                <Link
                                                                    to="/privacy"
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="font-bold text-[#B85C38] underline decoration-dotted underline-offset-2 hover:text-[#2E2A26]"
                                                                >
                                                                    Privacy Policy
                                                                </Link>.{' '}
                                                                <span className="text-[#BE4D3A]">*</span>
                                                            </span>
                                                        </div>
                                                        {!agreedToTerms && <FieldError message={errors.terms} className="ml-8" />}
                                                    </div>

                                                    <div className="flex justify-center">
                                                        <TurnstileWidget
                                                            onVerify={setTurnstileToken}
                                                            onError={() => setTurnstileFailed(true)}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                                </div>
                                            </div>
                                        </motion.div>
                                    </AnimatePresence>

                                    {/* Action bar zone (pinned) */}
                                    <div className="shrink-0 border-t border-[#EFE9DF] bg-[#FFFDF9] px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)] shadow-[0_-10px_20px_-14px_rgba(28,54,65,0.18)] sm:px-8 lg:px-0">
                                        {currentStep === 'welcome' ? (
                                            <button type="button" onClick={handleNext} className={funnelCtaPrimary('group w-full')}>
                                                Get started
                                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                            </button>  
                                        ) : (
                                            <div className="flex items-center gap-2.5">
                                                <button
                                                    type="button"
                                                    onClick={handleBack}
                                                    aria-label="Back"
                                                    className={funnelBackButtonClass}
                                                >
                                                    <ArrowLeft className="h-4 w-4" />
                                                </button>
                                                {currentStep === 'review' ? (
                                                    <button
                                                        type="button"
                                                        onClick={handleSubmit}
                                                        disabled={isSubmitting || !isChecked || !agreedToTerms || !turnstileSatisfied}
                                                        className={funnelCtaPrimary('flex-1 disabled:opacity-60 disabled:hover:bg-[#B85C38]')}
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
                                                            (currentStep === 'details' && isStudent && instituteLoading) ||
                                                            (currentStep === 'about' && mobileGateActive && !mobileVerified)
                                                        }
                                                        className={funnelCtaPrimary('group flex-1 disabled:opacity-50 disabled:hover:bg-[#B85C38]')}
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
                <div className="flex items-center gap-2 text-sm font-bold text-[#2E2A26]">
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
        'Your profile is ready.',
        'Opening your dashboard…',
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
                        className="font-heading text-xl font-bold tracking-tight text-[#2E2A26]"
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
