import { useEffect, useState } from 'react';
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
import { Button } from "../ui/Button";
import { Label } from "../ui/label";
import { Progress } from "../ui/Progress";
import { CompactDatePicker } from '../ui/CompactDatePicker';
import {
    AlertCircle,
    ArrowLeft,
    ArrowRight,
    Briefcase,
    CheckCircle2,
    Clock,
    GraduationCap,
    Pencil,
    Sparkles,
    UserRound,
} from 'lucide-react';
import { now, getLocalTimeZone } from "@internationalized/date";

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

const fieldTransition = { duration: 0.18 };

export function UserOnboardingModal({ isOpen }: UserOnboardingModalProps) {
    const { user, updateUser } = useAuthStore();
    const isStudent = isStudentRole(user?.role);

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
        if (!draft.gender) e.gender = 'Gender is required';
        if (!isStudent && !draft.initial) e.initial = 'Initial is required';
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
            if (!draft.designation) e.designation = 'Designation is required';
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
                updateUser(updatedUser);
                clearDraft();
                toast.success(`Welcome, ${updatedUser.firstName || updatedUser.name}!`);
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
    const stepMeta: Record<Exclude<StepId, 'welcome'>, { title: string; subtitle: string }> = {
        about: { title: 'About you', subtitle: 'Basic contact details for your profile' },
        details: {
            title: isStudent ? 'Academic details' : 'Professional details',
            subtitle: isStudent
                ? 'Your registration, department and specialisation'
                : 'Your role, department and where students can find you',
        },
        review: { title: 'Review & confirm', subtitle: 'Check everything looks right before you submit' },
    };

    const formatDate = (d: string | null) => {
        if (!d) return '—';
        const parsed = new Date(d);
        return Number.isNaN(parsed.getTime())
            ? d
            : parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-md sm:p-4">
                <motion.div
                    initial={{ opacity: 0, scale: 0.97, y: 16 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: 16 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-xl sm:rounded-[2rem] sm:border sm:border-slate-200"
                >
                    {currentStep !== 'welcome' && (
                        <div className="shrink-0 border-b border-slate-100 px-6 pb-4 pt-6 sm:px-10 sm:pt-8">
                            <div className="mb-3 flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wide text-slate-400">
                                    Step {stepNumber} of {DATA_STEPS.length}
                                </span>
                                <span className="text-xs font-semibold text-slate-400">
                                    {Math.round((stepNumber / DATA_STEPS.length) * 100)}%
                                </span>
                            </div>
                            <Progress value={stepNumber} max={DATA_STEPS.length} className="h-1.5" />
                            <h2 className="mt-4 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                                {stepMeta[currentStep as Exclude<StepId, 'welcome'>].title}
                            </h2>
                            <p className="mt-1 text-sm font-medium text-slate-500">
                                {stepMeta[currentStep as Exclude<StepId, 'welcome'>].subtitle}
                            </p>
                        </div>
                    )}

                    <div
                        className="flex-1 overflow-y-auto px-6 py-6 sm:px-10 sm:py-8"
                        onKeyDown={handleStepKeyDown}
                    >
                        <AnimatePresence mode="wait" custom={direction}>
                            <motion.div
                                key={currentStep}
                                custom={direction}
                                initial={{ opacity: 0, x: direction > 0 ? 24 : -24 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: direction > 0 ? -24 : 24 }}
                                transition={fieldTransition}
                            >
                                {currentStep === 'welcome' && (
                                    <div className="flex flex-col items-center py-6 text-center sm:py-10">
                                        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/10">
                                            <Sparkles className="h-8 w-8 text-primary" />
                                        </div>
                                        <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                                            Welcome to the SRMAP Project Portal
                                        </h2>
                                        <p className="mx-auto mt-3 max-w-sm text-sm font-medium leading-relaxed text-slate-500 sm:text-base">
                                            Let's get your profile set up so faculty, coordinators and teammates can find
                                            you. It only takes a couple of minutes.
                                        </p>
                                        <div className="mt-6 flex items-center gap-2 rounded-full bg-slate-50 px-4 py-2 text-xs font-bold text-slate-500">
                                            <Clock className="h-3.5 w-3.5" />
                                            Takes about 2–3 minutes
                                        </div>
                                        <div className="mt-8 grid w-full gap-2 text-left">
                                            {[
                                                isStudent ? 'Your AP registration number' : 'Your employee ID & designation',
                                                'A 10-digit mobile number we can reach you on',
                                                'Your department & specialisation',
                                            ].map((item) => (
                                                <div
                                                    key={item}
                                                    className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                                                >
                                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                                                    <span className="text-sm font-semibold text-slate-600">{item}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {currentStep === 'about' && (
                                    <div className="space-y-6">
                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
                                            {!isStudent && (
                                                <div className="space-y-2 sm:col-span-3">
                                                    <Label className="ml-1 text-sm font-bold text-slate-700">
                                                        Initial <span className="text-red-500">*</span>
                                                    </Label>
                                                    <Select value={draft.initial} onValueChange={(v) => set('initial', v)}>
                                                        <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.initial ? 'border-red-500' : 'border-slate-200'}`}>
                                                            <SelectValue placeholder="Initial" />
                                                        </SelectTrigger>
                                                        <SelectContent className="z-[9999] rounded-2xl border-slate-200 bg-white">
                                                            {INITIALS.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            )}
                                            <div className={`space-y-2 ${isStudent ? 'sm:col-span-6' : 'sm:col-span-4'}`}>
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    First Name <span className="text-red-500">*</span>
                                                </Label>
                                                <Input
                                                    value={draft.firstName}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        set('firstName', val.charAt(0).toUpperCase() + val.slice(1));
                                                    }}
                                                    placeholder="e.g. John"
                                                    className={`h-12 rounded-2xl bg-slate-50/50 ${errors.firstName ? 'border-red-500' : 'border-slate-200'}`}
                                                />
                                            </div>
                                            <div className={`space-y-2 ${isStudent ? 'sm:col-span-6' : 'sm:col-span-5'}`}>
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Last Name <span className="text-red-500">*</span>
                                                </Label>
                                                <Input
                                                    value={draft.lastName}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        set('lastName', val.charAt(0).toUpperCase() + val.slice(1));
                                                    }}
                                                    placeholder="e.g. Doe"
                                                    className={`h-12 rounded-2xl bg-slate-50/50 ${errors.lastName ? 'border-red-500' : 'border-slate-200'}`}
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <Label className="ml-1 text-sm font-bold text-slate-700">Institutional Email ID</Label>
                                            <Input
                                                value={user?.email || ''}
                                                disabled
                                                className="h-12 cursor-not-allowed rounded-2xl border-slate-200 bg-slate-100/50 font-medium text-slate-500"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                                            <div className="space-y-2">
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Mobile Number <span className="text-red-500">*</span>
                                                </Label>
                                                <Input
                                                    value={draft.mobileNumber}
                                                    onChange={(e) => set('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10))}
                                                    placeholder="10 digit number"
                                                    className={`h-12 rounded-2xl bg-slate-50/50 ${errors.mobileNumber ? 'border-red-500' : 'border-slate-200'}`}
                                                />
                                                {errors.mobileNumber && (
                                                    <p className="ml-1 mt-1 flex items-center gap-1 text-[10px] font-bold text-red-500">
                                                        <AlertCircle className="h-3 w-3" /> {errors.mobileNumber}
                                                    </p>
                                                )}
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Gender <span className="text-red-500">*</span>
                                                </Label>
                                                <Select value={draft.gender} onValueChange={(v) => set('gender', v)}>
                                                    <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.gender ? 'border-red-500' : 'border-slate-200'}`}>
                                                        <SelectValue placeholder="Select Gender" />
                                                    </SelectTrigger>
                                                    <SelectContent className="z-[9999] rounded-2xl border-slate-200 bg-white">
                                                        {GENDERS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {currentStep === 'details' && (
                                    <div className="space-y-6">
                                        {isStudent ? (
                                            <div className="space-y-2">
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Registration Number <span className="text-red-500">*</span>
                                                </Label>
                                                <div className="relative flex items-center">
                                                    <div className="absolute left-4 select-none font-bold text-slate-400">AP</div>
                                                    <Input
                                                        value={draft.studentIdSuffix}
                                                        onChange={(e) => set('studentIdSuffix', e.target.value.replace(/\D/g, '').slice(0, 11))}
                                                        placeholder="11 digit number"
                                                        className={`h-12 rounded-2xl bg-slate-50/50 pl-12 ${errors.studentId ? 'border-red-500' : 'border-slate-200'}`}
                                                    />
                                                </div>
                                                {errors.studentId && (
                                                    <p className="ml-1 mt-1 flex items-center gap-1 text-[10px] font-bold text-red-500">
                                                        <AlertCircle className="h-3 w-3" /> {errors.studentId}
                                                    </p>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                                                <div className="space-y-2">
                                                    <Label className="ml-1 text-sm font-bold text-slate-700">
                                                        Designation <span className="text-red-500">*</span>
                                                    </Label>
                                                    <Select value={draft.designation} onValueChange={(v) => set('designation', v)}>
                                                        <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.designation ? 'border-red-500' : 'border-slate-200'}`}>
                                                            <SelectValue placeholder="Select Designation" />
                                                        </SelectTrigger>
                                                        <SelectContent className="z-[9999] rounded-2xl border-slate-200 bg-white">
                                                            {DESIGNATIONS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className="ml-1 text-sm font-bold text-slate-700">
                                                        Employee ID <span className="text-red-500">*</span>
                                                    </Label>
                                                    <Input
                                                        value={draft.facultyId}
                                                        onChange={(e) => set('facultyId', e.target.value)}
                                                        placeholder="Your Employee ID"
                                                        className={`h-12 rounded-2xl bg-slate-50/50 ${errors.facultyId ? 'border-red-500' : 'border-slate-200'}`}
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className="ml-1 text-sm font-bold text-slate-700">
                                                        Date of Joining <span className="text-red-500">*</span>
                                                    </Label>
                                                    <CompactDatePicker
                                                        label=""
                                                        value={draft.dateOfJoining}
                                                        onChange={(v) => set('dateOfJoining', v)}
                                                        className={errors.dateOfJoining ? 'border-red-500' : ''}
                                                        hideTime={true}
                                                        disableMinValueDefault={true}
                                                        maxValue={now(getLocalTimeZone())}
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className="ml-1 text-sm font-bold text-slate-700">Cabin / Office Location</Label>
                                                    <Input
                                                        value={draft.cabinLocation}
                                                        onChange={(e) => set('cabinLocation', e.target.value)}
                                                        placeholder="e.g. Block C, Room 204 (optional)"
                                                        maxLength={200}
                                                        className="h-12 rounded-2xl border-slate-200 bg-slate-50/50"
                                                    />
                                                </div>
                                                <p className="-mt-3 ml-1 text-[10px] text-slate-400 sm:col-span-2">
                                                    Cabin location is shown to students — you can change it anytime from Settings.
                                                </p>
                                            </div>
                                        )}

                                        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                                            <div className="space-y-2">
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Department <span className="text-red-500">*</span>
                                                </Label>
                                                <Select value={draft.department} onValueChange={(v) => set('department', v)}>
                                                    <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.department ? 'border-red-500' : 'border-slate-200'}`}>
                                                        <SelectValue placeholder="Select Department" />
                                                    </SelectTrigger>
                                                    <SelectContent className="z-[9999] rounded-2xl border-slate-200 bg-white">
                                                        {DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                                {draft.department === 'Others' && (
                                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                                        <Input
                                                            value={draft.departmentOther}
                                                            onChange={(e) => set('departmentOther', e.target.value)}
                                                            placeholder="Please specify your department"
                                                            className={`mt-2 h-12 rounded-2xl bg-slate-50/50 ${errors.departmentOther ? 'border-red-500' : 'border-slate-200'}`}
                                                        />
                                                    </motion.div>
                                                )}
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="ml-1 text-sm font-bold text-slate-700">
                                                    Specialisation <span className="text-red-500">*</span>
                                                </Label>
                                                <Select value={draft.specialisation} onValueChange={(v) => set('specialisation', v)}>
                                                    <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.specialisation ? 'border-red-500' : 'border-slate-200'}`}>
                                                        <SelectValue placeholder="Select Specialisation" />
                                                    </SelectTrigger>
                                                    <SelectContent className="z-[9999] rounded-2xl border-slate-200 bg-white">
                                                        {SPECIALISATIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                                {draft.specialisation === 'Others' && (
                                                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                                        <Input
                                                            value={draft.specialisationOther}
                                                            onChange={(e) => set('specialisationOther', e.target.value)}
                                                            placeholder="Please specify your specialisation"
                                                            className={`mt-2 h-12 rounded-2xl bg-slate-50/50 ${errors.specialisationOther ? 'border-red-500' : 'border-slate-200'}`}
                                                        />
                                                    </motion.div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {currentStep === 'review' && (
                                    <div className="space-y-5">
                                        <div className="rounded-3xl border border-slate-100 bg-slate-50/60 p-5">
                                            <div className="mb-3 flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                                                    <UserRound className="h-4 w-4 text-primary" /> About you
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => goToStep('about', -1)}
                                                    className="flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                                                >
                                                    <Pencil className="h-3 w-3" /> Edit
                                                </button>
                                            </div>
                                            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                                                <ReviewRow label="Name" value={`${draft.initial ? draft.initial + ' ' : ''}${draft.firstName} ${draft.lastName}`.trim()} />
                                                <ReviewRow label="Mobile" value={draft.mobileNumber} />
                                                <ReviewRow label="Gender" value={draft.gender} />
                                                <ReviewRow label="Email" value={user?.email || ''} />
                                            </dl>
                                        </div>

                                        <div className="rounded-3xl border border-slate-100 bg-slate-50/60 p-5">
                                            <div className="mb-3 flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                                                    {isStudent ? <GraduationCap className="h-4 w-4 text-primary" /> : <Briefcase className="h-4 w-4 text-primary" />}
                                                    {isStudent ? 'Academic details' : 'Professional details'}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => goToStep('details', -1)}
                                                    className="flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                                                >
                                                    <Pencil className="h-3 w-3" /> Edit
                                                </button>
                                            </div>
                                            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                                                {isStudent ? (
                                                    <ReviewRow label="Registration No." value={`AP${draft.studentIdSuffix}`} />
                                                ) : (
                                                    <>
                                                        <ReviewRow label="Designation" value={draft.designation} />
                                                        <ReviewRow label="Employee ID" value={draft.facultyId} />
                                                        <ReviewRow label="Date of Joining" value={formatDate(draft.dateOfJoining)} />
                                                        <ReviewRow label="Cabin / Office" value={draft.cabinLocation || '—'} />
                                                    </>
                                                )}
                                                <ReviewRow label="Department" value={draft.department === 'Others' ? draft.departmentOther : draft.department} />
                                                <ReviewRow label="Specialisation" value={draft.specialisation === 'Others' ? draft.specialisationOther : draft.specialisation} />
                                            </dl>
                                        </div>

                                        <div className="space-y-4 rounded-[1.5rem] border border-amber-200 bg-amber-50/40 p-5">
                                            <div className="flex gap-3">
                                                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                                                <div className="space-y-1">
                                                    <h4 className="text-sm font-bold text-amber-900">Critical Verification Required</h4>
                                                    <p className="text-xs font-medium leading-relaxed text-amber-800">
                                                        Upon submission, you will not be able to modify any of your profile details.
                                                        You hold full liability for any incorrect information entered and its
                                                        consequences.
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-start gap-3 border-t border-amber-200/50 pt-3">
                                                <input
                                                    type="checkbox"
                                                    id="confirm-details"
                                                    checked={isChecked}
                                                    onChange={(e) => setIsChecked(e.target.checked)}
                                                    className={`mt-0.5 h-5 w-5 cursor-pointer rounded border-slate-300 text-amber-600 accent-amber-600 focus:ring-amber-500 ${
                                                        errors.agreement ? 'border-red-500 accent-red-600 focus:ring-red-500' : ''
                                                    }`}
                                                />
                                                <label htmlFor="confirm-details" className="cursor-pointer select-none text-xs font-bold leading-snug text-slate-700">
                                                    I verify that the entered details are accurate, and I accept full liability
                                                    for any consequences of incorrect information.{' '}
                                                    <span className="text-red-500">*</span>
                                                </label>
                                            </div>
                                            {errors.agreement && (
                                                <p className="ml-8 mt-1 flex items-center gap-1 text-[10px] font-bold text-red-500">
                                                    <AlertCircle className="h-3 w-3" /> {errors.agreement}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </motion.div>
                        </AnimatePresence>
                    </div>

                    <div className="shrink-0 border-t border-slate-100 px-6 py-5 sm:px-10">
                        {currentStep === 'welcome' ? (
                            <Button
                                type="button"
                                onClick={handleNext}
                                className="h-14 w-full rounded-2xl bg-primary text-base font-black text-white shadow-xl shadow-primary/20 transition-all hover:scale-[1.01] hover:bg-primary/90 active:scale-[0.99]"
                            >
                                Get Started
                            </Button>
                        ) : (
                            <div className="flex items-center gap-3">
                                <Button
                                    type="button"
                                    onClick={handleBack}
                                    className="flex h-14 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 font-bold text-slate-600 shadow-none hover:bg-slate-50"
                                >
                                    <ArrowLeft className="h-4 w-4" /> Back
                                </Button>
                                {currentStep === 'review' ? (
                                    <Button
                                        type="button"
                                        onClick={handleSubmit}
                                        disabled={isSubmitting}
                                        className="h-14 flex-1 rounded-2xl bg-primary text-base font-black text-white shadow-xl shadow-primary/20 transition-all hover:scale-[1.01] hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50 disabled:hover:scale-100"
                                    >
                                        {isSubmitting ? (
                                            <span className="flex items-center justify-center gap-3">
                                                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                                                Saving Profile...
                                            </span>
                                        ) : (
                                            'Complete Onboarding'
                                        )}
                                    </Button>
                                ) : (
                                    <Button
                                        type="button"
                                        onClick={handleNext}
                                        className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-base font-black text-white shadow-xl shadow-primary/20 transition-all hover:scale-[1.01] hover:bg-primary/90 active:scale-[0.99]"
                                    >
                                        Continue <ArrowRight className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</dt>
            <dd className="truncate font-semibold text-slate-800">{value || '—'}</dd>
        </div>
    );
}
