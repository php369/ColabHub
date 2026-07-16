import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../../stores/authStore';
import { userService } from '../../services/userService';
import { DEPARTMENTS, SPECIALISATIONS, INITIALS, DESIGNATIONS, GENDERS, isStudentRole } from '../../utils/constants';
import { toast } from 'sonner';
import { useFormGuard } from '../../contexts/FormGuardContext';
import { useDraftForm } from '../../hooks/useDraftForm';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../ui/select";
import { Input } from "../ui/Input";
import { Label } from "../ui/label";
import { CompactDatePicker } from '../ui/CompactDatePicker';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    BadgeCheck,
    Briefcase,
    Building2,
    Check,
    Clock,
    GraduationCap,
    Hash,
    Lock,
    MapPin,
    Pencil,
    Phone,
    ShieldAlert,
    Sparkles,
} from 'lucide-react';
import { now, getLocalTimeZone } from "@internationalized/date";
import { cn } from '../../lib/utils';

interface UserOnboardingModalProps {
    isOpen: boolean;
}

const ONBOARDING_FORM_ID = 'user-onboarding';

type StepId = 'welcome' | 'about' | 'details' | 'review';
const STEPS: StepId[] = ['welcome', 'about', 'details', 'review'];
const DATA_STEPS: StepId[] = ['about', 'details', 'review'];

interface OnboardingDraft {
    firstName: string;
    lastName: string;
    mobileNumber: string;
    gender: string;
    department: string;
    departmentOther: string;
    specialisation: string;
    specialisationOther: string;
    studentIdSuffix: string;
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
    studentIdSuffix: '',
    initial: '',
    designation: '',
    facultyId: '',
    dateOfJoining: null,
    cabinLocation: '',
    stepIndex: 0,
};

/** Role-specific visual identity: students are indigo/violet, faculty carry the SRM amber/orange. */
interface RoleTheme {
    roleLabel: string;
    Icon: typeof GraduationCap;
    grad: string;
    glow: string;
    btn: string;
    btnShadow: string;
    text: string;
    softBg: string;
    focus: string;
    pillOn: string;
    orbA: string;
    orbB: string;
    dotA: string;
    dotB: string;
}

const STUDENT_THEME: RoleTheme = {
    roleLabel: 'Student profile',
    Icon: GraduationCap,
    grad: 'from-indigo-500 via-violet-500 to-purple-500',
    glow: 'shadow-indigo-500/30',
    btn: 'from-indigo-600 to-violet-600',
    btnShadow: 'shadow-indigo-600/25',
    text: 'text-indigo-600',
    softBg: 'bg-indigo-50',
    focus: 'focus-visible:ring-indigo-500/25 focus-visible:border-indigo-500',
    pillOn: 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/60',
    orbA: 'bg-indigo-300/50',
    orbB: 'bg-violet-300/40',
    dotA: 'bg-indigo-400',
    dotB: 'bg-violet-300',
};

const FACULTY_THEME: RoleTheme = {
    roleLabel: 'Faculty profile',
    Icon: Briefcase,
    grad: 'from-amber-500 via-orange-500 to-orange-600',
    glow: 'shadow-orange-500/30',
    btn: 'from-amber-600 to-orange-600',
    btnShadow: 'shadow-orange-600/25',
    text: 'text-orange-600',
    softBg: 'bg-orange-50',
    focus: 'focus-visible:ring-orange-500/25 focus-visible:border-orange-500',
    pillOn: 'border-orange-500 bg-orange-50 text-orange-700 ring-1 ring-orange-500/60',
    orbA: 'bg-amber-300/50',
    orbB: 'bg-orange-300/40',
    dotA: 'bg-amber-400',
    dotB: 'bg-orange-300',
};

const stepSpring = { type: 'spring' as const, stiffness: 420, damping: 38 };

export function UserOnboardingModal({ isOpen }: UserOnboardingModalProps) {
    const { user, updateUser } = useAuthStore();
    const isStudent = isStudentRole(user?.role);
    const t = isStudent ? STUDENT_THEME : FACULTY_THEME;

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
    const [isChecked, setIsChecked] = useState(false);
    const [direction, setDirection] = useState(1);
    // 'form' → 'success' (celebration sequence) → 'leaving' (fade out, then commit
    // the updated user, which unmounts the modal and reveals the dashboard).
    const [phase, setPhase] = useState<'form' | 'success' | 'leaving'>('form');
    const pendingUser = useRef<any>(null);

    const currentStep = STEPS[draft.stepIndex] ?? 'welcome';

    const set = <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
    };

    const goToStep = (id: StepId, dir: number) => {
        setDirection(dir);
        set('stepIndex', STEPS.indexOf(id));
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
        if (restored && (draft.stepIndex > 0 || draft.firstName || draft.mobileNumber)) {
            toast.info('Welcome back — we restored where you left off.');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!isOpen) return null;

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
            if (!draft.studentIdSuffix || !/^\d{11}$/.test(draft.studentIdSuffix)) {
                e.studentId = 'Registration number must be 11 digits after AP';
            }
        } else {
            if (!draft.designation) e.designation = 'Please pick one';
            if (!draft.facultyId.trim()) e.facultyId = 'Employee ID is required';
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
            goToStep('details', 1);
            return;
        }
        if (currentStep === 'details') {
            const e = getDetailsErrors();
            setErrors(e);
            if (Object.keys(e).length > 0) return;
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
            };

            if (isStudent) {
                profileData.studentId = `AP${draft.studentIdSuffix}`;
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
        review: {
            title: 'Everything look right?',
            subtitle: 'One last look before we create your profile.',
        },
    };

    const formatDate = (d: string | null) => {
        if (!d) return '—';
        const parsed = new Date(d);
        return Number.isNaN(parsed.getTime())
            ? d
            : parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    };

    const inputClass = (hasError?: string) =>
        cn(
            'h-11 rounded-xl border-slate-200 bg-white text-base sm:text-sm font-medium text-slate-800 placeholder:text-slate-400',
            t.focus,
            hasError && 'border-red-400'
        );

    const selectTriggerClass = (hasError?: string) =>
        cn(
            'h-11 rounded-xl bg-white text-base sm:text-sm font-medium',
            hasError ? 'border-red-400' : 'border-slate-200'
        );

    const RoleIcon = t.Icon;

    return (
        <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-title"
            className="fixed inset-0 z-[100] flex items-center justify-center sm:p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === 'leaving' ? 0 : 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            onAnimationComplete={() => {
                if (phase === 'leaving' && pendingUser.current) {
                    updateUser(pendingUser.current);
                }
            }}
        >
            {/* The real dashboard stays visible behind — just softened. */}
            <div className="absolute inset-0 bg-white/55 backdrop-blur-xl" />
            <div className={`pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full blur-3xl ${t.orbA}`} />
            <div className={`pointer-events-none absolute -bottom-32 -right-24 h-[28rem] w-[28rem] rounded-full blur-3xl ${t.orbB}`} />
            <div
                className="pointer-events-none absolute inset-0 opacity-[0.015] mix-blend-multiply"
                style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                }}
            />

            <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-[0_24px_80px_-16px_rgba(15,23,42,0.25)] ring-1 ring-slate-900/[0.06] sm:h-auto sm:max-h-[90vh] sm:w-full sm:max-w-[540px] sm:rounded-[1.75rem]"
            >
                {/* Signature hairline */}
                <div className={`absolute inset-x-0 top-0 z-10 h-1 bg-gradient-to-r ${t.grad}`} />

                {phase !== 'form' ? (
                    <SuccessScreen theme={t} firstName={firstName} onDone={() => setPhase('leaving')} />
                ) : (
                    <>
                        {currentStep !== 'welcome' && (
                            <div className="shrink-0 px-6 pb-1 pt-6 sm:px-8">
                                <div className="flex items-center justify-between">
                                    <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${t.softBg} ${t.text}`}>
                                        <RoleIcon className="h-3 w-3" />
                                        {t.roleLabel}
                                    </span>
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                        Step {stepNumber} of {DATA_STEPS.length}
                                    </span>
                                </div>
                                <div className="mt-3.5 flex gap-1.5">
                                    {DATA_STEPS.map((s, i) => (
                                        <div key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100">
                                            <motion.div
                                                className={`h-full rounded-full bg-gradient-to-r ${t.grad}`}
                                                initial={false}
                                                animate={{ width: i < stepNumber ? '100%' : '0%' }}
                                                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                                            />
                                        </div>
                                    ))}
                                </div>
                                <h2 id="onboarding-title" className="mt-4 font-heading text-xl font-extrabold tracking-tight text-slate-900 sm:text-[1.35rem]">
                                    {stepMeta[currentStep as Exclude<StepId, 'welcome'>].title}
                                </h2>
                                <p className="mt-1 text-[13px] font-medium text-slate-500">
                                    {stepMeta[currentStep as Exclude<StepId, 'welcome'>].subtitle}
                                </p>
                            </div>
                        )}

                        <div
                            className="flex-1 overflow-y-auto px-6 py-5 sm:px-8"
                            onKeyDown={handleStepKeyDown}
                        >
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
                                        <div className="flex flex-col items-center pb-2 pt-6 text-center sm:pt-8">
                                            <div className="relative mb-6">
                                                <motion.div
                                                    initial={{ scale: 0.6, opacity: 0 }}
                                                    animate={{ scale: 1, opacity: 1 }}
                                                    transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
                                                    className={`flex h-[4.25rem] w-[4.25rem] items-center justify-center rounded-[1.35rem] bg-gradient-to-br ${t.grad} shadow-lg ${t.glow}`}
                                                >
                                                    <RoleIcon className="h-8 w-8 text-white" />
                                                </motion.div>
                                                <motion.div
                                                    initial={{ scale: 0, rotate: -30 }}
                                                    animate={{ scale: 1, rotate: 0 }}
                                                    transition={{ type: 'spring', stiffness: 300, damping: 15, delay: 0.35 }}
                                                    className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-slate-900/5"
                                                >
                                                    <Sparkles className={`h-3.5 w-3.5 ${t.text}`} />
                                                </motion.div>
                                            </div>

                                            <p className={`text-sm font-bold ${t.text}`}>Hey there 👋</p>
                                            <h2 id="onboarding-title" className="mt-1.5 font-heading text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.7rem]">
                                                Let's set up your profile
                                            </h2>
                                            <p className="mx-auto mt-2.5 max-w-sm text-sm font-medium leading-relaxed text-slate-500">
                                                {isStudent
                                                    ? 'Your projects, team, meetings and grades all live here. Tell us a little about yourself and you\'re in.'
                                                    : 'Your proposals, applications, panels and meetings all live here. Tell us a little about yourself and you\'re in.'}
                                            </p>

                                            <div className="mt-5 flex items-center gap-2 rounded-full border border-slate-200/80 bg-white py-1.5 pl-2.5 pr-3.5 shadow-sm">
                                                <span className="relative flex h-2 w-2">
                                                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                                                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                                                </span>
                                                <span className="max-w-[16rem] truncate text-xs font-semibold text-slate-600">{user?.email}</span>
                                            </div>

                                            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                                                {[
                                                    { icon: Phone, label: 'Mobile number' },
                                                    isStudent
                                                        ? { icon: Hash, label: 'Registration no.' }
                                                        : { icon: BadgeCheck, label: 'Employee ID' },
                                                    { icon: Building2, label: 'Department' },
                                                ].map(({ icon: ChipIcon, label }) => (
                                                    <span
                                                        key={label}
                                                        className="flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-500 ring-1 ring-slate-200/70"
                                                    >
                                                        <ChipIcon className={`h-3 w-3 ${t.text}`} />
                                                        {label}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {currentStep === 'about' && (
                                        <div className="space-y-5">
                                            {!isStudent && (
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>How should we address you?</FieldLabel>
                                                    <PillGroup
                                                        options={INITIALS}
                                                        value={draft.initial}
                                                        onChange={(v) => set('initial', v)}
                                                        theme={t}
                                                        cols="grid-cols-4"
                                                        hasError={!!errors.initial}
                                                    />
                                                    <FieldError message={!draft.initial ? errors.initial : undefined} />
                                                </div>
                                            )}

                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>First name</FieldLabel>
                                                    <Input
                                                        autoFocus
                                                        value={draft.firstName}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            set('firstName', val.charAt(0).toUpperCase() + val.slice(1));
                                                        }}
                                                        placeholder="John"
                                                        className={inputClass(errors.firstName && !draft.firstName.trim() ? errors.firstName : undefined)}
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>Last name</FieldLabel>
                                                    <Input
                                                        value={draft.lastName}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            set('lastName', val.charAt(0).toUpperCase() + val.slice(1));
                                                        }}
                                                        placeholder="Doe"
                                                        className={inputClass(errors.lastName && !draft.lastName.trim() ? errors.lastName : undefined)}
                                                    />
                                                </div>
                                            </div>

                                            <div className="space-y-1.5">
                                                <FieldLabel required>Mobile number</FieldLabel>
                                                <div className="relative">
                                                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                                    <Input
                                                        type="tel"
                                                        inputMode="numeric"
                                                        value={draft.mobileNumber}
                                                        onChange={(e) => set('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10))}
                                                        placeholder="10-digit number"
                                                        className={cn(inputClass(errors.mobileNumber), 'pl-10 tracking-wide')}
                                                    />
                                                </div>
                                                <FieldError message={errors.mobileNumber} />
                                            </div>

                                            <div className="space-y-1.5">
                                                <FieldLabel required>Gender</FieldLabel>
                                                <PillGroup
                                                    options={GENDERS}
                                                    value={draft.gender}
                                                    onChange={(v) => set('gender', v)}
                                                    theme={t}
                                                    cols="grid-cols-3"
                                                    hasError={!!errors.gender}
                                                />
                                                <FieldError message={!draft.gender ? errors.gender : undefined} />
                                            </div>

                                            <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/60">
                                                <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                                <div className="min-w-0">
                                                    <p className="truncate text-[13px] font-semibold text-slate-600">{user?.email}</p>
                                                    <p className="text-[11px] font-medium text-slate-400">Institutional email, from your sign-in</p>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {currentStep === 'details' && (
                                        <div className="space-y-5">
                                            {isStudent ? (
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>Registration number</FieldLabel>
                                                    <div className="relative flex items-center">
                                                        <div className={`absolute left-1.5 flex h-8 select-none items-center rounded-lg px-2.5 text-sm font-extrabold ${t.softBg} ${t.text}`}>
                                                            AP
                                                        </div>
                                                        <Input
                                                            autoFocus
                                                            inputMode="numeric"
                                                            value={draft.studentIdSuffix}
                                                            onChange={(e) => set('studentIdSuffix', e.target.value.replace(/\D/g, '').slice(0, 11))}
                                                            placeholder="11 digits"
                                                            className={cn(inputClass(errors.studentId), 'pl-14 font-semibold tracking-widest')}
                                                        />
                                                    </div>
                                                    <FieldError message={errors.studentId} />
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="space-y-1.5">
                                                        <FieldLabel required>Designation</FieldLabel>
                                                        <PillGroup
                                                            options={DESIGNATIONS}
                                                            value={draft.designation}
                                                            onChange={(v) => set('designation', v)}
                                                            theme={t}
                                                            cols="grid-cols-2"
                                                            hasError={!!errors.designation}
                                                        />
                                                        <FieldError message={!draft.designation ? errors.designation : undefined} />
                                                    </div>
                                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
                                                        <div className="space-y-1.5">
                                                            <FieldLabel required>Employee ID</FieldLabel>
                                                            <Input
                                                                value={draft.facultyId}
                                                                onChange={(e) => set('facultyId', e.target.value)}
                                                                placeholder="Your employee ID"
                                                                className={inputClass(errors.facultyId && !draft.facultyId.trim() ? errors.facultyId : undefined)}
                                                            />
                                                            <FieldError message={!draft.facultyId.trim() ? errors.facultyId : undefined} />
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            <FieldLabel required>Date of joining</FieldLabel>
                                                            <CompactDatePicker
                                                                label=""
                                                                value={draft.dateOfJoining}
                                                                onChange={(v) => set('dateOfJoining', v)}
                                                                className={errors.dateOfJoining && !draft.dateOfJoining ? 'border-red-400' : ''}
                                                                hideTime={true}
                                                                disableMinValueDefault={true}
                                                                maxValue={now(getLocalTimeZone())}
                                                            />
                                                            <FieldError message={!draft.dateOfJoining ? errors.dateOfJoining : undefined} />
                                                        </div>
                                                    </div>
                                                </>
                                            )}

                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>Department</FieldLabel>
                                                    <Select value={draft.department} onValueChange={(v) => set('department', v)}>
                                                        <SelectTrigger className={selectTriggerClass(errors.department && !draft.department ? errors.department : undefined)}>
                                                            <SelectValue placeholder="Select department" />
                                                        </SelectTrigger>
                                                        <SelectContent className="z-[9999] rounded-xl border-slate-200 bg-white">
                                                            {DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                                        </SelectContent>
                                                    </Select>
                                                    {draft.department === 'Others' && (
                                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                                            <Input
                                                                value={draft.departmentOther}
                                                                onChange={(e) => set('departmentOther', e.target.value)}
                                                                placeholder="Please specify your department"
                                                                className={cn(inputClass(errors.departmentOther), 'mt-1.5')}
                                                            />
                                                        </motion.div>
                                                    )}
                                                </div>
                                                <div className="space-y-1.5">
                                                    <FieldLabel required>Specialisation</FieldLabel>
                                                    <Select value={draft.specialisation} onValueChange={(v) => set('specialisation', v)}>
                                                        <SelectTrigger className={selectTriggerClass(errors.specialisation && !draft.specialisation ? errors.specialisation : undefined)}>
                                                            <SelectValue placeholder="Select specialisation" />
                                                        </SelectTrigger>
                                                        <SelectContent className="z-[9999] rounded-xl border-slate-200 bg-white">
                                                            {SPECIALISATIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                                        </SelectContent>
                                                    </Select>
                                                    {draft.specialisation === 'Others' && (
                                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                                            <Input
                                                                value={draft.specialisationOther}
                                                                onChange={(e) => set('specialisationOther', e.target.value)}
                                                                placeholder="Please specify your specialisation"
                                                                className={cn(inputClass(errors.specialisationOther), 'mt-1.5')}
                                                            />
                                                        </motion.div>
                                                    )}
                                                </div>
                                            </div>

                                            {!isStudent && (
                                                <div className="space-y-1.5">
                                                    <FieldLabel>Cabin / office location</FieldLabel>
                                                    <div className="relative">
                                                        <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                                        <Input
                                                            value={draft.cabinLocation}
                                                            onChange={(e) => set('cabinLocation', e.target.value)}
                                                            placeholder="e.g. Block C, Room 204 (optional)"
                                                            maxLength={200}
                                                            className={cn(inputClass(), 'pl-10')}
                                                        />
                                                    </div>
                                                    <p className="text-[11px] font-medium text-slate-400">
                                                        Shown to students — you can change it anytime from Settings.
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {currentStep === 'review' && (
                                        <div className="space-y-4">
                                            <ReviewCard
                                                icon={<RoleIcon className={`h-4 w-4 ${t.text}`} />}
                                                title="About you"
                                                onEdit={() => goToStep('about', -1)}
                                                theme={t}
                                                rows={[
                                                    ['Name', `${draft.initial ? draft.initial + ' ' : ''}${draft.firstName} ${draft.lastName}`.trim()],
                                                    ['Mobile', draft.mobileNumber],
                                                    ['Gender', draft.gender],
                                                    ['Email', user?.email || ''],
                                                ]}
                                            />
                                            <ReviewCard
                                                icon={isStudent ? <Hash className={`h-4 w-4 ${t.text}`} /> : <BadgeCheck className={`h-4 w-4 ${t.text}`} />}
                                                title={isStudent ? 'Academic details' : 'Professional details'}
                                                onEdit={() => goToStep('details', -1)}
                                                theme={t}
                                                rows={[
                                                    ...(isStudent
                                                        ? ([['Registration no.', `AP${draft.studentIdSuffix}`]] as [string, string][])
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

                                            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4">
                                                <div className="flex gap-2.5">
                                                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                                                    <p className="text-xs font-medium leading-relaxed text-amber-800">
                                                        <span className="font-bold text-amber-900">One thing to know: </span>
                                                        upon submission, you will not be able to modify any of your profile details.
                                                        You hold full liability for any incorrect information entered and its consequences.
                                                    </p>
                                                </div>
                                                <div className="mt-3 flex items-start gap-2.5 border-t border-amber-200/60 pt-3">
                                                    <button
                                                        type="button"
                                                        role="checkbox"
                                                        aria-checked={isChecked}
                                                        onClick={() => setIsChecked((v) => !v)}
                                                        className={cn(
                                                            'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                                                            isChecked ? 'border-amber-600 bg-amber-600' : 'border-amber-300 bg-white',
                                                            errors.agreement && !isChecked && 'border-red-400'
                                                        )}
                                                    >
                                                        {isChecked && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                                                    </button>
                                                    <span
                                                        onClick={() => setIsChecked((v) => !v)}
                                                        className="cursor-pointer select-none text-xs font-semibold leading-snug text-slate-700"
                                                    >
                                                        I verify that the entered details are accurate, and I accept full liability
                                                        for any consequences of incorrect information.{' '}
                                                        <span className="text-red-500">*</span>
                                                    </span>
                                                </div>
                                                {!isChecked && <FieldError message={errors.agreement} className="ml-8 mt-1.5" />}
                                            </div>
                                        </div>
                                    )}
                                </motion.div>
                            </AnimatePresence>
                        </div>

                        <div className="shrink-0 border-t border-slate-100 px-6 pt-4 sm:px-8 pb-[max(env(safe-area-inset-bottom),1rem)] sm:pb-5">
                            {currentStep === 'welcome' ? (
                                <div className="space-y-2.5">
                                    <button
                                        type="button"
                                        onClick={handleNext}
                                        className={`group flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${t.btn} text-[15px] font-bold text-white shadow-lg ${t.btnShadow} transition-all hover:scale-[1.015] hover:brightness-110 active:scale-[0.985]`}
                                    >
                                        Let's go
                                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                    </button>
                                    <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400">
                                        <Clock className="h-3 w-3" />
                                        About a minute · saves as you type
                                    </p>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2.5">
                                    <button
                                        type="button"
                                        onClick={handleBack}
                                        aria-label="Back"
                                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
                                    >
                                        <ArrowLeft className="h-4 w-4" />
                                    </button>
                                    {currentStep === 'review' ? (
                                        <button
                                            type="button"
                                            onClick={handleSubmit}
                                            disabled={isSubmitting}
                                            className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${t.btn} text-[15px] font-bold text-white shadow-lg ${t.btnShadow} transition-all hover:scale-[1.015] hover:brightness-110 active:scale-[0.985] disabled:opacity-60 disabled:hover:scale-100 disabled:hover:brightness-100`}
                                        >
                                            {isSubmitting ? (
                                                <>
                                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                                    Creating your profile…
                                                </>
                                            ) : (
                                                <>
                                                    <Sparkles className="h-4 w-4" />
                                                    Create my profile
                                                </>
                                            )}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={handleNext}
                                            className={`group flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r ${t.btn} text-[15px] font-bold text-white shadow-lg ${t.btnShadow} transition-all hover:scale-[1.015] hover:brightness-110 active:scale-[0.985]`}
                                        >
                                            Continue
                                            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </>
                )}
            </motion.div>
        </motion.div>
    );
}

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
    return (
        <Label className="text-[13px] font-semibold text-slate-700">
            {children} {required && <span className="text-red-500">*</span>}
        </Label>
    );
}

function FieldError({ message, className }: { message?: string; className?: string }) {
    if (!message) return null;
    return (
        <p className={cn('flex items-center gap-1 text-xs font-semibold text-red-500', className)}>
            <AlertCircle className="h-3 w-3 shrink-0" /> {message}
        </p>
    );
}

function PillGroup({
    options,
    value,
    onChange,
    theme,
    cols,
    hasError,
}: {
    options: readonly string[];
    value: string;
    onChange: (v: string) => void;
    theme: RoleTheme;
    cols: string;
    hasError?: boolean;
}) {
    return (
        <div className={`grid gap-2 ${cols}`}>
            {options.map((option) => {
                const selected = value === option;
                return (
                    <button
                        key={option}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange(option)}
                        className={cn(
                            'flex h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm font-semibold transition-all',
                            selected
                                ? theme.pillOn
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                            hasError && !value && 'border-red-300'
                        )}
                    >
                        {selected && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />}
                        <span className="truncate">{option}</span>
                    </button>
                );
            })}
        </div>
    );
}

function ReviewCard({
    icon,
    title,
    onEdit,
    rows,
    theme,
}: {
    icon: React.ReactNode;
    title: string;
    onEdit: () => void;
    rows: [string, string][];
    theme: RoleTheme;
}) {
    return (
        <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
            <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                    {icon} {title}
                </div>
                <button
                    type="button"
                    onClick={onEdit}
                    className={`flex items-center gap-1 text-xs font-bold ${theme.text} hover:underline`}
                >
                    <Pencil className="h-3 w-3" /> Edit
                </button>
            </div>
            <dl className="divide-y divide-slate-200/60">
                {rows.map(([label, val]) => (
                    <div key={label} className="flex items-baseline justify-between gap-4 py-1.5">
                        <dt className="shrink-0 text-xs font-semibold text-slate-400">{label}</dt>
                        <dd className="truncate text-[13px] font-semibold text-slate-800">{val || '—'}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

/** Fixed particle-burst offsets for the success moment (px from the check's center). */
const BURST = [
    { x: -68, y: -34 }, { x: -48, y: 48 }, { x: -20, y: -66 }, { x: 14, y: 68 },
    { x: 34, y: -58 }, { x: 62, y: -18 }, { x: 66, y: 30 }, { x: -70, y: 10 },
    { x: 0, y: -76 }, { x: 46, y: 56 },
];

function SuccessScreen({
    theme,
    firstName,
    onDone,
}: {
    theme: RoleTheme;
    firstName: string;
    onDone: () => void;
}) {
    const phrases = [
        `You're all set${firstName ? `, ${firstName}` : ''}!`,
        'Your profile has been created.',
        'Taking you to your dashboard…',
    ];
    const [idx, setIdx] = useState(0);

    useEffect(() => {
        const timers = [
            window.setTimeout(() => setIdx(1), 1300),
            window.setTimeout(() => setIdx(2), 2600),
            window.setTimeout(onDone, 3900),
        ];
        return () => timers.forEach(clearTimeout);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="flex min-h-[24rem] flex-1 flex-col items-center justify-center px-8 py-14 text-center">
            <div className="relative mb-8">
                <motion.span
                    className={`absolute inset-0 rounded-full ${theme.softBg}`}
                    animate={{ scale: [1, 2], opacity: [0.7, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
                />
                {BURST.map((p, i) => (
                    <motion.span
                        key={i}
                        className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full ${i % 2 ? theme.dotA : theme.dotB}`}
                        initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                        animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.3 }}
                        transition={{ delay: 0.35, duration: 0.9, ease: 'easeOut' }}
                    />
                ))}
                <motion.div
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 17 }}
                    className={`relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br ${theme.grad} shadow-xl ${theme.glow}`}
                >
                    <svg viewBox="0 0 24 24" className="h-9 w-9">
                        <motion.path
                            d="M5 13l4 4L19 7"
                            fill="none"
                            stroke="white"
                            strokeWidth={2.5}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ delay: 0.2, duration: 0.45, ease: 'easeOut' }}
                        />
                    </svg>
                </motion.div>
            </div>

            <div className="flex h-16 flex-col items-center justify-start">
                <AnimatePresence mode="wait">
                    <motion.p
                        key={idx}
                        initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                        transition={{ duration: 0.3 }}
                        className="font-heading text-xl font-extrabold tracking-tight text-slate-900"
                    >
                        {phrases[idx]}
                    </motion.p>
                </AnimatePresence>
                {idx === 2 && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="mt-3 flex gap-1"
                    >
                        {[0, 1, 2].map((i) => (
                            <motion.span
                                key={i}
                                className={`h-1.5 w-1.5 rounded-full ${theme.dotA}`}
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
