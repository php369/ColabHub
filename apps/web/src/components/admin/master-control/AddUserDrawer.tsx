import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Mail,
    User,
    GraduationCap,
    Check,
    AlertCircle,
    Loader2,
    ChevronRight,
    ArrowLeft,
    Shield,
    X
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
} from '@/components/ui/Sheet';
import { apiClient } from '@/utils/api';
import { useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys } from '@/lib/queryKeys';
import { useInstituteInfo } from '@/pages/legal/useInstituteInfo';

interface AddUserDrawerProps {
    open: boolean;
    onClose: () => void;
    existingUsers: { email: string; role: string; isCoordinator?: boolean }[];
}

type UserType = 'student' | 'staff';
type RoleType = 'student' | 'faculty' | 'coordinator' | 'admin' | 'view-only';

export default function AddUserDrawer({ open, onClose, existingUsers }: AddUserDrawerProps) {
    const [step, setStep] = useState(1);
    const [email, setEmail] = useState('');
    const [userType, setUserType] = useState<UserType | null>(null);
    const [selectedRole, setSelectedRole] = useState<RoleType | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [successResult, setSuccessResult] = useState<{ user: any; created: boolean } | null>(null);

    // P9A.7: errorToast false — this drawer shows errors inline in its own
    // step UI (the `error` state below), not via toast. On success, the
    // shared admin.users() cache is invalidated so UserManagementModule's
    // list, MasterControlPage's stats, and its global search all pick up the
    // new/updated user without any manual prop-drilled list update.
    const addUserMutation = useApiMutation<
        { user: any; created: boolean; message: string },
        { email: string; role: string; isCoordinator: boolean }
    >(
        (payload) => apiClient.post('/admin/users/add', payload),
        { invalidates: [queryKeys.admin.users()], errorToast: false }
    );
    const loading = addUserMutation.isPending;

    // Reset state on close or open
    useEffect(() => {
        if (open) {
            setStep(1);
            setEmail('');
            setUserType(null);
            setSelectedRole(null);
            setError(null);
            setSuccessResult(null);
        }
    }, [open]);

    const { allowedEmailDomains } = useInstituteInfo();

    // Validation helpers
    const domainStr = email.split('@').pop()?.toLowerCase() || '';
    const isDomainAllowed = allowedEmailDomains && allowedEmailDomains.length > 0 
        ? allowedEmailDomains.some(d => domainStr === d.toLowerCase())
        : true;
    const isEmailValid = email.trim().includes('@') && email.trim().includes('.') && isDomainAllowed;
    const existingUserMatch = existingUsers.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
    const isDuplicate = !!existingUserMatch;

    const handleNextStep = () => {
        if (step === 1 && isEmailValid) {
            // Auto detect user type if editing existing user
            if (existingUserMatch) {
                const role = existingUserMatch.role;
                const isCoord = existingUserMatch.isCoordinator;
                if (role === 'admin' || role === 'faculty') {
                    setUserType('staff');
                    if (role === 'faculty' && isCoord) {
                        setSelectedRole('coordinator');
                    } else {
                        setSelectedRole(role as RoleType);
                    }
                } else {
                    setUserType('student');
                    setSelectedRole(role as RoleType);
                }
            }
            setStep(2);
        } else if (step === 2 && selectedRole) {
            setStep(3);
        }
    };

    const handleBackStep = () => {
        if (step > 1) {
            setStep(prev => prev - 1);
        }
    };

    const handleAddUser = async () => {
        if (!isEmailValid || !selectedRole) return;
        setError(null);

        const apiRole = selectedRole === 'coordinator' ? 'faculty' : selectedRole;
        const isCoordinator = selectedRole === 'coordinator';

        try {
            const data = await addUserMutation.mutateAsync({
                email: email.trim().toLowerCase(),
                role: apiRole,
                isCoordinator,
            });
            setSuccessResult(data);
        } catch (err: any) {
            setError(err.message || 'Something went wrong');
        }
    };

    const stepVariants = {
        hidden: { opacity: 0, x: 20 },
        visible: { opacity: 1, x: 0, transition: { duration: 0.3 } },
        exit: { opacity: 0, x: -20, transition: { duration: 0.2 } }
    };

    const formatRoleDisplayName = (r: string) => {
        if (r === 'student') return 'Student';
        if (r === 'faculty') return 'Faculty';
        if (r === 'coordinator') return 'Coordinator';
        if (r === 'admin') return 'Admin';
        if (r === 'view-only') return 'View-only (Dean/HOD)';
        return r;
    };

    return (
        <Sheet open={open} onOpenChange={(val) => !val && onClose()}>
            <SheetContent side="right" className="w-full sm:max-w-md bg-surface border-l border-border shadow-2xl p-0 flex flex-col h-full z-[100]">
                {/* Header */}
                <div className="p-6 border-b border-border flex items-center justify-between shrink-0">
                    <div>
                        <SheetTitle className="text-xl font-black text-text tracking-tight font-heading">
                            Add New User
                        </SheetTitle>
                        <SheetDescription className="text-textSecondary text-sm font-medium mt-1">
                            Register or update access by email-id
                        </SheetDescription>
                    </div>
                </div>

                {/* Step indicator */}
                {!successResult && (
                    <div className="px-6 py-3 bg-surfaceAlt border-b border-border shrink-0 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                            {[1, 2, 3].map((s) => (
                                <div key={s} className="flex items-center">
                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300 ${
                                        s === step
                                            ? 'bg-primary text-primary-foreground'
                                            : s < step
                                            ? 'bg-success text-primary-foreground'
                                            : 'bg-surfaceAlt text-textSecondary'
                                    }`}>
                                        {s < step ? <Check className="w-3.5 h-3.5" /> : s}
                                    </div>
                                    {s < 3 && <div className={`w-6 h-0.5 mx-1 ${s < step ? 'bg-success' : 'bg-border'}`} />}
                                </div>
                            ))}
                        </div>
                        <span className="text-xs font-black uppercase text-textSecondary tracking-wider">
                            Step {step} of 3
                        </span>
                    </div>
                )}

                {/* Main Content Area */}
                <div className="flex-1 overflow-y-auto p-6 relative">
                    <AnimatePresence mode="wait">
                        {successResult ? (
                            <motion.div
                                key="success"
                                initial={{ scale: 0.95, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                className="flex flex-col items-center justify-center text-center py-10 h-full space-y-6"
                            >
                                <div className="relative w-20 h-20">
                                    <motion.div
                                        initial={{ scale: 0.8, opacity: 0 }}
                                        animate={{ scale: 1.2, opacity: 0 }}
                                        transition={{ repeat: Infinity, duration: 1.8, ease: 'easeOut' }}
                                        className="absolute inset-0 rounded-full bg-success/30"
                                    />
                                    <div className="w-20 h-20 rounded-full bg-success flex items-center justify-center shadow-lg shadow-success/30">
                                        <Check className="w-10 h-10 text-primary-foreground" />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <h3 className="text-2xl font-black text-text tracking-tight">
                                        {successResult.created ? 'User Added!' : 'Role Updated!'}
                                    </h3>
                                    <p className="text-textSecondary text-sm font-medium px-4">
                                        {successResult.created
                                            ? `User registered successfully with the role: ${formatRoleDisplayName(selectedRole || '')}`
                                            : `Existing user profile updated to: ${formatRoleDisplayName(selectedRole || '')}`
                                        }
                                    </p>
                                    <div className="mt-4 p-3.5 bg-surfaceAlt rounded-xl border border-border inline-block font-mono text-xs text-textSecondary font-bold select-all">
                                        {email.trim().toLowerCase()}
                                    </div>
                                </div>

                                <div className="pt-4 flex flex-col gap-2.5 w-full">
                                    <Button
                                        onClick={() => {
                                            setStep(1);
                                            setEmail('');
                                            setUserType(null);
                                            setSelectedRole(null);
                                            setSuccessResult(null);
                                            setError(null);
                                        }}
                                        className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold h-12 rounded-xl"
                                    >
                                        Add Another User
                                    </Button>
                                    <Button
                                        variant="outline"
                                        onClick={onClose}
                                        className="w-full border-border text-textSecondary hover:bg-surfaceAlt font-bold h-12 rounded-xl"
                                    >
                                        Close Panel
                                    </Button>
                                </div>
                            </motion.div>
                        ) : step === 1 ? (
                            <motion.div
                                key="step1"
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                variants={stepVariants}
                                className="space-y-5"
                            >
                                <div className="space-y-2">
                                    <label className="text-sm font-bold text-text flex items-center gap-1.5">
                                        <Mail className="w-4 h-4 text-textSecondary" /> Email Address
                                    </label>
                                    <Input
                                        type="email"
                                        placeholder={`user@${allowedEmailDomains?.[0] || 'institution.edu'}`}
                                        value={email}
                                        onChange={(e) => {
                                            setEmail(e.target.value);
                                            setError(null);
                                        }}
                                        className={`h-12 text-base rounded-xl bg-surfaceAlt border-border focus:bg-surface focus:border-primary ${
                                            email && !isEmailValid ? 'border-error/40 focus:border-error' : ''
                                        }`}
                                    />
                                </div>

                                {/* Email Live validation feedback */}
                                {email && (
                                    <div className="space-y-3">
                                        {!isEmailValid ? (
                                            <div className="p-3.5 bg-error/10 border border-error/20 rounded-xl flex items-start gap-2.5 text-error text-xs font-semibold leading-relaxed">
                                                <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
                                                <span>Invalid email format. {allowedEmailDomains && allowedEmailDomains.length > 0 ? <>Must end with one of: <span className="font-bold underline">@{allowedEmailDomains.join(', @')}</span></> : 'Please enter a valid email address.'}</span>
                                            </div>
                                        ) : isDuplicate ? (
                                            <div className="p-3.5 bg-warning/10 border border-warning/20 rounded-xl flex items-start gap-2.5 text-warning text-xs font-semibold leading-relaxed">
                                                <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                                                <div>
                                                    <span className="font-bold">Email already exists!</span>
                                                    <p className="mt-0.5 text-warning/85">
                                                        This user is currently registered as a <span className="font-bold">{formatRoleDisplayName(existingUserMatch?.role || '')}</span>. Continuing will overwrite their role.
                                                    </p>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="p-3.5 bg-success/10 border border-success/20 rounded-xl flex items-center gap-2.5 text-success text-xs font-semibold">
                                                <Check className="w-4 h-4 text-success shrink-0" />
                                                <span>Email is valid and ready to register.</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="pt-4">
                                    <Button
                                        disabled={!isEmailValid}
                                        onClick={handleNextStep}
                                        className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold h-12 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-primary/10"
                                    >
                                        Next
                                        <ChevronRight className="w-4 h-4" />
                                    </Button>
                                </div>
                            </motion.div>
                        ) : step === 2 ? (
                            <motion.div
                                key="step2"
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                variants={stepVariants}
                                className="space-y-6"
                            >
                                {/* User Type Options */}
                                <div className="space-y-3">
                                    <label className="text-sm font-bold text-text">Choose Category</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setUserType('student');
                                                setSelectedRole(null);
                                            }}
                                            className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 text-center ${
                                                userType === 'student'
                                                    ? 'border-primary bg-primary/5'
                                                    : 'border-border hover:border-primary/20 bg-surfaceAlt/50'
                                            }`}
                                        >
                                            <GraduationCap className={`w-6 h-6 ${userType === 'student' ? 'text-primary' : 'text-textSecondary'}`} />
                                            <span className={`text-sm font-bold ${userType === 'student' ? 'text-primary' : 'text-textSecondary'}`}>Student</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setUserType('staff');
                                                setSelectedRole(null);
                                            }}
                                            className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 text-center ${
                                                userType === 'staff'
                                                    ? 'border-primary bg-primary/5'
                                                    : 'border-border hover:border-primary/20 bg-surfaceAlt/50'
                                            }`}
                                        >
                                            <Shield className={`w-6 h-6 ${userType === 'staff' ? 'text-primary' : 'text-textSecondary'}`} />
                                            <span className={`text-sm font-bold ${userType === 'staff' ? 'text-primary' : 'text-textSecondary'}`}>Faculty & Admin</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Conditional Role Options */}
                                {userType && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        className="space-y-3"
                                    >
                                        <label className="text-sm font-bold text-text">Assign System Role</label>
                                        <div className="flex flex-col gap-2">
                                            {userType === 'student' ? (
                                                <>
                                                    {[
                                                        { id: 'student', name: 'Student', desc: 'Track membership is assigned via the eligibility upload' }
                                                    ].map((r) => (
                                                        <button
                                                            key={r.id}
                                                            type="button"
                                                            onClick={() => setSelectedRole(r.id as RoleType)}
                                                            className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-3 transition-all ${
                                                                selectedRole === r.id
                                                                    ? 'border-primary bg-surface shadow-sm'
                                                                    : 'border-border hover:border-primary/20 bg-surfaceAlt/30'
                                                            }`}
                                                        >
                                                            <div className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                                                selectedRole === r.id ? 'border-primary bg-primary' : 'border-border'
                                                            }`}>
                                                                {selectedRole === r.id && <div className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />}
                                                            </div>
                                                            <div>
                                                                <div className="text-sm font-bold text-text">{r.name}</div>
                                                                <div className="text-xs text-textSecondary mt-0.5">{r.desc}</div>
                                                            </div>
                                                        </button>
                                                    ))}
                                                </>
                                            ) : (
                                                <>
                                                    {[
                                                        { id: 'faculty', name: 'Faculty Supervisor', desc: 'Regular academic advisor / supervisor access' },
                                                        { id: 'coordinator', name: 'Program Coordinator', desc: 'Program manager with panel controls' },
                                                        { id: 'admin', name: 'Super Admin', desc: 'Full database, logs, and system controls' },
                                                        { id: 'view-only', name: 'View-only (Dean/HOD)', desc: 'Institute-wide read-only visibility' }
                                                    ].map((r) => (
                                                        <button
                                                            key={r.id}
                                                            type="button"
                                                            onClick={() => setSelectedRole(r.id as RoleType)}
                                                            className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-3 transition-all ${
                                                                selectedRole === r.id
                                                                    ? 'border-primary bg-surface shadow-sm'
                                                                    : 'border-border hover:border-primary/20 bg-surfaceAlt/30'
                                                            }`}
                                                        >
                                                            <div className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                                                selectedRole === r.id ? 'border-primary bg-primary' : 'border-border'
                                                            }`}>
                                                                {selectedRole === r.id && <div className="w-1.5 h-1.5 rounded-full bg-primary-foreground" />}
                                                            </div>
                                                            <div>
                                                                <div className="text-sm font-bold text-text">{r.name}</div>
                                                                <div className="text-xs text-textSecondary mt-0.5">{r.desc}</div>
                                                            </div>
                                                        </button>
                                                    ))}
                                                </>
                                            )}
                                        </div>
                                    </motion.div>
                                )}

                                <div className="pt-4 flex gap-3">
                                    <Button
                                        variant="outline"
                                        onClick={handleBackStep}
                                        className="flex-1 border-border text-textSecondary hover:bg-surfaceAlt font-bold h-12 rounded-xl"
                                    >
                                        Back
                                    </Button>
                                    <Button
                                        disabled={!selectedRole}
                                        onClick={handleNextStep}
                                        className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground font-bold h-12 rounded-xl flex items-center justify-center gap-1.5 shadow-lg shadow-primary/10"
                                    >
                                        Next
                                        <ChevronRight className="w-4 h-4" />
                                    </Button>
                                </div>
                            </motion.div>
                        ) : (
                            <motion.div
                                key="step3"
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                variants={stepVariants}
                                className="space-y-6"
                            >
                                <div className="space-y-4">
                                    <label className="text-sm font-bold text-text">Review Information</label>

                                    <div className="p-5 rounded-2xl bg-surfaceAlt border border-border space-y-4">
                                        <div>
                                            <div className="text-xs font-bold uppercase tracking-wider text-textSecondary">Email Address</div>
                                            <div className="text-base font-black text-text mt-1 select-all">{email.trim().toLowerCase()}</div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border">
                                            <div>
                                                <div className="text-xs font-bold uppercase tracking-wider text-textSecondary">User Type</div>
                                                <div className="text-sm font-bold text-text mt-1 capitalize">{userType}</div>
                                            </div>
                                            <div>
                                                <div className="text-xs font-bold uppercase tracking-wider text-textSecondary">System Role</div>
                                                <div className="text-sm font-bold text-primary mt-1">{formatRoleDisplayName(selectedRole || '')}</div>
                                            </div>
                                        </div>

                                        <div className="pt-2 border-t border-border">
                                            <div className="text-xs font-bold uppercase tracking-wider text-textSecondary">System Action</div>
                                            <div className="mt-1 flex items-center gap-1.5">
                                                {isDuplicate ? (
                                                    <Badge className="bg-warning/10 text-warning border border-warning/20 rounded-lg py-0.5 px-2 text-xs font-bold">
                                                        Update Existing User Role
                                                    </Badge>
                                                ) : (
                                                    <Badge className="bg-success/10 text-success border border-success/20 rounded-lg py-0.5 px-2 text-xs font-bold">
                                                        Create New Pending Account
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {!isDuplicate && (
                                        <p className="text-xs text-textSecondary leading-relaxed italic">
                                            * An email whitelist entry will be created. The user can log in via Google authentication using this email, at which point their onboarding process will start.
                                        </p>
                                    )}
                                </div>

                                {error && (
                                    <div className="p-4 bg-error/10 border border-error/20 rounded-xl flex items-start gap-2.5 text-error text-sm font-bold shadow-sm">
                                        <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
                                        <span>{error}</span>
                                    </div>
                                )}

                                <div className="pt-4 flex gap-3">
                                    <Button
                                        variant="outline"
                                        onClick={handleBackStep}
                                        disabled={loading}
                                        className="flex-1 border-border text-textSecondary hover:bg-surfaceAlt font-bold h-12 rounded-xl"
                                    >
                                        Back
                                    </Button>
                                    <Button
                                        onClick={handleAddUser}
                                        disabled={loading}
                                        className="flex-1 bg-success hover:bg-success/90 text-primary-foreground font-bold h-12 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-success/10"
                                    >
                                        {loading ? (
                                            <>
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                Processing...
                                            </>
                                        ) : (
                                            <>
                                                <Check className="w-4 h-4" />
                                                Confirm & Create
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </SheetContent>
        </Sheet>
    );
}
