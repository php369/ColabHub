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

// --- CONSTANTS & CONFIG ---

const PHASE_COLORS = {
    PROPOSAL: '#EA580C',      // Orange
    APPLICATION: '#14B8A6',   // Teal
    COMPONENT_THEME: '#7C3AED',// Violet (for step headers)
    COMPONENT_SUBMISSION: '#7C3AED',// Violet
    COMPONENT_ASSESSMENT: '#F59E0B',// Amber
    GRADE_RELEASE: '#50C878', // Emerald
    NEUTRAL: '#334155'
};

const WIZARD_STEPS = Object.freeze([
    { id: 'track', label: 'Select Track', icon: Layers, description: 'Choose the finalized track to schedule a window for' },
    { id: 'window-type', label: 'Window Category', icon: FolderOpen, description: 'Select the type of window' },
    { id: 'dates', label: 'Duration', icon: Calendar, description: 'Set window start and end dates' },
    { id: 'preview', label: 'Preview', icon: CheckCircle2, description: 'Review and confirm' },
]);

export function IndividualWindowWizardPage() {
    const navigate = useNavigate();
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
                                        ${trackIsFullyScheduled ? 'opacity-50 grayscale cursor-not-allowed bg-slate-50 border-slate-100' :
                                            selectedTrackId === option.track._id
                                                ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900/10'
                                                : 'border-slate-100 bg-white hover:border-slate-200 hover:shadow-sm'
                                        }
                                    `}
                                >
                                    <div className="flex flex-col gap-3">
                                        <div className={`p-3 rounded-lg w-fit transition-colors ${selectedTrackId === option.track._id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>
                                            <Layers className="w-6 h-6" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-lg text-slate-900">{option.projectType.label}</h3>
                                            <p className="text-sm text-slate-500 mt-1">{option.label}</p>
                                            <p className="text-sm text-slate-500 mt-1">
                                                {existingCount > 0
                                                    ? trackIsFullyScheduled ? 'All windows scheduled' : `${existingCount} windows scheduled`
                                                    : 'No windows scheduled'}
                                            </p>
                                        </div>
                                    </div>
                                    {selectedTrackId === option.track._id && (
                                        <div className="absolute top-4 right-4"><CheckCircle2 className="w-6 h-6 fill-slate-900 text-white" /></div>
                                    )}
                                </button>
                            );
                        })}
                        {trackOptions.length === 0 && !tracksLoading && (
                            <p className="text-sm text-slate-500 col-span-3">No finalized tracks are available for the active term.</p>
                        )}
                    </div>
                    {errors.track && <p className="text-red-600 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {errors.track}</p>}

                    {selectedTrackOption && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mt-6">
                            <h4 className="text-sm font-semibold text-slate-900 mb-2">Existing Schedule for {selectedTrackOption.label}</h4>
                            <div className="flex flex-wrap gap-2">
                                {workflowSlots.map(slot => {
                                    const exists = !!findWindowForSlot(trackWindows, slot);
                                    if (!exists) return null;
                                    return (
                                        <span key={`${slot.windowType}-${slot.componentKey ?? ''}`} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                                            <Check className="w-3 h-3 mr-1" />
                                            {slot.label}
                                        </span>
                                    );
                                })}
                                {trackWindows.length === 0 && <span className="text-sm text-slate-500 italic">None</span>}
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
                    <div className="p-4 bg-blue-50 border border-blue-100 rounded-lg flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
                        <div>
                            <h4 className="text-sm font-semibold text-blue-900">Sequence Enforced</h4>
                            <p className="text-sm text-blue-700 mt-1">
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
                                        ${disabled ? 'opacity-40 cursor-not-allowed bg-slate-50 border-slate-100 grayscale' :
                                            selectedWindowType === t.id
                                                ? 'bg-primary/5'
                                                : 'border-slate-100 hover:border-slate-200'
                                        }
                                    `}
                                    style={selectedWindowType === t.id ? { borderColor: getPhaseColor() } : {}}
                                >
                                    <div className="flex items-center gap-3">
                                        <t.icon className={`w-5 h-5 ${selectedWindowType === t.id ? 'text-primary' : 'text-slate-500'}`} style={selectedWindowType === t.id ? { color: getPhaseColor() } : {}} />
                                        <span className="font-semibold text-slate-900">{t.label}</span>
                                    </div>
                                    {!disabled && selectedWindowType === t.id && <CheckCircle2 className="absolute top-4 right-4 w-5 h-5" style={{ color: getPhaseColor() }} />}
                                </button>
                            );
                        })}
                    </div>

                    {/* Component Selection */}
                    {(selectedWindowType === 'submission' || selectedWindowType === 'assessment') && (
                        <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 mt-6 animate-in fade-in slide-in-from-top-2">
                            <h4 className="font-semibold text-slate-900 mb-4">Select DOM Component</h4>
                            <div className="flex gap-4 flex-wrap">
                                {sortedComponents.map((component) => {
                                    const slot = workflowSlots.find(s => s.windowType === selectedWindowType && s.componentKey === component.key);
                                    const isOpen = slot ? isSlotAvailable(slot) : false;

                                    return (
                                        <button
                                            key={`component-${component.key}`}
                                            disabled={!isOpen}
                                            onClick={() => { setSelectedComponentKey(component.key); setErrors({}); }}
                                            className={`px-4 py-2 rounded-lg border font-medium transition-all ${!isOpen ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400' :
                                                selectedComponentKey === component.key
                                                    ? 'bg-white shadow-sm ring-1'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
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
                        <p className="text-red-600 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {errors.windowType || errors.componentKey}</p>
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
                            <div className="p-3 bg-blue-50 text-blue-700 text-sm rounded-lg border border-blue-200 flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                <p>{suggestionMessage}</p>
                            </div>
                        )}
                    </div>

                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm relative overflow-hidden">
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
                    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                        <div className="p-6 border-b border-slate-100 bg-slate-50/50">
                            <h3 className="font-bold text-lg text-slate-900">Summary</h3>
                            <p className="text-sm text-slate-500">Review your settings before creating</p>
                        </div>
                        <div className="p-6 space-y-6">
                            <div className="grid grid-cols-2 gap-8">
                                <div>
                                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Track</label>
                                    <p className="font-bold text-slate-900 text-lg">{selectedTrackOption?.label}</p>
                                </div>
                                <div>
                                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Window Type</label>
                                    <div className="flex items-center gap-2">
                                        <p className="font-bold text-slate-900 text-lg">
                                            {selectedWindowType === 'grade_release' ? 'Grade Release' :
                                                selectedWindowType ? selectedWindowType.charAt(0).toUpperCase() + selectedWindowType.slice(1) : ''}
                                        </p>
                                        {(selectedWindowType === 'submission' || selectedWindowType === 'assessment') && (
                                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                                {sortedComponents.find(c => c.key === selectedComponentKey)?.name}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="pt-6 border-t border-slate-100">
                                <label className="text-xs font-semibold text-slate-500 uppercase mb-3 block tracking-wider">Duration</label>
                                <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                                    <div className={`p-2 rounded-lg text-white`} style={{ backgroundColor: getPhaseColor() }}>
                                        <Calendar className="w-5 h-5" />
                                    </div>

                                    <div className="flex items-center gap-4 flex-1">
                                        <div>
                                            <p className="text-xs text-slate-500 font-medium mb-0.5">Start Date</p>
                                            <p className="font-semibold text-slate-900">
                                                {dateRange?.start ? new Date(dateRange.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', hour12: true }) : '-'}
                                            </p>
                                        </div>
                                        <div className="flex-1 h-px bg-slate-300 mx-2 relative">
                                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-slate-50 px-2 text-xs text-slate-400">to</div>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-xs text-slate-500 font-medium mb-0.5">End Date</p>
                                            <p className="font-semibold text-slate-900">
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
        <div className="md:h-[calc(100vh-140px)] flex flex-col md:flex-row gap-8 max-w-7xl mx-auto p-4 sm:p-6 md:p-8 md:overflow-hidden">
            {/* Sidebar — stacked, page-scrolled block on mobile (360px) so
                the fixed-viewport split-scroll shell never clips content. */}
            <div className="w-full md:w-80 flex-shrink-0 flex flex-col md:h-full">
                <div className="mb-8">
                    <h1 className="text-2xl font-bold text-slate-900">Create Window</h1>
                    <p className="text-slate-500 mt-2 text-sm leading-relaxed mb-6">
                        Configure a single window for specific academic activities.
                    </p>
                    <ISTClock />
                </div>
                <div className="space-y-1 relative flex-1">
                    <div className="absolute left-6 top-4 bottom-80 w-0.5 bg-slate-100" />
                    {WIZARD_STEPS.map((step, index) => {
                        const Icon = step.icon;
                        const isActive = currentStep === index;
                        const isCompleted = index < currentStep;
                        const showColor = isActive || isCompleted;

                        let stepColor = '#334155';
                        if (isActive || isCompleted) {
                            if (index === 0 && selectedTrackId) stepColor = '#334155';
                            if (index > 0 && selectedWindowType) stepColor = getPhaseColor();
                        }

                        return (
                            <button
                                key={step.id}
                                onClick={() => handleStepClick(index)}
                                className={`
                                    relative flex items-center gap-4 w-full p-3 rounded-xl transition-all duration-200 text-left
                                    ${isActive ? 'bg-white shadow-sm ring-1 ring-slate-200' : 'hover:bg-slate-50'}
                                `}
                            >
                                <div
                                    className={`
                                        w-10 h-10 rounded-lg flex items-center justify-center transition-all
                                        ${showColor ? 'text-white shadow-md' : 'bg-slate-100 text-slate-400'}
                                    `}
                                    style={showColor ? { backgroundColor: stepColor } : {}}
                                >
                                    {<Icon className="w-5 h-5" />}
                                </div>
                                <div>
                                    <p className={`font-semibold text-sm ${isActive ? 'text-slate-900' : 'text-slate-600'}`}>{step.label}</p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Content */}
            <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col md:overflow-hidden md:h-full">
                <div className="p-4 sm:p-8 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900">{WIZARD_STEPS[currentStep].label}</h2>
                        <p className="text-sm text-slate-500 mt-1">{WIZARD_STEPS[currentStep].description}</p>
                    </div>
                </div>

                <div className="flex-1 p-4 sm:p-8 overflow-y-auto custom-scrollbar">{renderStepContent()}</div>

                <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                    <button onClick={handleBack} className="px-6 py-2.5 text-slate-600 hover:text-slate-900 font-medium">
                        {currentStep === 0 ? 'Cancel' : 'Back'}
                    </button>
                    <button
                        onClick={handleNext}
                        disabled={loading}
                        className="px-8 py-2.5 text-white rounded-lg hover:opacity-90 font-medium shadow-lg transition-all disabled:opacity-50"
                        style={{ backgroundColor: getPhaseColor() === PHASE_COLORS.NEUTRAL ? '#0F172A' : getPhaseColor() }}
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
    );
}
