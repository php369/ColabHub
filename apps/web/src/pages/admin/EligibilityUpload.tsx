import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, GraduationCap, Eye, UploadCloud, AlertCircle, Check, Loader2, Download, ArrowLeft, Layout, ClipboardCheck, FileUp, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { GlassCard } from '../../components/ui';
import { PageHeader } from '../../components/layout/PageHeader';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { TOUCH_TARGET_CLASS } from '../../components/ui/responsive';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { apiClient } from '../../utils/api';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../components/admin/InstituteSelect';
import { useInstituteInfo } from '../legal/useInstituteInfo';
import { useTerms } from './TermPlan/hooks/useTerms';
import { useTermDetail } from './TermPlan/hooks/useTermDetail';
import { TermTrackDTO } from './TermPlan/types';
import { matchesAnyDomain } from '../../utils/emailValidation';

type UserType = 'student' | 'faculty' | 'view-only';

interface ParsedRow {
    rowNumber: number;
    data: Record<string, string>;
    valid: boolean;
    isDuplicate: boolean;
    errors: string[];
}

interface ValidationResult {
    valid: boolean;
    rows: ParsedRow[];
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
}

// Steps Configuration
const STEPS = [
    { id: 1, title: 'User Type', icon: Users },
    { id: 2, title: 'Track', icon: Layout },
    { id: 3, title: 'Upload', icon: FileUp },
    { id: 4, title: 'Review', icon: ClipboardCheck }
];

/** A track's project-type code + label — projectTypeId is populated on GET /terms/:id. */
function trackDisplay(track: TermTrackDTO): { code: string; label: string } {
    const pt = track.projectTypeId;
    if (typeof pt === 'string') return { code: pt, label: pt };
    return { code: pt.code, label: pt.label };
}

function formatRoleDisplayName(role?: string): string {
    switch (role) {
        case 'student': return 'Student';
        case 'faculty': return 'Faculty';
        case 'admin': return 'Admin';
        case 'institute-admin': return 'Institute Admin';
        case 'view-only': return 'View-only (Dean/HOD)';
        default: return role ?? 'Unknown';
    }
}

// The institute pick is page-scoped, not global (see useInstituteScope's file
// header) — this provider's lifetime is the whole /admin/eligibility route, so
// navigating away and back re-defaults to the first institute rather than
// reusing a selection from elsewhere.
export function EligibilityUpload() {
    return (
        <InstituteScopeProvider>
            <EligibilityUploadInner />
        </InstituteScopeProvider>
    );
}

function EligibilityUploadInner() {
    // State
    const navigate = useNavigate();
    const [currentStep, setCurrentStep] = useState(1);
    const [userType, setUserType] = useState<UserType | null>(null);
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
    const [csvFile, setCsvFile] = useState<File | null>(null);
    const [csvData, setCsvData] = useState('');
    const [dragActive, setDragActive] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);

    // G5: which institute this upload is for. Admin has no institute of its
    // own (GD8) and must pick one before anything below can be scoped
    // correctly — previously this page silently used the admin's own
    // (generic/empty) institute-info and resolved faculty/view-only rows'
    // institute from their email domain, which could route a mistyped-domain
    // row into a different institute than the one being uploaded for.
    const instituteScope = useInstituteScope();
    const { instituteId, isAdminScope, setInstituteId } = instituteScope;
    // M3: GET /institutes/admin is admin-only — skip the call for a non-admin caller rather than
    // a wasted 403, and source the institute name/domains from the authenticated
    // /public/institute-info resolver instead (works for any role), which also fixes the
    // pre-upload domain check below (it previously always saw an empty institutes list for
    // institute-admin, silently skipping client-side domain validation).
    const { institutes, loading: institutesLoading } = useActiveInstitutes(isAdminScope);
    useDefaultInstituteSelection(instituteScope, institutes, institutesLoading);
    const { instituteName: ownInstituteName, allowedEmailDomains: ownAllowedEmailDomains } = useInstituteInfo();
    const selectedInstitute = isAdminScope ? (institutes.find((i) => i._id === instituteId) ?? null) : null;
    const allowedEmailDomains = isAdminScope ? selectedInstitute?.emailDomains : ownAllowedEmailDomains;

    const switchInstitute = (id: string) => {
        setInstituteId(id);
        resetFlow();
    };

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Term plan is the single source of truth for what a student can be
    // enrolled into — the active term's finalized tracks, exactly like the
    // coordinator's window-management screens (P2). Draft tracks aren't
    // offered: their DOM isn't locked yet, so there's nothing stable to
    // enroll a student against.
    const { terms, loading: termsLoading } = useTerms(instituteId);
    const activeTerm = terms.find(t => t.status === 'active') ?? null;
    const { term: activeTermDetail, loading: tracksLoading } = useTermDetail(activeTerm?._id);
    const finalizedTracks = (activeTermDetail?.tracks ?? []).filter(t => t.status === 'finalized');
    const selectedTrack = finalizedTracks.find(t => t._id === selectedTrackId) ?? null;

    // P9A.7: shared with the master-control modules (same cache key) for
    // duplicate-check prep — reuses whatever's already cached instead of a
    // parallel fetch of the same full user list.
    const existingUsersQuery = useApiQuery<{ users: { email: string; role: string }[] }>(
        queryKeys.admin.users(),
        () => apiClient.get('/users'),
        { staleTime: staleTimes.standard }
    );
    const loading = existingUsersQuery.isLoading;
    const existingUsers = new Map<string, string>(
        (existingUsersQuery.data?.users ?? [])
            .filter((u) => u.email)
            .map((u) => [u.email.toLowerCase(), u.role])
    );

    // Track membership lives in Enrollment now, not the flat User.role (D2) —
    // this is what tells us a student is a *re-upload* onto this exact
    // (term, track) rather than a brand-new enrollment for an existing student.
    const trackRosterQuery = useApiQuery<{ trackId: string; emails: string[] }>(
        queryKeys.admin.eligibility({ trackId: selectedTrackId ?? '' }),
        () => apiClient.get(`/eligibility/track-roster/${selectedTrackId}`),
        { enabled: userType === 'student' && !!selectedTrackId, staleTime: staleTimes.standard }
    );
    const enrolledEmails = new Set(trackRosterQuery.data?.emails ?? []);

    const uploadMutation = useApiMutation<any, { endpoint: string; payload: Record<string, unknown> }>(
        ({ endpoint, payload }) => apiClient.post(endpoint, payload),
        {
            invalidates: [
                queryKeys.admin.users(),
                ...(userType === 'student' && selectedTrackId ? [queryKeys.admin.eligibility({ trackId: selectedTrackId })] : []),
            ],
            errorToast: false,
        }
    );

    // Helpers
    const handleNext = () => {
        if (currentStep < 4) setCurrentStep(prev => prev + 1);
    };

    const handleBack = () => {
        if (currentStep > 1) {
            // Clean state logic
            if (currentStep === 2) {
                setUserType(null);
                setCurrentStep(1);
            } else if (currentStep === 3) {
                if (userType !== 'student') {
                    setUserType(null);
                    setCurrentStep(1);
                } else {
                    setSelectedTrackId(null);
                    setCurrentStep(2);
                }
            } else if (currentStep === 4) {
                // If we are in results screen (result !== null), reset everything
                if (result) {
                    resetFlow();
                } else {
                    setCurrentStep(3);
                }
            } else {
                setCurrentStep(prev => prev - 1);
            }
        }
    };

    const resetFlow = () => {
        setCurrentStep(1);
        setUserType(null);
        setSelectedTrackId(null);
        setCsvFile(null);
        setCsvData('');
        setValidationResult(null);
        setResult(null);
        setError(null);
    };

    // Validation Logic
    const validateCSV = (csvContent: string): ValidationResult => {
        const lines = csvContent.trim().split('\n');
        if (lines.length < 1) {
            return { valid: false, rows: [], totalRows: 0, validRows: 0, invalidRows: 0, duplicateRows: 0 };
        }

        const rows: ParsedRow[] = [];
        let validCount = 0;
        let invalidCount = 0;
        let duplicateCount = 0;

        const startIndex = lines[0].toLowerCase().includes('email') ? 1 : 0;

        for (let i = startIndex; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) continue;

            const email = line.split(',')[0].trim().toLowerCase();
            const rowData: Record<string, string> = { email };
            const rowErrors: string[] = [];
            let isDuplicate = false;

            if (!email || !email.includes('@') || !email.includes('.')) {
                rowErrors.push('Invalid email format');
            } else if (allowedEmailDomains && allowedEmailDomains.length > 0) {
                const domainStr = email.split('@').pop()?.toLowerCase() || '';
                if (!matchesAnyDomain(domainStr, allowedEmailDomains)) {
                    rowErrors.push(`Email domain must be one of: ${allowedEmailDomains.join(', ')}`);
                }
            }

            if (rowErrors.length === 0) {
                const currentRole = existingUsers.get(email);

                if (currentRole && currentRole !== userType) {
                    // Roles are flat now (D2) — a bulk upload must never silently
                    // reassign someone already provisioned under a different role.
                    isDuplicate = true;
                    rowErrors.push(`Already registered as ${formatRoleDisplayName(currentRole)}`);
                } else if (userType === 'student' && enrolledEmails.has(email)) {
                    isDuplicate = true;
                    rowErrors.push('Already enrolled in this track');
                } else if (currentRole && currentRole === userType && userType !== 'student') {
                    isDuplicate = true;
                    rowErrors.push(`Already registered as ${formatRoleDisplayName(currentRole)}`);
                }
                // currentRole === 'student' && userType === 'student' && not yet
                // enrolled in *this* track: a valid, brand-new enrollment.
            }

            const isValid = rowErrors.length === 0;

            if (isDuplicate) {
                duplicateCount++;
            } else if (isValid) {
                validCount++;
            } else {
                invalidCount++;
            }

            rows.push({
                rowNumber: rows.length + 1,
                data: rowData,
                valid: isValid,
                isDuplicate,
                errors: rowErrors
            });
        }

        return {
            valid: invalidCount === 0 && (validCount > 0 || duplicateCount > 0),
            rows,
            totalRows: rows.length,
            validRows: validCount,
            invalidRows: invalidCount,
            duplicateRows: duplicateCount
        };
    };

    // File Handling
    const processFile = (file: File) => {
        if (file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
            setError('Please upload a valid CSV file');
            return;
        }

        setCsvFile(file);
        const reader = new FileReader();
        reader.onload = (event) => {
            const content = event.target?.result as string;
            setCsvData(content);
            const validation = validateCSV(content);
            setValidationResult(validation);
            setError(null);
            setResult(null);
            if (currentStep === 3) handleNext();
        };
        reader.readAsText(file);
    };

    const handleDrag = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
        else if (e.type === 'dragleave') setDragActive(false);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);
        if (e.dataTransfer.files?.[0]) processFile(e.dataTransfer.files[0]);
    }, []);

    // Nothing below (duplicate-check list, terms/tracks, domain validation)
    // is meaningful until we know which institute it's for —
    // useDefaultInstituteSelection above auto-picks the first one, so this
    // only renders while that pick is still in flight or genuinely empty.
    if (!instituteId) {
        if (institutesLoading) {
            return <DashboardPageSkeleton />;
        }
        return (
            <>
                <PageHeader title="Eligibility Upload" icon={<UploadCloud className="w-6 h-6" />} />
                <div className="lg:px-6 lg:pb-6">
                    <div className="max-w-6xl mx-auto">
                        <EmptyState
                            variant="empty"
                            title="No active institutes yet"
                            description="Approve an institute enrolment request first — see Institute Enrolments."
                        />
                    </div>
                </div>
            </>
        );
    }

    // First-ever load only (isLoading is false once cached data exists): a
    // real skeleton instead of a blank frame — Suspense's fallback above only
    // covers the lazy-chunk load, not this component's own data fetch, so a
    // bare `return null` here flashed blank on every visit (O4).
    if (loading) {
        return <DashboardPageSkeleton />;
    }

    if (existingUsersQuery.isError) {
        return (
            <>
                <PageHeader title="Eligibility Upload" icon={<UploadCloud className="w-6 h-6" />} />
                <div className="min-h-[70vh] flex items-center justify-center">
                    <EmptyState
                        variant="error"
                        title="Couldn't load the eligibility portal"
                        description="Something went wrong while preparing the duplicate-check list."
                        action={<Button onClick={() => existingUsersQuery.refetch()}>Retry</Button>}
                    />
                </div>
            </>
        );
    }

    const handleUpload = async () => {
        if (!csvData) { setError('Please select a CSV file'); return; }
        if (validationResult && validationResult.invalidRows > 0) {
            setError(`Cannot upload: ${validationResult.invalidRows} invalid rows found. Please correct emails with format or domain errors.`);
            return;
        }
        if (validationResult && validationResult.validRows === 0) {
            setError('All emails in this list are already registered. No new users to add.');
            return;
        }

        setUploading(true);
        setError(null);

        try {
            let endpoint: string;
            let payload: Record<string, unknown>;

            if (userType === 'student') {
                if (!activeTerm || !selectedTrackId) {
                    throw new Error('Select a term track before uploading');
                }
                endpoint = '/eligibility/upload';
                payload = { csvData, termId: activeTerm._id, trackId: selectedTrackId, instituteId };
            } else if (userType === 'faculty') {
                endpoint = '/eligibility/faculty/upload';
                payload = { csvData, instituteId };
            } else {
                endpoint = '/eligibility/view-only/upload';
                payload = { csvData, instituteId };
            }

            const data = await uploadMutation.mutateAsync({ endpoint, payload });
            setResult(data);
        } catch (err: any) {
            setError(err.message || 'Upload failed');
        } finally {
            setUploading(false);
        }
    };

    const stepVariants = {
        hidden: { opacity: 0, x: 20 },
        visible: { opacity: 1, x: 0, transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1] as const } },
        exit: { opacity: 0, x: -20, transition: { duration: 0.3 } }
    } as const;

    const renderStepContent = () => {
        switch (currentStep) {
            case 1:
                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-4">
                        <h2 className="text-xl font-heading font-black text-text mb-6 text-center tracking-tight">Who are you uploading for?</h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 px-4 pb-2">
                            <motion.button
                                whileTap={{ scale: 0.98 }}
                                onClick={() => { setUserType('student'); handleNext(); }}
                                className={`group p-8 rounded-[28px] border-2 transition-all duration-500 relative flex flex-col items-center gap-5 ${userType === 'student' ? 'border-primary bg-primary/5 ring-4 ring-primary/5' : 'border-border bg-surface hover:border-primary/20'}`}
                            >
                                <div className={`p-5 rounded-[20px] transition-all duration-500 ${userType === 'student' ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20' : 'bg-surfaceAlt text-textSecondary group-hover:bg-primary group-hover:text-primary-foreground group-hover:shadow-lg'}`}>
                                    <GraduationCap className="w-10 h-10" />
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-primary mb-1">Students</h3>
                                    <p className="text-sm text-textSecondary leading-relaxed font-medium">Enroll students into a<br />term track</p>
                                </div>
                            </motion.button>

                            <motion.button
                                whileTap={{ scale: 0.98 }}
                                onClick={() => { setUserType('faculty'); setCurrentStep(3); }}
                                className={`group p-8 rounded-[28px] border-2 transition-all duration-500 relative flex flex-col items-center gap-5 ${userType === 'faculty' ? 'border-primary bg-primary/5 ring-4 ring-primary/5' : 'border-border bg-surface hover:border-primary/20'}`}
                            >
                                <div className={`p-5 rounded-[20px] transition-all duration-500 ${userType === 'faculty' ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20' : 'bg-surfaceAlt text-textSecondary group-hover:bg-primary group-hover:text-primary-foreground group-hover:shadow-lg'}`}>
                                    <Users className="w-10 h-10" />
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-primary mb-1">Faculty</h3>
                                    <p className="text-sm text-textSecondary leading-relaxed font-medium">Upload faculty roster for<br />project supervision</p>
                                </div>
                            </motion.button>

                            <motion.button
                                whileTap={{ scale: 0.98 }}
                                onClick={() => { setUserType('view-only'); setCurrentStep(3); }}
                                className={`group p-8 rounded-[28px] border-2 transition-all duration-500 relative flex flex-col items-center gap-5 ${userType === 'view-only' ? 'border-primary bg-primary/5 ring-4 ring-primary/5' : 'border-border bg-surface hover:border-primary/20'}`}
                            >
                                <div className={`p-5 rounded-[20px] transition-all duration-500 ${userType === 'view-only' ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20' : 'bg-surfaceAlt text-textSecondary group-hover:bg-primary group-hover:text-primary-foreground group-hover:shadow-lg'}`}>
                                    <Eye className="w-10 h-10" />
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-primary mb-1">View-only</h3>
                                    <p className="text-sm text-textSecondary leading-relaxed font-medium">Institute-wide read-only<br />access for Deans/HODs</p>
                                </div>
                            </motion.button>
                        </div>
                    </motion.div>
                );

            case 2: {
                if (termsLoading || (activeTerm && tracksLoading)) {
                    return (
                        <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="flex items-center justify-center py-24">
                            <Loader2 className="w-8 h-8 animate-spin text-primary" />
                        </motion.div>
                    );
                }

                if (!activeTerm) {
                    return (
                        <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants}>
                            <EmptyState
                                size="sm"
                                variant="empty"
                                title="No active term"
                                description="Create and activate a term in Term Plan before uploading student eligibility."
                                action={<Button onClick={() => navigate('/dashboard/admin/terms')}>Go to Term Plan</Button>}
                            />
                        </motion.div>
                    );
                }

                if (finalizedTracks.length === 0) {
                    return (
                        <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants}>
                            <EmptyState
                                size="sm"
                                variant="empty"
                                title="No finalized tracks yet"
                                description={`"${activeTerm.academicYear} ${activeTerm.name}" has no finalized tracks. Finalize a track's DOM in Term Plan before uploading students.`}
                                action={<Button onClick={() => navigate('/dashboard/admin/terms')}>Go to Term Plan</Button>}
                            />
                        </motion.div>
                    );
                }

                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-8">
                        <h2 className="text-xl font-heading font-black text-text text-center tracking-tight">Select Term Track</h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 px-6 pb-6">
                            {finalizedTracks.map((track) => {
                                const { code, label } = trackDisplay(track);
                                return (
                                    <motion.button
                                        key={track._id}
                                        whileTap={{ scale: 0.97 }}
                                        onClick={() => { setSelectedTrackId(track._id); handleNext(); }}
                                        className={`relative p-6 rounded-[28px] border-2 transition-all duration-500 flex flex-col items-center text-center gap-4 h-full min-h-[180px] justify-center ${selectedTrackId === track._id ? 'border-primary bg-primary/5 shadow-inner' : 'border-border bg-surfaceAlt/50 hover:bg-surface hover:border-primary/20'}`}
                                    >
                                        <div className={`font-black text-2xl uppercase tracking-wider transition-all duration-500 mb-2 ${selectedTrackId === track._id ? 'text-primary' : 'text-textSecondary'}`}>
                                            {code}
                                        </div>
                                        <div className="flex flex-col justify-center min-h-[48px]">
                                            <p className={`font-bold text-base leading-tight px-1 ${selectedTrackId === track._id ? 'text-primary' : 'text-textSecondary'}`}>{label}</p>
                                            <p className="text-xs font-bold text-textSecondary uppercase tracking-wide mt-1">{activeTerm.academicYear} · {activeTerm.name}</p>
                                        </div>
                                        {selectedTrackId === track._id && (
                                            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute top-4 right-4 bg-primary text-primary-foreground p-1 rounded-full">
                                                <Check className="w-3 h-3" />
                                            </motion.div>
                                        )}
                                    </motion.button>
                                );
                            })}
                        </div>
                    </motion.div>
                );
            }

            case 3:
                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-6 pb-2">
                        <div className="text-center space-y-1.5">
                            <h2 className="text-2xl font-black text-primary tracking-tight">Upload CSV File</h2>
                            {userType === 'student' && selectedTrack && activeTerm && (
                                <span className="inline-flex items-center gap-2 px-4 py-1.5 bg-primary/5 border border-primary/10 rounded-full text-xs font-bold uppercase tracking-wider text-primary">
                                    {trackDisplay(selectedTrack).code} · {activeTerm.academicYear} {activeTerm.name}
                                </span>
                            )}
                        </div>

                        <div className={`mx-3 md:mx-6 relative border-2 border-dashed rounded-[24px] md:rounded-[32px] p-5 md:p-10 transition-all duration-700 group ${dragActive ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-border bg-surfaceAlt/30 hover:border-primary/30 hover:bg-surface'}`}
                            onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}>
                            <input ref={fileInputRef} type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])} className="hidden" />
                            <div className="flex flex-col items-center gap-4 md:gap-5">
                                <motion.div animate={dragActive ? { rotate: [0, -10, 10, 0], scale: 1.05 } : {}} className={`p-4 md:p-6 rounded-[20px] md:rounded-[24px] transition-all duration-500 ${dragActive ? 'bg-primary text-primary-foreground' : 'bg-surface text-textSecondary shadow-sm group-hover:text-primary'}`}>
                                    <UploadCloud className="w-9 h-9 md:w-12 md:h-12" />
                                </motion.div>
                                <div className="text-center">
                                    <p className="text-base md:text-lg font-bold text-text">Drop file here or click to browse</p>
                                    <p className="text-sm text-textSecondary mt-1 font-medium italic">Standard CSV format required</p>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-3 md:gap-4 w-full justify-center">
                                    <Button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="flex-1 rounded-2xl h-12 text-base font-bold shadow-lg bg-primary hover:bg-primary/90 text-primary-foreground transition-all transform hover:scale-[1.02] active:scale-[0.98]"
                                    >
                                        <FileUp className="w-5 h-5 mr-2" />
                                        Select CSV File
                                    </Button>
                                    <Button
                                        variant="outline"
                                        onClick={() => {
                                            const primaryDomain = allowedEmailDomains?.[0] || 'institution.edu';
                                            const samplePrefix = userType === 'student' ? 'student' : userType === 'faculty' ? 'faculty' : 'hod';
                                            const template = `email\n${samplePrefix}@${primaryDomain}`;
                                            const blob = new Blob([template], { type: 'text/csv' });
                                            const url = URL.createObjectURL(blob);
                                            const a = document.createElement('a'); a.href = url; a.download = 'template.csv'; a.click();
                                        }}
                                        className="flex-1 rounded-2xl h-12 text-base font-bold border-2 border-border text-textSecondary hover:bg-surfaceAlt hover:border-primary hover:text-primary transition-all"
                                    >
                                        <Download className="w-5 h-5 mr-2" />
                                        Get Template
                                    </Button>
                                </div>

                                <div className="mt-4 px-4 md:px-6 py-3 md:py-4 bg-warning/10 rounded-[20px] border border-warning/20 flex items-center gap-3 max-w-[420px]">
                                    <AlertCircle className="w-5 h-5 text-warning shrink-0" />
                                    <p className="text-sm text-warning font-semibold leading-relaxed">
                                        {allowedEmailDomains && allowedEmailDomains.length > 0 ? `Emails must end with @${allowedEmailDomains.join(', @')}` : 'Please ensure all emails are valid institution addresses.'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                );

            case 4:
                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-5 pb-2">
                        {!result ? (
                            <div className="space-y-6 px-3 md:px-6">
                                <div className="flex items-center justify-center pb-2 border-b border-border relative">
                                    <h3 className="text-lg font-black text-text tracking-tight">Review & Validate</h3>
                                    <Button variant="ghost" size="sm" onClick={() => { setCsvFile(null); setValidationResult(null); setCurrentStep(3); }} className="absolute right-0 text-textSecondary hover:text-error hover:bg-error/10 font-bold rounded-[10px] h-9 px-2 md:px-4 transition-all flex items-center gap-1.5 ">
                                        <X className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Change File</span>
                                    </Button>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                                    {[{ l: 'Total', v: validationResult?.totalRows, text: 'text-text', bg: 'bg-surfaceAlt' }, { l: 'New', v: validationResult?.validRows, text: 'text-success', bg: 'bg-success/10' }, { l: 'Registered', v: validationResult?.duplicateRows, text: 'text-warning', bg: 'bg-warning/10' }, { l: 'Invalid', v: validationResult?.invalidRows, text: 'text-error', bg: 'bg-error/10' }].map(s => (
                                        <div key={s.l} className={`p-3 md:p-5 rounded-[18px] md:rounded-[24px] ${s.bg} border-2 border-background text-center shadow-sm`}>
                                            <div className={`text-xl md:text-3xl font-black ${s.text}`}>{s.v}</div>
                                            <div className="text-xs uppercase font-bold tracking-wider text-textSecondary mt-1">{s.l}</div>
                                        </div>
                                    ))}
                                </div>

                                <div className="rounded-2xl md:rounded-[32px] border border-border overflow-hidden bg-surface shadow-sm">
                                    <div className="p-4 border-b border-border bg-surfaceAlt/30 flex justify-between items-center">
                                        <h4 className="text-sm font-bold text-text uppercase tracking-wider">Data Preview</h4>
                                    </div>
                                    <div className="h-[280px] overflow-auto relative overscroll-contain">
                                        <table className="w-full min-w-[480px] caption-bottom text-sm">
                                            <thead className="[&_tr]:border-b bg-surfaceAlt sticky top-0">
                                                <tr className="border-b border-border">
                                                    <th className="h-10 px-6 text-center w-16 font-bold uppercase text-xs text-textSecondary">#</th>
                                                    <th className="h-10 px-4 text-left font-bold uppercase text-xs text-textSecondary">Email Address</th>
                                                    <th className="h-10 px-4 text-center w-32 font-bold uppercase text-xs text-textSecondary">Status</th>
                                                    <th className="h-10 px-4 text-center font-bold uppercase text-xs text-textSecondary">Errors</th>
                                                </tr>
                                            </thead>
                                            <tbody className="[&_tr:last-child]:border-0">
                                                {validationResult?.rows.map((row) => (
                                                    <tr key={row.rowNumber} className={`border-b border-border transition-colors ${!row.valid && !row.isDuplicate ? 'bg-error/10' : row.isDuplicate ? 'bg-warning/10' : ''}`}>
                                                        <td className="p-4 px-6 text-textSecondary font-bold text-center">{row.rowNumber}</td>
                                                        <td className="p-4 font-medium text-text text-left">{row.data.email}</td>
                                                        <td className="p-4 text-center">
                                                            {row.isDuplicate ? (
                                                                <span className="inline-block px-3 py-1.5 bg-warning/15 text-warning text-xs font-bold uppercase rounded-md">Registered</span>
                                                            ) : row.valid ? (
                                                                <span className="inline-block px-3 py-1.5 bg-success/15 text-success text-xs font-bold uppercase rounded-md">Approved</span>
                                                            ) : (
                                                                <span className="inline-block px-3 py-1.5 bg-error/15 text-error text-xs font-bold uppercase rounded-md">Rejected</span>
                                                            )}
                                                        </td>
                                                        <td className={`p-4 ${row.isDuplicate ? 'text-warning' : 'text-error'} text-xs font-medium text-center`}>{row.errors.join(' • ')}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                <Button size="lg" className="w-full rounded-[24px] h-16 font-black text-lg shadow-xl shadow-primary/20 bg-primary hover:bg-primary/90 transition-all transform hover:scale-[1.01] !text-primary-foreground" onClick={handleUpload} disabled={(validationResult && (validationResult.invalidRows > 0 || validationResult.validRows === 0)) || uploading}>
                                    {uploading ? <Loader2 className="w-6 h-6 animate-spin mr-3" /> : <UploadCloud className="w-6 h-6 mr-3" />}
                                    {uploading ? 'Processing Data...' : 'Confirm & Finalize Upload'}
                                </Button>
                                {error && <div className="p-5 bg-error/10 border border-error/20 rounded-[20px] flex items-center gap-4 text-error text-sm font-bold shadow-sm"><AlertCircle className="w-5 h-5 shrink-0" />{error}</div>}
                            </div>
                        ) : (
                            <div className="text-center py-12 space-y-8 px-6">
                                <motion.div
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    transition={{ type: 'spring', damping: 14, stiffness: 120, delay: 0.1 }}
                                    className="relative mx-auto w-28 h-28"
                                >
                                    {/* Outer glow ring */}
                                    <motion.div
                                        initial={{ scale: 0.8, opacity: 0 }}
                                        animate={{ scale: 1.15, opacity: 0 }}
                                        transition={{ repeat: Infinity, duration: 2, ease: 'easeOut' }}
                                        className="absolute inset-0 rounded-[36px] bg-success/30"
                                    />
                                    {/* Icon container */}
                                    <div className="w-28 h-28 rounded-[36px] bg-success flex items-center justify-center shadow-2xl shadow-success/40">
                                        <motion.div
                                            initial={{ pathLength: 0, opacity: 0 }}
                                            animate={{ pathLength: 1, opacity: 1 }}
                                            transition={{ delay: 0.3, duration: 0.5, ease: 'easeOut' }}
                                        >
                                            <svg viewBox="0 0 24 24" className="w-14 h-14" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                <motion.path
                                                    d="M5 13l4 4L19 7"
                                                    initial={{ pathLength: 0 }}
                                                    animate={{ pathLength: 1 }}
                                                    transition={{ delay: 0.4, duration: 0.6, ease: 'easeOut' }}
                                                />
                                            </svg>
                                        </motion.div>
                                    </div>
                                </motion.div>

                                <motion.div
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ delay: 0.5, duration: 0.4 }}
                                    className="space-y-2"
                                >
                                    <h2 className="text-4xl font-black text-text tracking-tight">Upload Complete</h2>
                                    <p className="text-textSecondary font-medium">Successfully added <span className="text-text font-black">{result.success}</span> users to the system</p>
                                </motion.div>

                                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.4 }}>
                                    <Button onClick={resetFlow} className="rounded-[20px] h-14 px-10 font-black text-base bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all !text-primary-foreground">Upload Another List</Button>
                                </motion.div>
                            </div>
                        )}
                    </motion.div>
                );
            default: return null;
        }
    };

    return (
        <>
            <PageHeader
                title="Eligibility Upload"
                description={selectedInstitute ? `Configure academic eligibility for ${selectedInstitute.name}` : !isAdminScope ? `Configure academic eligibility for ${ownInstituteName}` : 'Configure academic eligibility with precision'}
                icon={<UploadCloud className="w-6 h-6" />}
                actions={isAdminScope && (
                    <InstituteSelect institutes={institutes} value={instituteId} onChange={switchInstitute} />
                )}
            />

            <div className="lg:px-6 lg:pb-6">
                <div className="max-w-6xl mx-auto">
                    <div className="max-w-4xl mx-auto space-y-10">
                        <div className="max-w-xl mx-auto relative px-6">
                            <div className="absolute top-[18px] left-6 right-6 h-0.5 bg-border rounded-full -z-10" />
                            <motion.div initial={{ width: 0 }} animate={{ width: `${((currentStep - 1) / 3) * 100}%` }} className="absolute top-[18px] left-6 h-0.5 bg-primary rounded-full -z-10 transition-all duration-1000 ease-in-out" />

                            <div className="flex justify-between items-center">
                                {STEPS.map((s) => (
                                    <div key={s.id} className="flex flex-col items-center gap-3">
                                        <div className={`w-12 h-12 rounded-[14px] flex items-center justify-center border-2 transition-all duration-700 ${s.id === currentStep || s.id < currentStep ? 'bg-primary border-background text-primary-foreground shadow-lg shadow-primary/20 scale-110' : 'bg-surface border-border text-textSecondary'}`}>
                                            {s.id < currentStep ? <Check className="w-6 h-6" /> : <s.icon className={`w-6 h-6 ${s.id === currentStep ? 'text-primary-foreground' : 'text-textSecondary'}`} />}
                                        </div>
                                        <span className={`text-xs font-bold uppercase tracking-wider ${s.id === currentStep ? 'text-primary' : 'text-textSecondary'}`}>{s.title}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <AnimatePresence mode="wait">
                            <GlassCard key="main-container" className="border-none shadow-[0_24px_80px_-16px_oklch(0%_0_0/0.08)] rounded-[28px] md:rounded-[48px] relative bg-surface" hoverEffect={false}>
                                <div className="relative min-h-[400px]">
                                    {currentStep > 1 && (
                                        <motion.button initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                                            onClick={handleBack} className={`absolute left-3 top-3 md:left-6 md:top-6 rounded-xl bg-surfaceAlt text-textSecondary hover:text-primary hover:bg-primary/5 transition-all z-20 flex items-center justify-center ${TOUCH_TARGET_CLASS}`}>
                                            <ArrowLeft className="w-5 h-5" />
                                        </motion.button>
                                    )}
                                    <div className="p-4 pb-6 md:p-8 md:pb-10">{renderStepContent()}</div>
                                </div>
                            </GlassCard>
                        </AnimatePresence>
                    </div>
                </div>
            </div>
        </>
    );
}
