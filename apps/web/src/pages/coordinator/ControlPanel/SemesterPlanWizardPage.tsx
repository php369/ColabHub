import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronRight, Layers, Calendar, ClipboardList, AlertCircle, FolderOpen } from 'lucide-react';
import { DomComponent, Window } from './types';
import { DateRangePickerField } from '../../../components/ui/CompactDateRangePicker';
import { toast } from 'sonner';
import { api } from '@/utils/api';
import { parseZonedDateTime, getLocalTimeZone, now } from '@internationalized/date';
import { ConflictWarningModal } from './components/Modals/ConflictWarningModal';
import { useWindowManagement, WindowPayload } from './hooks/useWindowManagement';
import { useTermTracks } from './hooks/useTermTracks';
import { convertLocalDateTimeToISO } from './utils/dateTimeUtils';
import { ISTClock } from '../../../components/ui/ISTClock';
import { withAlpha } from '../../../utils/color';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useControlPanelBase } from './useControlPanelBase';

// Color Palette — Signal chart-hue family (see docs/design/SIGNAL_DESIGN_SYSTEM.md);
// Application's purple matches the app-wide locked Application Phase nav accent.
const PHASE_COLORS = {
    PROPOSAL: 'oklch(55% 0.19 25)',          // chart-5 red
    APPLICATION: 'oklch(55% 0.18 300)',      // chart-4 purple (locked Application Phase hue)
    COMPONENT_THEME: 'oklch(51% 0.19 262)',  // chart-1 blue (for step headers)
    COMPONENT_SUBMISSION: 'oklch(51% 0.19 262)', // chart-1 blue
    COMPONENT_ASSESSMENT: 'oklch(65% 0.15 75)',  // chart-3 gold
    GRADE_RELEASE: 'oklch(58% 0.13 165)',    // chart-2 teal/success
    NEUTRAL: 'oklch(48% 0.015 260)'
};

interface PhaseDates {
    startDate: string;
    endDate: string;
}

interface ComponentDates {
    submissionStart: string;
    submissionEnd: string;
    assessmentStart: string;
    assessmentEnd: string;
}

const emptyPhase = (): PhaseDates => ({ startDate: '', endDate: '' });
const emptyComponentDates = (): ComponentDates => ({ submissionStart: '', submissionEnd: '', assessmentStart: '', assessmentEnd: '' });

interface WizardStepDef {
    id: string;
    kind: 'track' | 'proposal' | 'application' | 'component' | 'grade-release' | 'preview';
    label: string;
    icon: any;
    description: string;
    color: string;
    componentKey?: string;
    component?: DomComponent;
}

// Build the dynamic step list from the selected track's DOM components (sorted by `order`).
// Replaces the old fixed project-type -> proposal -> application -> cla1 -> cla2 -> cla3 -> external
// -> grade-release -> preview sequence.
const buildSteps = (components: DomComponent[]): WizardStepDef[] => {
    const sorted = [...components].sort((a, b) => a.order - b.order);
    const steps: WizardStepDef[] = [
        { id: 'track', kind: 'track', label: 'Select Track', icon: Layers, description: 'Choose the finalized track to schedule', color: PHASE_COLORS.NEUTRAL },
        { id: 'proposal', kind: 'proposal', label: 'Proposal Phase', icon: FolderOpen, description: 'Set proposal submission dates', color: PHASE_COLORS.PROPOSAL },
        { id: 'application', kind: 'application', label: 'Application Phase', icon: Calendar, description: 'Set student application dates', color: PHASE_COLORS.APPLICATION },
    ];

    sorted.forEach(component => {
        steps.push({
            id: `component:${component.key}`,
            kind: 'component',
            label: component.name,
            icon: ClipboardList,
            description: `${component.kind === 'external' ? 'External' : 'Internal'} assessment cycle`,
            color: PHASE_COLORS.COMPONENT_THEME,
            componentKey: component.key,
            component
        });
    });

    steps.push({ id: 'grade-release', kind: 'grade-release', label: 'Grade Release', icon: Calendar, description: 'Final grade publication', color: PHASE_COLORS.GRADE_RELEASE });
    steps.push({ id: 'preview', kind: 'preview', label: 'Preview Plan', icon: CheckCircle2, description: 'Review and confirm schedule', color: PHASE_COLORS.NEUTRAL });

    return steps;
};

// Generate default 5-day blocks, sequentially, starting tomorrow — one block per phase, in order.
const generateDefaultSchedule = (components: DomComponent[]) => {
    const formatDateTime = (date: Date, hour: number) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}T${String(hour).padStart(2, '0')}:00:00`;
    };
    const addDays = (date: Date, days: number) => {
        const result = new Date(date);
        result.setDate(result.getDate() + days);
        return result;
    };

    let cursor = addDays(new Date(), 1); // tomorrow

    const nextPhase = (): PhaseDates => {
        const start = cursor;
        const end = addDays(start, 5);
        cursor = addDays(end, 1);
        return { startDate: formatDateTime(start, 9), endDate: formatDateTime(end, 21) };
    };

    const proposal = nextPhase();
    const application = nextPhase();

    const sorted = [...components].sort((a, b) => a.order - b.order);
    const componentDates: Record<string, ComponentDates> = {};
    sorted.forEach(component => {
        const submission = nextPhase();
        const assessment = nextPhase();
        componentDates[component.key] = {
            submissionStart: submission.startDate,
            submissionEnd: submission.endDate,
            assessmentStart: assessment.startDate,
            assessmentEnd: assessment.endDate
        };
    });

    const gradeRelease = nextPhase();

    return { proposal, application, componentDates, gradeRelease };
};

export function SemesterPlanWizardPage() {
    const navigate = useNavigate();
    const { basePath, rootLabel } = useControlPanelBase();
    const { createWindowsBulk } = useWindowManagement();
    // P9A.1: cache-backed query fetches itself — no fetch-on-mount effect.
    const { trackOptions, loading: tracksLoading } = useTermTracks();

    const [currentStep, setCurrentStep] = useState(0);
    const [maxStepReached, setMaxStepReached] = useState(0);
    const [selectedTrackId, setSelectedTrackId] = useState('');
    const [proposal, setProposal] = useState<PhaseDates>(emptyPhase());
    const [application, setApplication] = useState<PhaseDates>(emptyPhase());
    const [componentDates, setComponentDates] = useState<Record<string, ComponentDates>>({});
    const [gradeRelease, setGradeRelease] = useState<PhaseDates>(emptyPhase());
    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [showConflictModal, setShowConflictModal] = useState(false);

    const selectedTrackOption = useMemo(
        () => trackOptions.find(option => option.track._id === selectedTrackId),
        [trackOptions, selectedTrackId]
    );
    const components = selectedTrackOption?.track.dom.components ?? [];
    const steps = useMemo(() => buildSteps(components), [components]);

    const handleSelectTrack = (trackId: string) => {
        if (selectedTrackId === trackId) return;
        const option = trackOptions.find(t => t.track._id === trackId);
        const defaults = generateDefaultSchedule(option?.track.dom.components ?? []);

        setSelectedTrackId(trackId);
        setProposal(defaults.proposal);
        setApplication(defaults.application);
        setComponentDates(defaults.componentDates);
        setGradeRelease(defaults.gradeRelease);
        setErrors({});
        setMaxStepReached(0);
        setCurrentStep(0);
    };

    // --- ZonedDateTime helpers for the date pickers ---
    const toZoned = (isoStr?: string) => {
        if (!isoStr) return now(getLocalTimeZone());
        try {
            const cleanStr = isoStr.replace('Z', '').replace(/\+.*$/, '');
            return parseZonedDateTime(`${cleanStr}[Asia/Kolkata]`);
        } catch (e) {
            return now(getLocalTimeZone());
        }
    };

    const getMinValueForStep = (stepIndex: number, fieldType?: 'submission' | 'assessment') => {
        const step = steps[stepIndex];
        const _now = now(getLocalTimeZone());
        const buffer = (dateZoned: any) => dateZoned.add({ minutes: 1 });

        if (!step) return _now;

        if (step.kind === 'application') {
            return proposal.endDate ? buffer(toZoned(proposal.endDate)) : _now;
        }

        if (step.kind === 'component' && step.componentKey) {
            const idx = steps.findIndex(s => s.id === step.id);
            const prevStep = steps[idx - 1];

            if (fieldType === 'submission') {
                const prevEnd = prevStep?.kind === 'application'
                    ? application.endDate
                    : prevStep?.kind === 'component' && prevStep.componentKey
                        ? componentDates[prevStep.componentKey]?.assessmentEnd
                        : undefined;
                return prevEnd ? buffer(toZoned(prevEnd)) : _now;
            }

            if (fieldType === 'assessment') {
                const data = componentDates[step.componentKey];
                return data?.submissionEnd ? buffer(toZoned(data.submissionEnd)) : _now;
            }

            return _now;
        }

        if (step.kind === 'grade-release') {
            const lastComponentStep = [...steps].reverse().find(s => s.kind === 'component');
            const lastEnd = lastComponentStep?.componentKey
                ? componentDates[lastComponentStep.componentKey]?.assessmentEnd
                : application.endDate;
            return lastEnd ? buffer(toZoned(lastEnd)) : _now;
        }

        return _now;
    };

    const isValidRange = (start?: string, end?: string) => {
        if (!start || !end) return false;
        return new Date(start) < new Date(end);
    };

    const validateStep = (stepIndex: number): boolean => {
        const step = steps[stepIndex];
        if (!step) return true;
        const newErrors: Record<string, string> = {};

        if (step.kind === 'track') {
            if (!selectedTrackId) {
                newErrors.track = 'Please select a track.';
                setErrors(newErrors);
                toast.error('Please select a track');
                return false;
            }
            return true;
        }

        if (step.kind === 'proposal') {
            if (!isValidRange(proposal.startDate, proposal.endDate)) {
                newErrors.proposal = !proposal.startDate || !proposal.endDate
                    ? 'Both start and end dates are required.'
                    : 'End date must be after start date.';
            }
        } else if (step.kind === 'application') {
            if (!isValidRange(application.startDate, application.endDate)) {
                newErrors.application = !application.startDate || !application.endDate
                    ? 'Both start and end dates are required.'
                    : 'End date must be after start date.';
            } else if (proposal.endDate && new Date(application.startDate) < new Date(proposal.endDate)) {
                newErrors.application = 'Application phase must start after Proposal phase ends.';
            }
        } else if (step.kind === 'component' && step.componentKey) {
            const data = componentDates[step.componentKey] ?? emptyComponentDates();
            const idx = steps.findIndex(s => s.id === step.id);
            const prevStep = steps[idx - 1];
            const prevLabel = prevStep?.kind === 'application' ? 'Application phase' : prevStep?.label ?? 'previous phase';

            if (!isValidRange(data.submissionStart, data.submissionEnd)) {
                newErrors.submission = !data.submissionStart || !data.submissionEnd
                    ? 'Submission window dates are required.'
                    : 'Submission End must be after Start.';
            } else {
                const prevEnd = prevStep?.kind === 'application'
                    ? application.endDate
                    : prevStep?.kind === 'component' && prevStep.componentKey
                        ? componentDates[prevStep.componentKey]?.assessmentEnd
                        : undefined;
                if (prevEnd && new Date(data.submissionStart) < new Date(prevEnd)) {
                    newErrors.submission = `Submission must start after ${prevLabel} ends.`;
                }
            }

            if (!isValidRange(data.assessmentStart, data.assessmentEnd)) {
                newErrors.assessment = !data.assessmentStart || !data.assessmentEnd
                    ? 'Assessment window dates are required.'
                    : 'Assessment End must be after Start.';
            } else if (data.submissionEnd && new Date(data.assessmentStart) < new Date(data.submissionEnd)) {
                newErrors.assessment = 'Assessment must start after Submission ends.';
            }
        } else if (step.kind === 'grade-release') {
            if (!isValidRange(gradeRelease.startDate, gradeRelease.endDate)) {
                newErrors.gradeRelease = !gradeRelease.startDate || !gradeRelease.endDate
                    ? 'Grade release dates are required.'
                    : 'End date must be after start date.';
            } else {
                const lastComponentStep = [...steps].reverse().find(s => s.kind === 'component');
                const lastEnd = lastComponentStep?.componentKey
                    ? componentDates[lastComponentStep.componentKey]?.assessmentEnd
                    : application.endDate;
                if (lastEnd && new Date(gradeRelease.startDate) < new Date(lastEnd)) {
                    newErrors.gradeRelease = 'Grade Release must start after the final assessment cycle ends.';
                }
            }
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            toast.error('Please fix all errors before proceeding.');
            return false;
        }

        return true;
    };

    const handleNext = () => {
        if (validateStep(currentStep)) {
            if (currentStep < steps.length - 1) {
                const nextStep = currentStep + 1;
                setCurrentStep(nextStep);
                if (nextStep > maxStepReached) {
                    setMaxStepReached(nextStep);
                }
            } else {
                handleSubmit();
            }
        }
    };

    const handleBack = () => {
        if (currentStep > 0) {
            setCurrentStep(prev => prev - 1);
        } else {
            navigate('../windows');
        }
    };

    const handleStepClick = (index: number) => {
        if (index > currentStep) {
            if (!validateStep(currentStep)) return;
            if (index > maxStepReached && index > currentStep + 1) return;
        }
        if (index <= maxStepReached || (index === currentStep + 1 && validateStep(currentStep))) {
            setCurrentStep(index);
        }
    };

    const buildPayloads = (): WindowPayload[] => {
        const payloads: WindowPayload[] = [
            { windowType: 'proposal', trackId: selectedTrackId, startDate: convertLocalDateTimeToISO(proposal.startDate), endDate: convertLocalDateTimeToISO(proposal.endDate) },
            { windowType: 'application', trackId: selectedTrackId, startDate: convertLocalDateTimeToISO(application.startDate), endDate: convertLocalDateTimeToISO(application.endDate) },
        ];

        const sorted = [...components].sort((a, b) => a.order - b.order);
        sorted.forEach(component => {
            const data = componentDates[component.key];
            if (!data) return;
            payloads.push({
                windowType: 'submission',
                trackId: selectedTrackId,
                componentKey: component.key,
                startDate: convertLocalDateTimeToISO(data.submissionStart),
                endDate: convertLocalDateTimeToISO(data.submissionEnd)
            });
            payloads.push({
                windowType: 'assessment',
                trackId: selectedTrackId,
                componentKey: component.key,
                startDate: convertLocalDateTimeToISO(data.assessmentStart),
                endDate: convertLocalDateTimeToISO(data.assessmentEnd)
            });
        });

        payloads.push({ windowType: 'grade_release', trackId: selectedTrackId, startDate: convertLocalDateTimeToISO(gradeRelease.startDate), endDate: convertLocalDateTimeToISO(gradeRelease.endDate) });

        return payloads;
    };

    const handleSubmit = async () => {
        if (!selectedTrackId) return;

        setLoading(true);
        try {
            // Conflict check: any existing window on this track blocks a full semester-plan bulk create.
            const response = await api.get(`/control/windows?trackId=${selectedTrackId}`) as { success: boolean, data: Window[] };

            if (response.success && Array.isArray(response.data) && response.data.length > 0) {
                setShowConflictModal(true);
                setLoading(false);
                return;
            }

            const success = await createWindowsBulk(buildPayloads());

            if (success) {
                setTimeout(() => {
                    navigate('../windows');
                }, 1000);
            }
        } catch (error) {
            console.error(error);
            toast.error('An unexpected error occurred');
        } finally {
            setLoading(false);
        }
    };

    // Helper component for Preview Phase timeline items
    const TimelineItem = ({ label, dateRange, color }: { label: string, dateRange: PhaseDates | ComponentDates, color?: string }) => {
        const dotStyle = { backgroundColor: color ? withAlpha(color, 0.15) : undefined, borderColor: color };
        const borderStyle = { borderColor: color ? withAlpha(color, 0.3) : undefined };
        const formatDate = (dateStr?: string) => {
            if (!dateStr) return 'Not Set';
            return new Date(dateStr).toLocaleString('en-IN', {
                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
            });
        };

        return (
            <div className={`pl-4 border-l-2 ml-2 relative pb-6 last:pb-0`} style={borderStyle}>
                <div className={`absolute -left-[9px] top-0 w-4 h-4 rounded-full border-2 bg-surface`} style={dotStyle} />
                <div>
                    <h4 className="font-medium text-text text-sm">{label}</h4>
                    {'startDate' in dateRange ? (
                        <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs font-medium text-textSecondary bg-surfaceAlt px-2 py-0.5 rounded border border-border">
                                {formatDate(dateRange.startDate)}
                            </span>
                            <span className="text-xs text-textSecondary/70">to</span>
                            <span className="text-xs font-medium text-textSecondary bg-surfaceAlt px-2 py-0.5 rounded border border-border">
                                {formatDate(dateRange.endDate)}
                            </span>
                        </div>
                    ) : (
                        <div className="space-y-2 mt-2">
                            {(dateRange.submissionStart || dateRange.submissionEnd) && (
                                <div className="bg-info/5 p-2.5 rounded-lg border border-info/20">
                                    <span className="text-[10px] font-bold text-info uppercase tracking-wide block mb-1.5">Submission</span>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-xs font-medium text-textSecondary bg-surface px-2 py-0.5 rounded border border-info/20">
                                            {formatDate(dateRange.submissionStart)}
                                        </span>
                                        <span className="text-xs text-textSecondary/70">→</span>
                                        <span className="text-xs font-medium text-textSecondary bg-surface px-2 py-0.5 rounded border border-info/20">
                                            {formatDate(dateRange.submissionEnd)}
                                        </span>
                                    </div>
                                </div>
                            )}
                            {(dateRange.assessmentStart || dateRange.assessmentEnd) && (
                                <div className="bg-warning/5 p-2.5 rounded-lg border border-warning/20">
                                    <span className="text-[10px] font-bold text-warning uppercase tracking-wide block mb-1.5">Assessment</span>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-xs font-medium text-textSecondary bg-surface px-2 py-0.5 rounded border border-warning/20">
                                            {formatDate(dateRange.assessmentStart)}
                                        </span>
                                        <span className="text-xs text-textSecondary/70">→</span>
                                        <span className="text-xs font-medium text-textSecondary bg-surface px-2 py-0.5 rounded border border-warning/20">
                                            {formatDate(dateRange.assessmentEnd)}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    };

    const renderStepContent = () => {
        const step = steps[currentStep];
        if (!step) return null;

        // 1. Track Selection
        if (step.kind === 'track') {
            return (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    {tracksLoading ? (
                        <p className="text-sm text-textSecondary">Loading finalized tracks...</p>
                    ) : trackOptions.length === 0 ? (
                        <p className="text-sm text-textSecondary">No finalized tracks are available for the active term.</p>
                    ) : (
                        <div className="grid md:grid-cols-3 gap-4">
                            {trackOptions.map((option) => (
                                <button
                                    key={option.track._id}
                                    onClick={() => handleSelectTrack(option.track._id)}
                                    className={`
                                        relative p-6 rounded-xl border-2 text-left transition-all duration-200
                                        ${selectedTrackId === option.track._id
                                            ? 'border-primary bg-primary/5 ring-1 ring-primary/10'
                                            : 'border-border bg-surface hover:border-text/20 hover:shadow-sm'
                                        }
                                    `}
                                >
                                    <div className="flex flex-col gap-3">
                                        <div className={`p-3 rounded-lg w-fit transition-colors ${selectedTrackId === option.track._id ? 'bg-primary text-white' : 'bg-surfaceAlt text-textSecondary'}`}>
                                            <Layers className="w-6 h-6" />
                                        </div>
                                        <div>
                                            <h3 className="font-semibold text-lg text-text">{option.projectType.label}</h3>
                                            <p className="text-sm text-textSecondary mt-1">{option.label}</p>
                                            <p className="text-xs text-textSecondary/70 mt-1">{option.track.dom.components.length} DOM component{option.track.dom.components.length !== 1 ? 's' : ''}</p>
                                        </div>
                                    </div>
                                    {selectedTrackId === option.track._id && (
                                        <div className="absolute top-4 right-4 text-primary">
                                            <CheckCircle2 className="w-6 h-6 fill-primary text-white" />
                                        </div>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                    {errors.track && (
                        <p className="text-sm text-error flex items-center gap-2 mt-2">
                            <AlertCircle className="w-4 h-4" /> {errors.track}
                        </p>
                    )}
                </div>
            );
        }

        // 2. Linear Phases (Proposal, Application, Grade Release)
        if (step.kind === 'proposal' || step.kind === 'application' || step.kind === 'grade-release') {
            const settings = step.kind === 'proposal' ? proposal : step.kind === 'application' ? application : gradeRelease;
            const setSettings = step.kind === 'proposal' ? setProposal : step.kind === 'application' ? setApplication : setGradeRelease;
            const errorKey = step.kind === 'grade-release' ? 'gradeRelease' : step.kind;

            return (
                <div className="max-w-xl space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="bg-surfaceAlt/50 p-6 rounded-xl border border-border relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: step.color }} />
                        <DateRangePickerField
                            label="Duration"
                            value={settings.startDate ? { start: settings.startDate, end: settings.endDate } : null}
                            onChange={(val) => { setSettings({ startDate: val.start, endDate: val.end }); setErrors({}); }}
                            isRequired
                            errorMessage={errors[errorKey]}
                            minValue={getMinValueForStep(currentStep)}
                            color={step.color}
                        />
                    </div>
                </div>
            );
        }

        // 3. Component Phases (submission + assessment)
        if (step.kind === 'component' && step.componentKey) {
            const componentKey = step.componentKey;
            const settings = componentDates[componentKey] ?? emptyComponentDates();
            const setComponentData = (patch: Partial<ComponentDates>) => {
                setComponentDates(prev => ({ ...prev, [componentKey]: { ...emptyComponentDates(), ...prev[componentKey], ...patch } }));
                setErrors({});
            };

            return (
                <div className="max-w-xl space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wide border ${step.component?.kind === 'external' ? 'bg-warning/10 text-warning border-warning/20' : 'bg-info/10 text-info border-info/20'}`}>
                            {step.component?.kind === 'external' ? 'External' : 'Internal'}
                        </span>
                        <span className="text-sm text-textSecondary">{step.component?.conductedMarks} marks · {step.component?.convertedWeight}% weight</span>
                    </div>

                    {/* Submission Window */}
                    <div className="bg-surfaceAlt/30 p-6 rounded-xl border border-border relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: PHASE_COLORS.COMPONENT_SUBMISSION }} />
                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-2 rounded-lg text-white" style={{ backgroundColor: PHASE_COLORS.COMPONENT_SUBMISSION }}>
                                <Calendar className="w-5 h-5" />
                            </div>
                            <h4 className="font-semibold text-text">Submission Window</h4>
                        </div>

                        <DateRangePickerField
                            label="Submission Period"
                            value={settings.submissionStart ? { start: settings.submissionStart, end: settings.submissionEnd } : null}
                            onChange={(val) => setComponentData({ submissionStart: val.start, submissionEnd: val.end })}
                            isRequired
                            errorMessage={errors.submission}
                            minValue={getMinValueForStep(currentStep, 'submission')}
                        />
                    </div>

                    {/* Assessment Window */}
                    <div className="bg-warning/5 p-6 rounded-xl border border-warning/20">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-2 bg-warning/15 rounded-lg text-warning">
                                <ClipboardList className="w-5 h-5" />
                            </div>
                            <h4 className="font-semibold text-text">Assessment Window</h4>
                        </div>

                        <DateRangePickerField
                            label="Assessment Period"
                            value={settings.assessmentStart ? { start: settings.assessmentStart, end: settings.assessmentEnd } : null}
                            onChange={(val) => setComponentData({ assessmentStart: val.start, assessmentEnd: val.end })}
                            isRequired
                            errorMessage={errors.assessment}
                            minValue={getMinValueForStep(currentStep, 'assessment')}
                            color={PHASE_COLORS.COMPONENT_ASSESSMENT}
                        />
                    </div>
                </div>
            );
        }

        // 4. Preview Phase
        if (step.kind === 'preview') {
            const sorted = [...components].sort((a, b) => a.order - b.order);
            return (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300 h-full flex flex-col">
                    <div className="flex-1 overflow-y-auto pr-2 space-y-4" data-lenis-prevent>
                        <TimelineItem label="Proposal Phase" dateRange={proposal} color={PHASE_COLORS.PROPOSAL} />
                        <TimelineItem label="Application Phase" dateRange={application} color={PHASE_COLORS.APPLICATION} />
                        {sorted.map(component => (
                            <TimelineItem
                                key={component.key}
                                label={component.name}
                                dateRange={componentDates[component.key] ?? emptyComponentDates()}
                                color={PHASE_COLORS.COMPONENT_THEME}
                            />
                        ))}
                        <TimelineItem label="Grade Release" dateRange={gradeRelease} color={PHASE_COLORS.GRADE_RELEASE} />
                    </div>
                </div>
            );
        }
    };

    return (
        <>
            <PageHeader
                title="Setup Semester Plan"
                description="Configure the entire semester schedule for a track in sequence."
                breadcrumbItems={[
                    { label: 'Dashboard', path: '/dashboard' },
                    { label: rootLabel, path: basePath },
                    { label: 'Manage Windows', path: `${basePath}/windows` },
                    { label: 'Setup Semester Plan' },
                ]}
            />
            <div className="md:h-[calc(100vh-260px)] flex flex-col md:flex-row gap-8 max-w-7xl mx-auto p-4 sm:p-6 md:p-8 md:overflow-hidden">

            {/* Sidebar Stepper — full-height split-scroll on desktop; a plain
                stacked block that scrolls with the page on mobile (360px), so
                the fixed-viewport-height shell below never clips content. */}
            <div
                className="w-full md:w-80 flex-shrink-0 flex flex-col md:h-full md:overflow-y-auto pr-2 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
                data-lenis-prevent
            >
                <div className="mb-8">
                    <ISTClock />
                </div>

                <div className="space-y-1 relative flex-1">
                    <div className="absolute left-6 top-4 bottom-8 w-0.5 bg-border" />

                    {steps.map((step, index) => {
                        const Icon = step.icon;
                        const isActive = currentStep === index;
                        const isCompleted = index < currentStep;
                        const showColor = isActive || isCompleted;

                        return (
                            <button
                                key={step.id}
                                onClick={() => handleStepClick(index)}
                                className={`
                                                relative flex items-center gap-4 w-full p-3 rounded-xl transition-all duration-200 text-left group
                                                ${isActive ? 'bg-surface shadow-sm ring-1 ring-border' : 'hover:bg-black/5 dark:hover:bg-white/5'}
                                                ${isCompleted ? 'opacity-100' : isActive ? 'opacity-100' : 'opacity-60'}
                                            `}
                            >
                                <div
                                    className={`
                                                    w-10 h-10 rounded-lg flex items-center justify-center transition-all duration-300
                                                    ${isActive ? 'shadow-md scale-105' : ''}
                                                    ${!showColor ? 'bg-surfaceAlt text-textSecondary' : ''}
                                                `}
                                    style={showColor ? { backgroundColor: step.color, color: 'white' } : {}}
                                >
                                    <Icon className="w-5 h-5" />
                                </div>
                                <div>
                                    <p className={`font-semibold text-sm ${isActive ? 'text-text' : 'text-textSecondary'}`}>
                                        {step.label}
                                    </p>
                                    <p className="text-xs text-textSecondary/70">
                                        {step.description}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 bg-surface rounded-2xl shadow-sm border border-border flex flex-col md:overflow-hidden md:h-full">
                {/* Header */}
                <div className="p-4 sm:p-8 border-b border-border flex items-center justify-between flex-shrink-0">
                    <div>
                        <h2 className="text-xl font-bold text-text">
                            {steps[currentStep]?.label}
                        </h2>
                        <p className="text-sm text-textSecondary mt-1">
                            Step {currentStep + 1} of {steps.length}
                        </p>
                    </div>
                    <div className="text-right hidden md:block">
                        <p className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Target Track</p>
                        <p className="text-sm font-medium text-text">{selectedTrackOption?.label ?? 'Not Selected'}</p>
                    </div>
                </div>

                {/* Step Body - Scrollable Area */}
                <div className="flex-1 p-4 sm:p-8 overflow-y-auto custom-scrollbar">
                    {renderStepContent()}
                </div>

                {/* Footer Actions */}
                <div className="p-4 sm:p-6 bg-surfaceAlt border-t border-border flex items-center justify-between flex-shrink-0">
                    <button
                        onClick={handleBack}
                        className="px-6 py-2.5 text-textSecondary hover:text-text font-medium transition-colors"
                    >
                        {currentStep === 0 ? 'Cancel' : 'Back'}
                    </button>

                    <button
                        onClick={handleNext}
                        disabled={loading}
                        className={`
                            group flex items-center gap-2 px-6 py-2.5 rounded-xl font-medium shadow-sm transition-all
                            ${currentStep === steps.length - 1
                                ? 'bg-success text-white hover:bg-success/90'
                                : 'bg-primary text-white hover:bg-primary/90'
                            }
                            disabled:opacity-50 disabled:cursor-not-allowed
                        `}
                    >
                        {loading ? 'Processing...' : (
                            currentStep === steps.length - 1 ? 'Create Schedule' : 'Next Step'
                        )}
                        {!loading && currentStep < steps.length - 1 && (
                            <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                        )}
                    </button>
                </div>
            </div>

            {/* Conflict Warning Modal */}
            <ConflictWarningModal
                isOpen={showConflictModal}
                onClose={() => setShowConflictModal(false)}
                trackLabel={selectedTrackOption?.label ?? ''}
            />
            </div>
        </>
    );
}
