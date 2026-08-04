import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Layers, Calendar, ClipboardList, AlertCircle, FolderOpen, FileText, Check } from 'lucide-react';
import { WindowType, DomComponent } from './types';
import { DateRangePickerField } from '../../../components/ui/CompactDateRangePicker';
import { toast } from 'sonner';
import { useWindowManagement } from './hooks/useWindowManagement';
import { useTermTracks } from './hooks/useTermTracks';
import { getWorkflowSlots, findWindowForSlot, getPrecedingSlot, getSucceedingSlot, WorkflowSlot } from './utils/windowHelpers';
import { validateWindowCreation, isWindowTypeAvailable } from './utils/windowValidation';
import { now, getLocalTimeZone, parseZonedDateTime } from '@internationalized/date';
import { ConflictWarningModal } from './components/Modals/ConflictWarningModal';

import { WizardSkeleton } from './components/LoadingSkeletons';
import { ISTClock } from '../../../components/ui/ISTClock';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useControlPanelBase } from './useControlPanelBase';

// --- CONSTANTS & CONFIG ---

// Signal chart-hue family (see docs/design/SIGNAL_DESIGN_SYSTEM.md); Application's
// purple matches the app-wide locked Application Phase nav accent.
const PHASE_COLORS = {
    PROPOSAL: 'oklch(55% 0.19 25)',          // chart-5 red
    APPLICATION: 'oklch(55% 0.18 300)',      // chart-4 purple (locked Application Phase hue)
    COMPONENT_THEME: 'oklch(51% 0.19 262)',  // chart-1 blue (for step headers)
    COMPONENT_SUBMISSION: 'oklch(51% 0.19 262)', // chart-1 blue
    COMPONENT_ASSESSMENT: 'oklch(65% 0.15 75)',  // chart-3 gold
    GRADE_RELEASE: 'oklch(58% 0.13 165)',    // chart-2 teal/success
    NEUTRAL: 'oklch(48% 0.015 260)'
};

const WIZARD_STEPS = Object.freeze([
    { id: 'track', label: 'Select Track', icon: Layers, description: 'Choose the finalized track to schedule a window for' },
    { id: 'window-type', label: 'Window Category', icon: FolderOpen, description: 'Select the type of window' },
    { id: 'dates', label: 'Duration', icon: Calendar, description: 'Set window start and end dates' },
    { id: 'preview', label: 'Preview', icon: CheckCircle2, description: 'Review and confirm' },
]);

export function IndividualWindowWizardPage() {
    const navigate = useNavigate();
    const { basePath, rootLabel } = useControlPanelBase();
    // P9A.1: cache-backed queries fetch themselves — no fetch-on-mount effect.
    const { createWindow, windows, windowsLoading } = useWindowManagement();
    const { trackOptions, loading: tracksLoading } = useTermTracks();

    // State
    const [currentStep, setCurrentStep] = useState(0);
    const [maxStepReached, setMaxStepReached] = useState(0);
    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [showConflictModal, setShowConflictModal] = useState(false);

    // Form Selection State
    const [selectedTrackId, setSelectedTrackId] = useState('');
    const [selectedWindowType, setSelectedWindowType] = useState<WindowType | ''>('');
    const [selectedComponentKey, setSelectedComponentKey] = useState('');
    const [dateRange, setDateRange] = useState<{ start: string; end: string } | null>(null);

    // Derived State for Validation boundaries
    const [minDateConstraint, setMinDateConstraint] = useState<any>(now(getLocalTimeZone()));
    const [maxDateConstraint, setMaxDateConstraint] = useState<any>(undefined);
    const [suggestionMessage, setSuggestionMessage] = useState<string>('');

    const selectedTrackOption = useMemo(
        () => trackOptions.find(option => option.track._id === selectedTrackId),
        [trackOptions, selectedTrackId]
    );
    const components: DomComponent[] = selectedTrackOption?.track.dom.components ?? [];
    const sortedComponents = useMemo(() => [...components].sort((a, b) => a.order - b.order), [components]);

    // Computed: existing windows for the selected track
    const trackWindows = useMemo(() => {
        if (!selectedTrackId) return [];
        return windows.filter(w => w.trackId === selectedTrackId);
    }, [windows, selectedTrackId]);

    const workflowSlots = useMemo(() => getWorkflowSlots(components), [components]);

    const getPhaseColor = () => {
        if (!selectedWindowType) return PHASE_COLORS.NEUTRAL;
        if (selectedWindowType === 'proposal') return PHASE_COLORS.PROPOSAL;
        if (selectedWindowType === 'application') return PHASE_COLORS.APPLICATION;
        if (selectedWindowType === 'grade_release') return PHASE_COLORS.GRADE_RELEASE;
        if (selectedWindowType === 'submission') return PHASE_COLORS.COMPONENT_SUBMISSION;
        if (selectedWindowType === 'assessment') return PHASE_COLORS.COMPONENT_ASSESSMENT;
        return PHASE_COLORS.NEUTRAL;
    };

    // Slot currently selected (windowType + componentKey), if fully specified
    const selectedSlot: WorkflowSlot | null = useMemo(() => {
        if (!selectedWindowType) return null;
        if ((selectedWindowType === 'submission' || selectedWindowType === 'assessment') && !selectedComponentKey) return null;
        return workflowSlots.find(s =>
            s.windowType === selectedWindowType &&
            (s.componentKey ?? '') === (selectedComponentKey ?? '')
        ) ?? null;
    }, [workflowSlots, selectedWindowType, selectedComponentKey]);

    // A slot is "available" if it doesn't already have a window and its immediate prerequisite
    // (per the track's DOM-derived workflow) already does.
    const isSlotAvailable = (slot: WorkflowSlot): boolean => {
        if (findWindowForSlot(trackWindows, slot)) return false;
        return isWindowTypeAvailable(slot.windowType, slot.componentKey, selectedTrackId, windows, components, null);
    };

    // Whether at least one open slot exists for a given windowType (across all its components, if any)
    const isWindowTypeOpen = (windowType: WindowType): boolean =>
        workflowSlots.some(slot => slot.windowType === windowType && isSlotAvailable(slot));

    const scheduledCount = workflowSlots.filter(slot => !!findWindowForSlot(trackWindows, slot)).length;
    const isFullyScheduled = components.length > 0 && scheduledCount >= workflowSlots.length;

    // --- SMART DATE LOGIC ---

    useEffect(() => {
        if (currentStep !== 2 || !selectedSlot) return;

        const precedingSlot = getPrecedingSlot(selectedSlot.windowType, selectedSlot.componentKey, components);
        const succeedingSlot = getSucceedingSlot(selectedSlot.windowType, selectedSlot.componentKey, components);
        const precedingWindow = precedingSlot ? findWindowForSlot(trackWindows, precedingSlot) : undefined;
        const succeedingWindow = succeedingSlot ? findWindowForSlot(trackWindows, succeedingSlot) : undefined;

        const _now = now(getLocalTimeZone());
        let calculatedMin = _now;
        const suggestions: string[] = [];

        if (precedingWindow) {
            try {
                const predEndIso = precedingWindow.endDate.replace('Z', '');
                const predEnd = parseZonedDateTime(`${predEndIso}[Asia/Kolkata]`);
                const validStart = predEnd.add({ minutes: 1 });

                if (validStart.compare(_now) > 0) {
                    calculatedMin = validStart;
                }

                suggestions.push(`Must start after ${precedingSlot?.label} ends (${new Date(precedingWindow.endDate).toLocaleDateString()})`);

                if (!dateRange) {
                    const defaultStart = calculatedMin.add({ days: 1 }).set({ hour: 9, minute: 0, second: 0, millisecond: 0 });
                    const defaultEnd = defaultStart.add({ days: 5 }).set({ hour: 21, minute: 0 });
                    setDateRange({ start: defaultStart.toAbsoluteString(), end: defaultEnd.toAbsoluteString() });
                }
            } catch (e) {
                console.error('Error parsing predecessor date', e);
            }
        } else if (!dateRange) {
            const defaultStart = _now.add({ days: 1 }).set({ hour: 9, minute: 0, second: 0, millisecond: 0 });
            const defaultEnd = defaultStart.add({ days: 5 }).set({ hour: 21, minute: 0 });
            setDateRange({ start: defaultStart.toAbsoluteString(), end: defaultEnd.toAbsoluteString() });
        }

        setMinDateConstraint(calculatedMin);

        if (succeedingWindow) {
            try {
                const succStartIso = succeedingWindow.startDate.replace('Z', '');
                const succStart = parseZonedDateTime(`${succStartIso}[Asia/Kolkata]`);
                setMaxDateConstraint(succStart.subtract({ minutes: 1 }));
                suggestions.push(`Must end before ${succeedingSlot?.label} starts (${new Date(succeedingWindow.startDate).toLocaleDateString()})`);
            } catch (e) { /* ignore */ }
        } else {
            setMaxDateConstraint(undefined);
        }

        setSuggestionMessage(suggestions.join('. '));
    }, [currentStep, selectedSlot, trackWindows, components]);

    // --- SEQUENCE LOGIC ---

    // The first not-yet-scheduled slot, in workflow order — used to auto-select on entering step 1.
    const nextExpectedSlot: WorkflowSlot | null = useMemo(() => {
        if (!selectedTrackId) return null;
        return workflowSlots.find(slot => !findWindowForSlot(trackWindows, slot)) ?? null;
    }, [workflowSlots, trackWindows, selectedTrackId]);

    useEffect(() => {
        if (currentStep === 1 && nextExpectedSlot) {
            if (selectedWindowType !== nextExpectedSlot.windowType) {
                setSelectedWindowType(nextExpectedSlot.windowType);
            }
            if (nextExpectedSlot.componentKey && selectedComponentKey !== nextExpectedSlot.componentKey) {
                setSelectedComponentKey(nextExpectedSlot.componentKey);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentStep, nextExpectedSlot]);

    // --- LOADING STATE CHECK (Must be after all hooks) ---
    if (windowsLoading || tracksLoading) {
        return <WizardSkeleton />;
    }

    // --- VALIDATION ---

    const validateStep = (stepIndex: number): boolean => {
        const step = WIZARD_STEPS[stepIndex];
        const newErrors: Record<string, string> = {};

        if (step.id === 'track') {
            if (!selectedTrackId) {
                newErrors.track = 'Please select a track.';
                setErrors(newErrors);
                toast.error('Please select a track');
                return false;
            }
        } else if (step.id === 'window-type') {
            if (!selectedWindowType) {
                newErrors.windowType = 'Please select a window category.';
                setErrors(newErrors);
                toast.error('Please select a window category');
                return false;
            }
            if ((selectedWindowType === 'submission' || selectedWindowType === 'assessment') && !selectedComponentKey) {
                newErrors.componentKey = 'Please select a DOM component.';
                setErrors(newErrors);
                toast.error('Please select a DOM component');
                return false;
            }
            if (selectedSlot && findWindowForSlot(trackWindows, selectedSlot)) {
                toast.error('This window is already scheduled!');
                return false;
            }
        } else if (step.id === 'dates') {
            if (!dateRange || !dateRange.start || !dateRange.end) {
                newErrors.dates = 'Please select start and end dates.';
            } else if (new Date(dateRange.start) >= new Date(dateRange.end)) {
                newErrors.dates = 'End date must be after start date.';
            }

            if (minDateConstraint && dateRange?.start) {
                const startD = new Date(dateRange.start);
                const minD = minDateConstraint.toDate();
                if (startD < minD) {
                    newErrors.dates = `Start date is too early. ${suggestionMessage}`;
                }
            }
            if (maxDateConstraint && dateRange?.end) {
                const endD = new Date(dateRange.end);
                const maxD = maxDateConstraint.toDate();
                if (endD > maxD) {
                    newErrors.dates = `End date overlaps with next phase. ${suggestionMessage}`;
                }
            }

            if (Object.keys(newErrors).length > 0) {
                setErrors(newErrors);
                toast.error(newErrors.dates || 'Invalid dates selected');
                return false;
            }
        }

        return true;
    };

    const handleNext = () => {
        if (validateStep(currentStep)) {
            if (currentStep < WIZARD_STEPS.length - 1) {
                const nextStep = currentStep + 1;
                setCurrentStep(nextStep);
                if (nextStep > maxStepReached) setMaxStepReached(nextStep);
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

    const handleSubmit = async () => {
        if (!selectedTrackId || !selectedWindowType || !dateRange) return;

        setLoading(true);
        try {
            if (selectedSlot && findWindowForSlot(trackWindows, selectedSlot)) {
                setShowConflictModal(true);
                setLoading(false);
                return;
            }

            const errors = validateWindowCreation(
                selectedWindowType,
                selectedComponentKey || undefined,
                selectedTrackId,
                dateRange.start,
                dateRange.end,
                windows,
                components,
                null
            );

            if (errors.length > 0) {
                toast.error(errors[0]);
                setLoading(false);
                return;
            }

            const success = await createWindow({
                windowType: selectedWindowType,
                trackId: selectedTrackId,
                componentKey: selectedComponentKey,
                startDate: dateRange.start,
                endDate: dateRange.end
            }, null);

            if (success) {
                navigate('../windows');
                return; // skip the finally setLoading(false) — page is unmounting
            }
        } catch (error) {
            console.error(error);
            toast.error('Failed to create window');
        } finally {
            setLoading(false);
        }
    };

    const renderStepContent = () => {
        const step = WIZARD_STEPS[currentStep];
        const currentColor = getPhaseColor();

        // 1. Track
        if (step.id === 'track') {
            return (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="grid md:grid-cols-3 gap-4">
                        {trackOptions.map((option) => {
                            const slots = getWorkflowSlots(option.track.dom.components);
                            const existingCount = windows.filter(w => w.trackId === option.track._id).length;
                            const trackIsFullyScheduled = option.track.dom.components.length > 0 && existingCount >= slots.length;

                            return (
                                <button
                                    key={option.track._id}
                                    onClick={() => {
                                        if (trackIsFullyScheduled) {
                                            toast.error('All windows for this track are already scheduled.');
                                            return;
                                        }
                                        setSelectedTrackId(option.track._id);
                                        setSelectedWindowType('');
                                        setSelectedComponentKey('');
                                        setDateRange(null);
                                        setErrors({});
                                        setMaxStepReached(0);
                                    }}
                                    disabled={loading}
                                    className={`
                                        relative p-6 rounded-xl border-2 text-left transition-all duration-200
                                        ${trackIsFullyScheduled ? 'opacity-50 grayscale cursor-not-allowed bg-surfaceAlt border-border' :
                                            selectedTrackId === option.track._id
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
                                            <p className="text-sm text-textSecondary mt-1">
                                                {existingCount > 0
                                                    ? trackIsFullyScheduled ? 'All windows scheduled' : `${existingCount} windows scheduled`
                                                    : 'No windows scheduled'}
                                            </p>
                                        </div>
                                    </div>
                                    {selectedTrackId === option.track._id && (
                                        <div className="absolute top-4 right-4"><CheckCircle2 className="w-6 h-6 fill-primary text-white" /></div>
                                    )}
                                </button>
                            );
                        })}
                        {trackOptions.length === 0 && !tracksLoading && (
                            <p className="text-sm text-textSecondary col-span-3">No finalized tracks are available for the active term.</p>
                        )}
                    </div>
                    {errors.track && <p className="text-error flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {errors.track}</p>}

                    {selectedTrackOption && (
                        <div className="bg-surfaceAlt border border-border rounded-lg p-4 mt-6">
                            <h4 className="text-sm font-semibold text-text mb-2">Existing Schedule for {selectedTrackOption.label}</h4>
                            <div className="flex flex-wrap gap-2">
                                {workflowSlots.map(slot => {
                                    const exists = !!findWindowForSlot(trackWindows, slot);
                                    if (!exists) return null;
                                    return (
                                        <span key={`${slot.windowType}-${slot.componentKey ?? ''}`} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-success/10 text-success border border-success/20">
                                            <Check className="w-3 h-3 mr-1" />
                                            {slot.label}
                                        </span>
                                    );
                                })}
                                {trackWindows.length === 0 && <span className="text-sm text-textSecondary italic">None</span>}
                            </div>
                        </div>
                    )}
                </div>
            );
        }

        // 2. Window Type (Category)
        if (step.id === 'window-type') {
            const types: { id: WindowType, label: string, icon: any }[] = [
                { id: 'proposal', label: 'Proposal', icon: FileText },
                { id: 'application', label: 'Application', icon: Layers },
                { id: 'submission', label: 'Submission', icon: ClipboardList },
                { id: 'assessment', label: 'Assessment', icon: ClipboardList },
                { id: 'grade_release', label: 'Grade Release', icon: CheckCircle2 },
            ];

            return (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="p-4 bg-info/10 border border-info/20 rounded-lg flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-info mt-0.5 shrink-0" />
                        <div>
                            <h4 className="text-sm font-semibold text-info">Sequence Enforced</h4>
                            <p className="text-sm text-info/90 mt-1">
                                {isFullyScheduled
                                    ? 'All windows have been scheduled for this track.'
                                    : nextExpectedSlot
                                        ? `Based on existing progress, the next required window is ${nextExpectedSlot.label}.`
                                        : 'Only window types whose prerequisites are already scheduled can be selected.'
                                }
                            </p>
                        </div>
                    </div>

                    <div className="grid md:grid-cols-3 gap-4">
                        {types.map((t) => {
                            const disabled = !isWindowTypeOpen(t.id);

                            return (
                                <button
                                    key={`window-type-${t.id}`}
                                    onClick={() => {
                                        if (disabled) return;
                                        setSelectedWindowType(t.id);
                                        setSelectedComponentKey('');
                                        setErrors({});
                                    }}
                                    disabled={disabled}
                                    className={`
                                        relative p-4 rounded-xl border-2 text-left transition-all
                                        ${disabled ? 'opacity-40 cursor-not-allowed bg-surfaceAlt border-border grayscale' :
                                            selectedWindowType === t.id
                                                ? 'bg-primary/5'
                                                : 'border-border hover:border-text/20'
                                        }
                                    `}
                                    style={selectedWindowType === t.id ? { borderColor: getPhaseColor() } : {}}
                                >
                                    <div className="flex items-center gap-3">
                                        <t.icon className={`w-5 h-5 ${selectedWindowType === t.id ? 'text-primary' : 'text-textSecondary'}`} style={selectedWindowType === t.id ? { color: getPhaseColor() } : {}} />
                                        <span className="font-semibold text-text">{t.label}</span>
                                    </div>
                                    {!disabled && selectedWindowType === t.id && <CheckCircle2 className="absolute top-4 right-4 w-5 h-5" style={{ color: getPhaseColor() }} />}
                                </button>
                            );
                        })}
                    </div>

                    {/* Component Selection */}
                    {(selectedWindowType === 'submission' || selectedWindowType === 'assessment') && (
                        <div className="bg-surfaceAlt p-6 rounded-xl border border-border mt-6 animate-in fade-in slide-in-from-top-2">
                            <h4 className="font-semibold text-text mb-4">Select DOM Component</h4>
                            <div className="flex gap-4 flex-wrap">
                                {sortedComponents.map((component) => {
                                    const slot = workflowSlots.find(s => s.windowType === selectedWindowType && s.componentKey === component.key);
                                    const isOpen = slot ? isSlotAvailable(slot) : false;

                                    return (
                                        <button
                                            key={`component-${component.key}`}
                                            disabled={!isOpen}
                                            onClick={() => { setSelectedComponentKey(component.key); setErrors({}); }}
                                            className={`px-4 py-2 rounded-lg border font-medium transition-all ${!isOpen ? 'opacity-40 cursor-not-allowed bg-surfaceAlt text-textSecondary/60' :
                                                selectedComponentKey === component.key
                                                    ? 'bg-surface shadow-sm ring-1'
                                                    : 'bg-surface border-border text-textSecondary hover:bg-black/5 dark:hover:bg-white/5'
                                                }`}
                                            style={selectedComponentKey === component.key && isOpen ? { borderColor: getPhaseColor(), color: getPhaseColor() } : {}}
                                        >
                                            {component.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    {(errors.windowType || errors.componentKey) && (
                        <p className="text-error flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {errors.windowType || errors.componentKey}</p>
                    )}
                </div>
            );
        }

        // 3. Dates (Duration)
        if (step.id === 'dates') {
            return (
                <div className="max-w-xl animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="mb-4">
                        {suggestionMessage && (
                            <div className="p-3 bg-info/10 text-info text-sm rounded-lg border border-info/20 flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                <p>{suggestionMessage}</p>
                            </div>
                        )}
                    </div>

                    <div className="bg-surface p-6 rounded-xl border border-border shadow-sm relative overflow-hidden">
                        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: getPhaseColor() }} />
                        <DateRangePickerField
                            label="Select Duration"
                            value={dateRange}
                            onChange={(val) => { setDateRange(val); setErrors({}); }}
                            isRequired
                            errorMessage={errors.dates}
                            minValue={minDateConstraint}
                            maxValue={maxDateConstraint}
                            color={getPhaseColor()}
                        />
                    </div>
                </div>
            );
        }

        // 4. Preview
        if (step.id === 'preview') {
            return (
                <div className="max-w-2xl animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="bg-surface rounded-xl border border-border overflow-hidden shadow-sm">
                        <div className="p-6 border-b border-border bg-surfaceAlt/50">
                            <h3 className="font-semibold text-lg text-text">Summary</h3>
                            <p className="text-sm text-textSecondary">Review your settings before creating</p>
                        </div>
                        <div className="p-6 space-y-6">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-8">
                                <div>
                                    <label className="text-xs font-semibold text-textSecondary uppercase tracking-wider mb-1 block">Track</label>
                                    <p className="font-bold text-text text-lg">{selectedTrackOption?.label}</p>
                                </div>
                                <div>
                                    <label className="text-xs font-semibold text-textSecondary uppercase tracking-wider mb-1 block">Window Type</label>
                                    <div className="flex items-center gap-2">
                                        <p className="font-bold text-text text-lg">
                                            {selectedWindowType === 'grade_release' ? 'Grade Release' :
                                                selectedWindowType ? selectedWindowType.charAt(0).toUpperCase() + selectedWindowType.slice(1) : ''}
                                        </p>
                                        {(selectedWindowType === 'submission' || selectedWindowType === 'assessment') && (
                                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-surfaceAlt text-textSecondary border border-border">
                                                {sortedComponents.find(c => c.key === selectedComponentKey)?.name}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="pt-6 border-t border-border">
                                <label className="text-xs font-semibold text-textSecondary uppercase mb-3 block tracking-wider">Duration</label>
                                <div className="flex items-start sm:items-center gap-4 bg-surfaceAlt p-4 rounded-xl border border-border">
                                    <div className={`p-2 rounded-lg text-white shrink-0`} style={{ backgroundColor: getPhaseColor() }}>
                                        <Calendar className="w-5 h-5" />
                                    </div>

                                    {/* Two dates + a horizontal connector don't fit one row at
                                        375px (each date string is ~15 chars, e.g. "12 Aug 2026, 9:00 AM") —
                                        stacks vertically below sm:, connector dropped since "to"
                                        reads fine as implicit sequence when stacked. */}
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4 flex-1 min-w-0">
                                        <div className="min-w-0">
                                            <p className="text-xs text-textSecondary font-medium mb-0.5">Start Date</p>
                                            <p className="font-semibold text-text">
                                                {dateRange?.start ? new Date(dateRange.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', hour12: true }) : '-'}
                                            </p>
                                        </div>
                                        <div className="hidden sm:block flex-1 h-px bg-border mx-2 relative">
                                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-surfaceAlt px-2 text-xs text-textSecondary">to</div>
                                        </div>
                                        <div className="sm:text-right min-w-0">
                                            <p className="text-xs text-textSecondary font-medium mb-0.5">End Date</p>
                                            <p className="font-semibold text-text">
                                                {dateRange?.end ? new Date(dateRange.end).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', hour12: true }) : '-'}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            );
        }
    };

    return (
        <>
            <PageHeader
                title="Create Window"
                description="Configure a single window for specific academic activities."
                breadcrumbItems={[
                    { label: 'Dashboard', path: '/dashboard' },
                    { label: rootLabel, path: basePath },
                    { label: 'Manage Windows', path: `${basePath}/windows` },
                    { label: 'Create Window' },
                ]}
            />
            <div className="md:h-[calc(100vh-260px)] flex flex-col md:flex-row gap-8 max-w-7xl mx-auto p-4 sm:p-6 md:p-8 md:overflow-hidden">
            {/* Sidebar — stacked, page-scrolled block on mobile (360px) so
                the fixed-viewport split-scroll shell never clips content. */}
            <div className="w-full md:w-80 flex-shrink-0 flex flex-col md:h-full">
                <div className="mb-8">
                    <ISTClock />
                </div>
                <div className="space-y-1 relative flex-1">
                    <div className="absolute left-6 top-4 bottom-80 w-0.5 bg-border" />
                    {WIZARD_STEPS.map((step, index) => {
                        const Icon = step.icon;
                        const isActive = currentStep === index;
                        const isCompleted = index < currentStep;
                        const showColor = isActive || isCompleted;

                        let stepColor = PHASE_COLORS.NEUTRAL;
                        if (isActive || isCompleted) {
                            if (index === 0 && selectedTrackId) stepColor = PHASE_COLORS.NEUTRAL;
                            if (index > 0 && selectedWindowType) stepColor = getPhaseColor();
                        }

                        return (
                            <button
                                key={step.id}
                                onClick={() => handleStepClick(index)}
                                className={`
                                    relative flex items-center gap-4 w-full p-3 rounded-xl transition-all duration-200 text-left
                                    ${isActive ? 'bg-surface shadow-sm ring-1 ring-border' : 'hover:bg-black/5 dark:hover:bg-white/5'}
                                `}
                            >
                                <div
                                    className={`
                                        w-10 h-10 rounded-lg flex items-center justify-center transition-all
                                        ${showColor ? 'text-white shadow-md' : 'bg-surfaceAlt text-textSecondary'}
                                    `}
                                    style={showColor ? { backgroundColor: stepColor } : {}}
                                >
                                    {<Icon className="w-5 h-5" />}
                                </div>
                                <div>
                                    <p className={`font-semibold text-sm ${isActive ? 'text-text' : 'text-textSecondary'}`}>{step.label}</p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 bg-surface rounded-2xl shadow-sm border border-border flex flex-col md:overflow-hidden md:h-full">
                <div className="p-4 sm:p-8 border-b border-border flex items-center justify-between">
                    <div>
                        <h2 className="text-xl font-bold text-text">{WIZARD_STEPS[currentStep].label}</h2>
                        <p className="text-sm text-textSecondary mt-1">{WIZARD_STEPS[currentStep].description}</p>
                    </div>
                </div>

                <div className="flex-1 p-4 sm:p-8 overflow-y-auto custom-scrollbar">{renderStepContent()}</div>

                <div className="p-4 sm:p-6 bg-surfaceAlt border-t border-border flex items-center justify-between">
                    <button onClick={handleBack} className="px-6 py-2.5 text-textSecondary hover:text-text font-medium">
                        {currentStep === 0 ? 'Cancel' : 'Back'}
                    </button>
                    <button
                        onClick={handleNext}
                        disabled={loading}
                        className="px-8 py-2.5 text-white rounded-lg hover:opacity-90 font-medium shadow-lg transition-all disabled:opacity-50"
                        style={{ backgroundColor: getPhaseColor() }}
                    >
                        {currentStep === WIZARD_STEPS.length - 1 ? (loading ? 'Creating...' : 'Create Window') : 'Next Step'}
                    </button>
                </div>
            </div>

            <ConflictWarningModal
                isOpen={showConflictModal}
                onClose={() => setShowConflictModal(false)}
                trackLabel={selectedTrackOption?.label ?? ''}
            />
            </div>
        </>
    );
}
