import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, GraduationCap, Eye, UploadCloud, AlertCircle, Check, Download, ArrowLeft, Layout, ClipboardCheck, FileUp, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { EligibilityUploadSkeleton } from './AdminPageSkeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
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
// header) — storageKey="eligibility-upload" namespaces it apart from every
// other gated admin page's own selection.
export function EligibilityUpload() {
    return (
        <InstituteScopeProvider storageKey="eligibility-upload">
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
            return <EligibilityUploadSkeleton />;
        }
        return (
            <PageRoot>
                <PageHeader title="Eligibility upload" icon={<UploadCloud className="w-6 h-6" />} iconVariant="bare" />
                <PageEmptyRegion variant="belowHeader">
                    <EmptyState
                        variant="empty"
                        title="No active institutes yet"
                        description="Approve an institute enrolment request first — see Institute Enrolments."
                    />
                </PageEmptyRegion>
            </PageRoot>
        );
    }

    // First-ever load only (isLoading is false once cached data exists): a
    // real skeleton instead of a blank frame — Suspense's fallback above only
    // covers the lazy-chunk load, not this component's own data fetch, so a
    // bare `return null` here flashed blank on every visit (O4).
    if (loading) {
        return <EligibilityUploadSkeleton />;
    }

    if (existingUsersQuery.isError) {
        return (
            <PageRoot>
                <PageHeader title="Eligibility upload" icon={<UploadCloud className="w-6 h-6" />} iconVariant="bare" />
                <PageEmptyRegion variant="belowHeader">
                    <EmptyState
                        variant="error"
                        title="Couldn't load eligibility"
                        description="Something went wrong while preparing the duplicate-check list."
                        action={<Button onClick={() => existingUsersQuery.refetch()}>Retry</Button>}
                    />
                </PageEmptyRegion>
            </PageRoot>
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

    const visibleSteps = userType === 'student'
        ? STEPS
        : STEPS.filter((s) => s.id !== 2);

    const renderStepContent = () => {
        switch (currentStep) {
            case 1:
                return (
                    <div className="space-y-4">
                        <div>
                            <h2 className="font-heading text-lg font-semibold text-text">Who is this list for?</h2>
                            <p className="mt-1 text-sm text-textSecondary">Choose a roster type. Students also need a track.</p>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {([
                                { type: 'student' as const, icon: GraduationCap, title: 'Students', body: 'Enrol into a term track', onPick: () => { setUserType('student'); handleNext(); } },
                                { type: 'faculty' as const, icon: Users, title: 'Faculty', body: 'Supervision roster', onPick: () => { setUserType('faculty'); setCurrentStep(3); } },
                                { type: 'view-only' as const, icon: Eye, title: 'View-only', body: 'Dean / HOD read access', onPick: () => { setUserType('view-only'); setCurrentStep(3); } },
                            ]).map((opt) => {
                                const selected = userType === opt.type;
                                const Icon = opt.icon;
                                return (
                                    <button
                                        key={opt.type}
                                        type="button"
                                        onClick={opt.onPick}
                                        className={`flex flex-col items-start gap-3 rounded-lg border p-4 text-left transition-[border-color,background-color] duration-150 ${selected ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:border-primary/30'}`}
                                    >
                                        <div className={`flex h-9 w-9 items-center justify-center rounded-md ${selected ? 'bg-primary text-primary-foreground' : 'bg-surfaceAlt text-textSecondary'}`}>
                                            <Icon className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-semibold text-text">{opt.title}</p>
                                            <p className="mt-0.5 text-xs text-textSecondary">{opt.body}</p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );

            case 2: {
                if (termsLoading || (activeTerm && tracksLoading)) {
                    return (
                        <div className="space-y-3 py-4">
                            <div className="h-5 w-40 animate-pulse rounded bg-surfaceAlt" />
                            <div className="grid gap-3 sm:grid-cols-3">
                                {[1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-surfaceAlt" />)}
                            </div>
                        </div>
                    );
                }

                if (!activeTerm) {
                    return (
                        <div className="flex min-h-[280px] flex-1 items-center justify-center">
                            <DashedEmptyRegion
                                className="w-full"
                                title="No active term"
                                description="Create and activate a term in Term Plan before uploading student eligibility."
                                action={<Button onClick={() => navigate('/dashboard/admin/terms')}>Open Term Plan</Button>}
                            />
                        </div>
                    );
                }

                if (finalizedTracks.length === 0) {
                    return (
                        <div className="flex min-h-[280px] flex-1 items-center justify-center">
                            <DashedEmptyRegion
                                className="w-full"
                                title="No finalized tracks"
                                description={`${activeTerm.academicYear} ${activeTerm.name} has no finalized tracks yet. Lock a track's mark scheme in Term Plan first.`}
                                action={<Button onClick={() => navigate('/dashboard/admin/terms')}>Open Term Plan</Button>}
                            />
                        </div>
                    );
                }

                return (
                    <div className="space-y-4">
                        <div>
                            <h2 className="font-heading text-lg font-semibold text-text">Select a track</h2>
                            <p className="mt-1 text-sm text-textSecondary">{activeTerm.academicYear} · {activeTerm.name}</p>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {finalizedTracks.map((track) => {
                                const { code, label } = trackDisplay(track);
                                const selected = selectedTrackId === track._id;
                                return (
                                    <button
                                        key={track._id}
                                        type="button"
                                        onClick={() => { setSelectedTrackId(track._id); handleNext(); }}
                                        className={`relative rounded-lg border p-4 text-left transition-[border-color] duration-150 ${selected ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:border-primary/30'}`}
                                    >
                                        <p className={`text-xs font-semibold uppercase tracking-wider ${selected ? 'text-primary' : 'text-textSecondary'}`}>{code}</p>
                                        <p className="mt-1 text-sm font-semibold text-text">{label}</p>
                                        {selected && <Check className="absolute right-3 top-3 h-4 w-4 text-primary" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            }

            case 3:
                return (
                    <div className="space-y-4">
                        <div>
                            <h2 className="font-heading text-lg font-semibold text-text">Upload CSV</h2>
                            {userType === 'student' && selectedTrack && activeTerm && (
                                <p className="mt-1 text-sm text-textSecondary">
                                    {trackDisplay(selectedTrack).code} · {activeTerm.academicYear} {activeTerm.name}
                                </p>
                            )}
                        </div>

                        <div
                            className={`rounded-lg border border-dashed p-8 text-center transition-[border-color,background-color] duration-150 ${dragActive ? 'border-primary bg-primary/5' : 'border-border bg-surfaceAlt/40 hover:border-primary/30'}`}
                            onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}
                        >
                            <input ref={fileInputRef} type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])} className="hidden" />
                            <UploadCloud className="mx-auto h-8 w-8 text-textSecondary" />
                            <p className="mt-3 text-sm font-semibold text-text">Drop a CSV here, or browse</p>
                            <p className="mt-1 text-xs text-textSecondary">One email per row. Header row optional.</p>
                            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                                <Button type="button" variant="primary" onClick={() => fileInputRef.current?.click()}>
                                    <FileUp className="mr-2 h-4 w-4" /> Choose file
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => {
                                        const primaryDomain = allowedEmailDomains?.[0] || 'institution.edu';
                                        const samplePrefix = userType === 'student' ? 'student' : userType === 'faculty' ? 'faculty' : 'hod';
                                        const template = `email\n${samplePrefix}@${primaryDomain}`;
                                        const blob = new Blob([template], { type: 'text/csv' });
                                        const url = URL.createObjectURL(blob);
                                        const a = document.createElement('a'); a.href = url; a.download = 'template.csv'; a.click();
                                    }}
                                >
                                    <Download className="mr-2 h-4 w-4" /> Download template
                                </Button>
                            </div>
                            <p className="mt-4 text-xs text-textSecondary">
                                {allowedEmailDomains && allowedEmailDomains.length > 0
                                    ? `Emails must use @${allowedEmailDomains.join(', @')}`
                                    : 'Use valid institution email addresses.'}
                            </p>
                        </div>
                    </div>
                );

            case 4:
                return (
                    <div className="space-y-5">
                        {!result ? (
                            <>
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <h2 className="font-heading text-lg font-semibold text-text">Review</h2>
                                        <p className="mt-1 text-sm text-textSecondary">{csvFile?.name ?? 'Uploaded list'}</p>
                                    </div>
                                    <Button variant="ghost" size="sm" onClick={() => { setCsvFile(null); setValidationResult(null); setCurrentStep(3); }}>
                                        <X className="mr-1.5 h-3.5 w-3.5" /> Change file
                                    </Button>
                                </div>

                                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                    {[
                                        { l: 'Total', v: validationResult?.totalRows ?? 0 },
                                        { l: 'New', v: validationResult?.validRows ?? 0 },
                                        { l: 'Already listed', v: validationResult?.duplicateRows ?? 0 },
                                        { l: 'Invalid', v: validationResult?.invalidRows ?? 0 },
                                    ].map((s) => (
                                        <div key={s.l} className="rounded-lg border border-border bg-surface px-3 py-3">
                                            <p className="text-lg font-semibold tabular-nums text-text">{s.v}</p>
                                            <p className="text-xs text-textSecondary">{s.l}</p>
                                        </div>
                                    ))}
                                </div>

                                <div className="overflow-hidden rounded-lg border border-border">
                                    <div className="max-h-[280px] overflow-auto">
                                        <table className="w-full min-w-[480px] text-sm">
                                            <thead className="sticky top-0 bg-surfaceAlt">
                                                <tr className="border-b border-border text-left text-xs font-semibold text-textSecondary">
                                                    <th className="px-4 py-2.5 w-12">#</th>
                                                    <th className="px-4 py-2.5">Email</th>
                                                    <th className="px-4 py-2.5">Status</th>
                                                    <th className="px-4 py-2.5">Notes</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {validationResult?.rows.map((row) => (
                                                    <tr key={row.rowNumber} className="border-b border-border last:border-0">
                                                        <td className="px-4 py-2.5 tabular-nums text-textSecondary">{row.rowNumber}</td>
                                                        <td className="px-4 py-2.5 text-text">{row.data.email}</td>
                                                        <td className="px-4 py-2.5">
                                                            {row.isDuplicate ? (
                                                                <Badge variant="warning" size="sm">Listed</Badge>
                                                            ) : row.valid ? (
                                                                <Badge variant="success" size="sm">Ready</Badge>
                                                            ) : (
                                                                <Badge variant="error" size="sm">Invalid</Badge>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-xs text-textSecondary">{row.errors.join(' · ') || '—'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="primary"
                                        loading={uploading}
                                        onClick={handleUpload}
                                        disabled={(validationResult && (validationResult.invalidRows > 0 || validationResult.validRows === 0)) || uploading}
                                    >
                                        <UploadCloud className="mr-2 h-4 w-4" />
                                        {uploading ? 'Uploading' : 'Confirm upload'}
                                    </Button>
                                </div>
                                {error && (
                                    <div className="flex items-start gap-2 rounded-lg border border-error/20 bg-error/10 px-3 py-2.5 text-sm text-error">
                                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                        {error}
                                    </div>
                                )}
                            </>
                        ) : (
                            <DashedEmptyRegion
                                icon={Check}
                                title="Upload complete"
                                description={`Added ${result.success} ${result.success === 1 ? 'person' : 'people'} to the roster.`}
                                action={<Button variant="primary" onClick={resetFlow}>Upload another list</Button>}
                            />
                        )}
                    </div>
                );
            default: return null;
        }
    };

    return (
        <PageRoot>
            <PageHeader
                title="Eligibility upload"
                icon={<UploadCloud className="w-6 h-6" />}
                iconVariant="bare"
                actions={isAdminScope && (
                    <InstituteSelect institutes={institutes} value={instituteId} onChange={switchInstitute} />
                )}
            />

            <AdminPageBody fill className="space-y-5">
                    <ol className="flex flex-wrap items-center gap-1 text-sm">
                        {visibleSteps.map((s, i) => {
                            const done = s.id < currentStep || (userType !== 'student' && s.id === 1 && currentStep >= 3);
                            const active = s.id === currentStep;
                            return (
                                <li key={s.id} className="flex items-center gap-1">
                                    {i > 0 && <span className="mx-1 text-border">/</span>}
                                    <span className={active ? 'font-medium text-text' : done ? 'text-textSecondary' : 'text-textSecondary/70'}>
                                        {s.title}
                                    </span>
                                </li>
                            );
                        })}
                    </ol>

                    <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-surface p-4 sm:p-6">
                        {currentStep > 1 && (
                            <button
                                type="button"
                                onClick={handleBack}
                                className="mb-4 inline-flex items-center gap-1.5 text-sm text-textSecondary hover:text-text"
                            >
                                <ArrowLeft className="h-4 w-4" /> Back
                            </button>
                        )}
                        <div className="flex min-h-0 flex-1 flex-col">
                            {renderStepContent()}
                        </div>
                    </div>
            </AdminPageBody>
        </PageRoot>
    );
}
