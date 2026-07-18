import { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, GraduationCap, UploadCloud, FileText, AlertCircle, Check, Loader2, Download, ArrowLeft, Layout, ClipboardCheck, FileUp, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { GlassCard } from '../../components/ui';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "../../components/ui/table";
import { fadeUp, staggerContainer } from '../../utils/animations';
import { apiClient } from '../../utils/api';
import { useInstituteInfo } from '../legal/useInstituteInfo';

type UserType = 'student' | 'faculty';
type ProjectType = 'IDP' | 'UROP' | 'CAPSTONE';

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
    { id: 2, title: 'Category', icon: Layout },
    { id: 3, title: 'Upload', icon: FileUp },
    { id: 4, title: 'Review', icon: ClipboardCheck }
];

export function EligibilityUpload() {
    // State
    const [currentStep, setCurrentStep] = useState(1);
    const [userType, setUserType] = useState<UserType | null>(null);
    const [projectType, setProjectType] = useState<ProjectType | null>(null);
    const [csvFile, setCsvFile] = useState<File | null>(null);
    const [csvData, setCsvData] = useState('');
    const [dragActive, setDragActive] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
    const [showPreview, setShowPreview] = useState(true);
    const { allowedEmailDomains } = useInstituteInfo();

    const fileInputRef = useRef<HTMLInputElement>(null);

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

    const uploadMutation = useApiMutation<any, { endpoint: string; payload: Record<string, unknown> }>(
        ({ endpoint, payload }) => apiClient.post(endpoint, payload),
        { invalidates: [queryKeys.admin.users()], errorToast: false }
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
                if (userType === 'faculty') {
                    setUserType(null);
                    setCurrentStep(1);
                } else {
                    setProjectType(null);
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
        setProjectType(null);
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
                if (!allowedEmailDomains.some(d => d.toLowerCase() === domainStr)) {
                    rowErrors.push(`Email domain must be one of: ${allowedEmailDomains.join(', ')}`);
                }
            }
            
            if (rowErrors.length === 0 && existingUsers.has(email)) {
                isDuplicate = true;
                const currentRole = existingUsers.get(email);

                if (userType === 'faculty') {
                    if (currentRole === 'faculty') {
                        rowErrors.push('Already registered as Faculty');
                    } else {
                        rowErrors.push(`Already registered as ${currentRole?.replace('-student', '').toUpperCase()}`);
                    }
                } else {
                    const targetRole = `${projectType?.toLowerCase()}-student`;
                    if (currentRole === targetRole) {
                        rowErrors.push('Already registered for this category');
                    } else {
                        rowErrors.push(`Mismatch: Registered as ${currentRole?.replace('-student', '').toUpperCase()}`);
                    }
                }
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

    // First-ever load only (isLoading is false once cached data exists): a
    // real skeleton instead of a blank frame — Suspense's fallback above only
    // covers the lazy-chunk load, not this component's own data fetch, so a
    // bare `return null` here flashed blank on every visit (O4).
    if (loading) {
        return <DashboardPageSkeleton />;
    }

    if (existingUsersQuery.isError) {
        return (
            <div className="max-w-4xl mx-auto pt-4">
                <EmptyState
                    variant="error"
                    title="Couldn't load the eligibility portal"
                    description="Something went wrong while preparing the duplicate-check list."
                    action={<Button onClick={() => existingUsersQuery.refetch()}>Retry</Button>}
                />
            </div>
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
            const endpoint = userType === 'faculty' ? '/eligibility/faculty/upload' : '/eligibility/upload';
            const payload = userType === 'faculty' ? { csvData } : { csvData, projectType };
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
                        <h2 className="text-xl font-heading font-black text-slate-800 mb-6 text-center tracking-tight">Who are you uploading for?</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 px-4 pb-2">
                            <motion.button
                                whileHover={{ scale: 1.02, backgroundColor: 'rgba(248, 250, 252, 1)' }}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => { setUserType('student'); handleNext(); }}
                                className={`group p-8 rounded-[28px] border-2 transition-all duration-500 relative flex flex-col items-center gap-5 ${userType === 'student' ? 'border-primary bg-primary/5 ring-4 ring-primary/5' : 'border-slate-100 bg-white hover:border-primary/20'}`}
                            >
                                <div className={`p-5 rounded-[20px] transition-all duration-500 ${userType === 'student' ? 'bg-primary text-white shadow-xl shadow-primary/20' : 'bg-slate-50 text-slate-400 group-hover:bg-primary group-hover:text-white group-hover:shadow-lg'}`}>
                                    <GraduationCap className="w-10 h-10" />
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-[#154259] mb-1">Students</h3>
                                    <p className="text-sm text-slate-500 leading-relaxed font-medium">Upload eligibility list for student<br />project applications</p>
                                </div>
                            </motion.button>

                            <motion.button
                                whileHover={{ scale: 1.02, backgroundColor: 'rgba(248, 250, 252, 1)' }}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => { setUserType('faculty'); setCurrentStep(3); }}
                                className={`group p-8 rounded-[28px] border-2 transition-all duration-500 relative flex flex-col items-center gap-5 ${userType === 'faculty' ? 'border-primary bg-primary/5 ring-4 ring-primary/5' : 'border-slate-100 bg-white hover:border-primary/20'}`}
                            >
                                <div className={`p-5 rounded-[20px] transition-all duration-500 ${userType === 'faculty' ? 'bg-primary text-white shadow-xl shadow-primary/20' : 'bg-slate-50 text-slate-400 group-hover:bg-primary group-hover:text-white group-hover:shadow-lg'}`}>
                                    <Users className="w-10 h-10" />
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-[#154259] mb-1">Faculty</h3>
                                    <p className="text-sm text-slate-500 leading-relaxed font-medium">Upload faculty roster for<br />project supervision</p>
                                </div>
                            </motion.button>
                        </div>
                    </motion.div>
                );

            case 2:
                const categories = [
                    { id: 'IDP', name: 'IDP', fullName: 'Interdisciplinary Project' },
                    { id: 'UROP', name: 'UROP', fullName: 'Undergraduate Research Opportunity program' },
                    { id: 'CAPSTONE', name: 'Capstone', fullName: 'Capstone Project' }
                ] as const;

                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-8">
                        <h2 className="text-xl font-heading font-black text-slate-800 text-center tracking-tight">Select Project Category</h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 px-6 pb-6">
                            {categories.map((cat) => (
                                <motion.button
                                    key={cat.id}
                                    whileHover={{ scale: 1.03, translateY: -4 }}
                                    whileTap={{ scale: 0.97 }}
                                    onClick={() => { setProjectType(cat.id as ProjectType); handleNext(); }}
                                    className={`relative p-6 rounded-[28px] border-2 transition-all duration-500 flex flex-col items-center text-center gap-4 h-full min-h-[180px] justify-center ${projectType === cat.id ? 'border-primary bg-primary/5 shadow-inner' : 'border-slate-50 bg-slate-50/50 hover:bg-white hover:border-primary/20'}`}
                                >
                                    <div className={`font-black text-2xl uppercase tracking-wider transition-all duration-500 mb-2 ${projectType === cat.id ? 'text-[#154259]' : 'text-slate-400'}`}>
                                        {cat.name}
                                    </div>
                                    <div className="flex flex-col justify-center min-h-[48px]">
                                        <p className={`font-bold text-base leading-tight px-1 ${projectType === cat.id ? 'text-[#154259]' : 'text-slate-500'}`}>{cat.fullName}</p>
                                    </div>
                                    {projectType === cat.id && (
                                        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute top-4 right-4 bg-primary text-white p-1 rounded-full">
                                            <Check className="w-3 h-3" />
                                        </motion.div>
                                    )}
                                </motion.button>
                            ))}
                        </div>
                    </motion.div>
                );

            case 3:
                return (
                    <motion.div initial="hidden" animate="visible" exit="exit" variants={stepVariants} className="space-y-6 pb-2">
                        <div className="text-center space-y-1.5">
                            <h2 className="text-2xl font-black text-[#154259] tracking-tight">Upload CSV File</h2>
                        </div>

                        <div className={`mx-6 relative border-2 border-dashed rounded-[32px] p-10 transition-all duration-700 group ${dragActive ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-slate-100 bg-slate-50/30 hover:border-primary/30 hover:bg-white'}`}
                            onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}>
                            <input ref={fileInputRef} type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])} className="hidden" />
                            <div className="flex flex-col items-center gap-5">
                                <motion.div animate={dragActive ? { rotate: [0, -10, 10, 0], scale: 1.05 } : {}} className={`p-6 rounded-[24px] transition-all duration-500 ${dragActive ? 'bg-primary text-white' : 'bg-white text-slate-300 shadow-sm group-hover:text-primary'}`}>
                                    <UploadCloud className="w-12 h-12" />
                                </motion.div>
                                <div className="text-center">
                                    <p className="text-lg font-bold text-slate-700">Drop file here or click to browse</p>
                                    <p className="text-sm text-slate-500 mt-1 font-medium italic">Standard CSV format required</p>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-4 w-full justify-center px-8">
                                    <Button
                                        onClick={() => fileInputRef.current?.click()}
                                        className="flex-1 rounded-2xl h-12 text-base font-bold shadow-lg bg-[#154259] hover:bg-[#1c4d66] text-white transition-all transform hover:scale-[1.02] active:scale-[0.98]"
                                    >
                                        <FileUp className="w-5 h-5 mr-2" />
                                        Select CSV File
                                    </Button>
                                    <Button
                                        variant="outline"
                                        onClick={() => {
                                            const primaryDomain = allowedEmailDomains?.[0] || 'institution.edu';
                                            const template = `email\n${userType === 'student' ? 'student' : 'faculty'}@${primaryDomain}`;
                                            const blob = new Blob([template], { type: 'text/csv' });
                                            const url = URL.createObjectURL(blob);
                                            const a = document.createElement('a'); a.href = url; a.download = 'template.csv'; a.click();
                                        }}
                                        className="flex-1 rounded-2xl h-12 text-base font-bold border-2 border-slate-200 text-slate-600 hover:bg-slate-50 hover:border-[#154259] hover:text-[#154259] transition-all"
                                    >
                                        <Download className="w-5 h-5 mr-2" />
                                        Get Template
                                    </Button>
                                </div>

                                <div className="mt-4 px-6 py-4 bg-amber-50/40 rounded-[20px] border border-amber-100/50 flex items-center gap-3 max-w-[420px]">
                                    <AlertCircle className="w-5 h-5 text-amber-500/80 shrink-0" />
                                    <p className="text-sm text-amber-800/80 font-semibold leading-relaxed">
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
                            <div className="space-y-6 px-6">
                                <div className="flex items-center justify-center pb-2 border-b border-slate-50 relative">
                                    <h3 className="text-lg font-black text-slate-800 tracking-tight">Review & Validate</h3>
                                    <Button variant="ghost" size="sm" onClick={() => { setCsvFile(null); setValidationResult(null); setCurrentStep(3); }} className="absolute right-0 text-slate-400 hover:text-rose-500 hover:bg-rose-50 font-bold rounded-[10px] h-9 px-4 transition-all flex items-center gap-1.5 ">
                                        <X className="w-3.5 h-3.5" /> Change File
                                    </Button>
                                </div>

                                <div className="grid grid-cols-4 gap-4">
                                    {[{ l: 'Total', v: validationResult?.totalRows, c: 'slate-600', bg: 'slate-50' }, { l: 'New', v: validationResult?.validRows, c: 'emerald-600', bg: 'emerald-50/60' }, { l: 'Registered', v: validationResult?.duplicateRows, c: 'amber-600', bg: 'amber-50/60' }, { l: 'Invalid', v: validationResult?.invalidRows, c: 'rose-600', bg: 'rose-50/60' }].map(s => (
                                        <div key={s.l} className={`p-5 rounded-[24px] ${s.bg} border-2 border-white text-center shadow-sm`}>
                                            <div className={`text-3xl font-black text-${s.c}`}>{s.v}</div>
                                            <div className="text-xs uppercase font-bold tracking-wider text-slate-500 mt-1">{s.l}</div>
                                        </div>
                                    ))}
                                </div>

                                <div className="rounded-[32px] border border-slate-100 overflow-hidden bg-white shadow-sm">
                                    <div className="p-4 border-b border-slate-50 bg-slate-50/30 flex justify-between items-center">
                                        <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Data Preview</h4>
                                    </div>
                                    <div className="h-[280px] overflow-y-auto relative overscroll-contain">
                                        <table className="w-full caption-bottom text-sm">
                                            <thead className="[&_tr]:border-b bg-slate-50 sticky top-0">
                                                <tr className="border-b">
                                                    <th className="h-10 px-6 text-center w-16 font-bold uppercase text-xs text-slate-500">#</th>
                                                    <th className="h-10 px-4 text-left font-bold uppercase text-xs text-slate-500">Email Address</th>
                                                    <th className="h-10 px-4 text-center w-32 font-bold uppercase text-xs text-slate-500">Status</th>
                                                    <th className="h-10 px-4 text-center font-bold uppercase text-xs text-slate-500">Errors</th>
                                                </tr>
                                            </thead>
                                            <tbody className="[&_tr:last-child]:border-0">
                                                {validationResult?.rows.map((row) => (
                                                    <tr key={row.rowNumber} className={`border-b transition-colors ${!row.valid && !row.isDuplicate ? 'bg-rose-50/30' : row.isDuplicate ? 'bg-amber-50/30' : ''}`}>
                                                        <td className="p-4 px-6 text-slate-400 font-bold text-center">{row.rowNumber}</td>
                                                        <td className="p-4 font-medium text-slate-700 text-left">{row.data.email}</td>
                                                        <td className="p-4 text-center">
                                                            {row.isDuplicate ? (
                                                                <span className="inline-block px-3 py-1.5 bg-amber-100 text-amber-700 text-xs font-bold uppercase rounded-md">Registered</span>
                                                            ) : row.valid ? (
                                                                <span className="inline-block px-3 py-1.5 bg-emerald-100 text-emerald-700 text-xs font-bold uppercase rounded-md">Approved</span>
                                                            ) : (
                                                                <span className="inline-block px-3 py-1.5 bg-rose-100 text-rose-700 text-xs font-bold uppercase rounded-md">Rejected</span>
                                                            )}
                                                        </td>
                                                        <td className={`p-4 ${row.isDuplicate ? 'text-amber-600' : 'text-rose-600'} text-xs font-medium text-center`}>{row.errors.join(' • ')}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                <Button size="lg" style={{ color: 'white' }} className="w-full rounded-[24px] h-16 font-black text-lg shadow-xl shadow-[#154259]/20 bg-[#154259] hover:bg-[#1c4d66] transition-all transform hover:scale-[1.01] !text-white" onClick={handleUpload} disabled={(validationResult && (validationResult.invalidRows > 0 || validationResult.validRows === 0)) || uploading}>
                                    {uploading ? <Loader2 className="w-6 h-6 animate-spin mr-3" /> : <UploadCloud className="w-6 h-6 mr-3" />}
                                    {uploading ? 'Processing Data...' : 'Confirm & Finalize Upload'}
                                </Button>
                                {error && <div className="p-5 bg-rose-50 border border-rose-100 rounded-[20px] flex items-center gap-4 text-rose-600 text-sm font-bold shadow-sm"><AlertCircle className="w-5 h-5 shrink-0" />{error}</div>}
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
                                        className="absolute inset-0 rounded-[36px] bg-emerald-400/30"
                                    />
                                    {/* Icon container */}
                                    <div className="w-28 h-28 rounded-[36px] bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-2xl shadow-emerald-300/40">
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
                                    <h2 className="text-4xl font-black text-slate-900 tracking-tight">Upload Complete</h2>
                                    <p className="text-slate-400 font-medium">Successfully added <span className="text-slate-800 font-black">{result.success}</span> users to the system</p>
                                </motion.div>

                                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.4 }}>
                                    <Button onClick={resetFlow} style={{ color: 'white' }} className="rounded-[20px] h-14 px-10 font-black text-base bg-[#154259] hover:bg-[#1c4d66] shadow-lg shadow-[#154259]/20 transition-all !text-white">Upload Another List</Button>
                                </motion.div>
                            </div>
                        )}
                    </motion.div>
                );
            default: return null;
        }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-10 pb-8 pt-4">
            <div className="text-center space-y-2">
                <div className="inline-block px-3 py-1 bg-slate-50 rounded-full border border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Admin Dashboard</div>
                <h1 className="text-4xl font-heading font-black text-[#154259] tracking-tight">Eligibility Portal</h1>
                <p className="text-slate-500 text-base font-medium">Configure academic eligibility with precision</p>
            </div>

            <div className="max-w-xl mx-auto relative px-6">
                <div className="absolute top-[18px] left-6 right-6 h-0.5 bg-slate-100 rounded-full -z-10" />
                <motion.div initial={{ width: 0 }} animate={{ width: `${((currentStep - 1) / 3) * 100}%` }} className="absolute top-[18px] left-6 h-0.5 bg-primary rounded-full -z-10 transition-all duration-1000 ease-in-out" />

                <div className="flex justify-between items-center">
                    {STEPS.map((s) => (
                        <div key={s.id} className="flex flex-col items-center gap-3">
                            <div className={`w-12 h-12 rounded-[14px] flex items-center justify-center border-2 transition-all duration-700 ${s.id === currentStep || s.id < currentStep ? 'bg-[#154259] border-white text-white shadow-lg shadow-[#154259]/20 scale-110' : 'bg-white border-slate-100 text-slate-300'}`}>
                                {s.id < currentStep ? <Check className="w-6 h-6" /> : <s.icon className={`w-6 h-6 ${s.id === currentStep ? 'text-white' : 'text-slate-300'}`} />}
                            </div>
                            <span className={`text-xs font-bold uppercase tracking-wider ${s.id === currentStep ? 'text-[#154259]' : 'text-slate-400'}`}>{s.title}</span>
                        </div>
                    ))}
                </div>
            </div>

            <AnimatePresence mode="wait">
                <GlassCard key="main-container" className="border-none shadow-[0_24px_80px_-16px_rgba(0,0,0,0.06)] rounded-[48px] relative bg-white" hoverEffect={false}>
                    <div className="relative min-h-[400px]">
                        {currentStep > 1 && (
                            <motion.button initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                                onClick={handleBack} className="absolute left-6 top-6 p-2 rounded-xl bg-slate-50 text-slate-400 hover:text-primary hover:bg-primary/5 transition-all z-20">
                                <ArrowLeft className="w-5 h-5" />
                            </motion.button>
                        )}
                        <div className="p-8 pb-10">{renderStepContent()}</div>
                    </div>
                </GlassCard>
            </AnimatePresence>
        </div>
    );
}
