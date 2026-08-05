import { Dialog, DialogContent, DialogHeader, DialogTitle, Button, Label, Input, Textarea, Badge, NumericStepper, Separator, Checkbox } from "../../../components/ui";
import { Github, FileText, Presentation, ExternalLink, Calendar, CheckCircle, AlertCircle } from "lucide-react";
import { useState } from "react";
import { RubricsViewer } from "../../../components/RubricsViewer";
import { DomComponent } from "../../../types/track";
import { useDraftForm } from "../../../hooks/useDraftForm";
import { useFormGuard } from "../../../contexts/FormGuardContext";

interface GradingDraft {
    grade: string;
    comments: string;
    absent: boolean;
    absentReason: string;
}

interface SoloGradingModalProps {
    isOpen: boolean;
    onClose: () => void;
    student: any;
    submission: any;
    /** DOM-driven (P5): componentKey replaces the old hardcoded cla1/cla2/cla3 lookup. */
    componentKey: string;
    componentName: string;
    componentKind: 'internal' | 'external';
    maxScore: number;
    domComponents: DomComponent[];
    onSave: (grade: string, comments: string, absent: boolean, absentReason: string) => Promise<void>;
    getConvertedScore: (score: number) => number;
}

export const SoloGradingModal = ({
    isOpen,
    onClose,
    student,
    submission,
    componentKey,
    componentName,
    componentKind,
    maxScore,
    domComponents,
    onSave,
    getConvertedScore
}: SoloGradingModalProps) => {
    const [isSubmitting, setIsSubmitting] = useState(false);

    // P9A.7 (item 7a): keyed per (student, component) via the `key` prop the
    // caller passes on this component, so mounting fresh here always means a
    // genuinely new grading target — not just a background-refetch-driven
    // prop-identity change. DOM-driven (item 22): look up this component's
    // saved score by componentKey against evaluation.components, instead of a
    // hardcoded cla1/cla2/cla3 switch.
    const studentId = student?.student?._id ?? student?._id ?? 'unknown';
    const draftId = `grading-solo-${componentKey}-${studentId}`;
    const existing = student?.evaluation?.components?.find(
        (c: any) => c.componentKey === componentKey
    );
    const seedDraft: GradingDraft = {
        grade: existing && !existing.absent ? (existing.conduct?.toString() ?? '') : '',
        comments: existing?.comments || '',
        absent: !!existing?.absent,
        absentReason: existing?.absent ? (existing.absentReason || '') : '',
    };
    const { value: draft, setValue: setDraft, restored, clear: clearDraft } =
        useDraftForm<GradingDraft>(draftId, seedDraft);
    const { grade, comments, absent, absentReason } = draft;
    const setGrade = (v: string) => setDraft(d => ({ ...d, grade: v }));
    const setComments = (v: string) => setDraft(d => ({ ...d, comments: v }));
    const setAbsent = (v: boolean) => setDraft(d => ({ ...d, absent: v }));
    const setAbsentReason = (v: string) => setDraft(d => ({ ...d, absentReason: v }));

    const isDirty = JSON.stringify(draft) !== JSON.stringify(seedDraft);
    useFormGuard(draftId, isDirty);
    const draftRestored = restored && isDirty;

    const handleSave = async () => {
        setIsSubmitting(true);
        try {
            await onSave(grade, comments, absent, absentReason);
            clearDraft();
            onClose();
        } catch (error) {
            console.error("Failed to save grade", error);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!student) return null;

    const isValidGrade = grade !== '' && parseFloat(grade) >= 0 && parseFloat(grade) <= maxScore;
    const isValidAbsentReason = absentReason.trim().length > 0;
    const canSave = absent ? isValidAbsentReason : isValidGrade;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-surface border-border">

                {/* Header - Sticky */}
                <div className="p-6 border-b border-border bg-surfaceAlt/50 backdrop-blur-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                            <DialogTitle className="flex items-center gap-3 truncate pr-12 text-xl font-bold text-text">
                                {student?.student?.name}
                            </DialogTitle>
                            <div className="text-sm text-textSecondary mt-1 flex items-center gap-2">
                                <Calendar className="w-3.5 h-3.5 shrink-0" />
                                {submission?.submittedAt
                                    ? `Submitted on ${new Date(submission.submittedAt).toLocaleDateString()}`
                                    : 'Not yet submitted'}
                            </div>
                        </div>
                        <div className="flex flex-col items-start sm:items-end sm:pr-10">
                            <Badge className="bg-warning/10 text-warning border-warning/20 mb-1 capitalize">
                                {componentName} <span className="opacity-60 ml-1">({componentKind})</span>
                            </Badge>
                            <span className="text-xs text-textSecondary font-medium tracking-tight">Max Score: {maxScore}</span>
                        </div>
                    </div>
                </div>

                <div className="flex-1 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
                    {/* Left: Project & Submission Info - Scrollable */}
                    <div className="flex-1 p-6 md:overflow-y-auto border-b md:border-b-0 md:border-r border-border bg-surfaceAlt/30">
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-[10px] font-bold text-textSecondary uppercase tracking-[0.2em] mb-4">Project Details</h3>
                                <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm transition-all hover:shadow-md">
                                    <h4 className="font-bold text-base text-text mb-1.5 leading-snug">{submission?.projectTitle || "Project Title"}</h4>
                                    <Separator className="my-4 opacity-50" />
                                    <div className="flex flex-wrap gap-2 mt-3">
                                        {submission?.githubLink && (
                                            <a href={submission.githubLink} target="_blank" rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-medium text-text bg-surfaceAlt px-2.5 py-1.5 rounded-lg hover:text-warning transition-colors">
                                                <Github className="w-3.5 h-3.5" /> Source Code <ExternalLink className="w-3 h-3 opacity-50" />
                                            </a>
                                        )}
                                        {submission?.reportUrl && (
                                            <a href={submission.reportUrl} target="_blank" rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-medium text-text bg-surfaceAlt px-2.5 py-1.5 rounded-lg hover:text-warning transition-colors">
                                                <FileText className="w-3.5 h-3.5" /> Project Report <ExternalLink className="w-3 h-3 opacity-50" />
                                            </a>
                                        )}
                                        {submission?.presentationUrl && (
                                            <a href={submission.presentationUrl} target="_blank" rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xs font-medium text-text bg-surfaceAlt px-2.5 py-1.5 rounded-lg hover:text-warning transition-colors">
                                                <Presentation className="w-3.5 h-3.5" /> Presentation <ExternalLink className="w-3 h-3 opacity-50" />
                                            </a>
                                        )}
                                        {!submission?.githubLink && !submission?.reportUrl && !submission?.presentationUrl && (
                                            <span className="text-xs text-textSecondary italic">No deliverables submitted yet</span>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {submission?.comments && (
                                <div>
                                    <h3 className="text-sm font-semibold text-text uppercase tracking-wider mb-3">Student Remarks</h3>
                                    <div className="p-4 bg-warning/10 rounded-xl border border-warning/20 text-sm text-text italic">
                                        "{submission.comments}"
                                    </div>
                                </div>
                            )}

                            {/* Item 25: rubric reference for the component being graded */}
                            <RubricsViewer components={domComponents} />
                        </div>
                    </div>

                    {/* Right: Grading Form - fixed-width on desktop, full-width stacked below the details pane on mobile */}
                    <div className="w-full md:w-[400px] flex flex-col bg-surface md:h-full">
                        <div className="flex-1 p-6 md:overflow-y-auto">
                            <div className="space-y-8">
                                {draftRestored && (
                                    <p className="text-xs text-info bg-info/10 border border-info/20 rounded-lg px-3 py-1.5">
                                        Draft grade restored from your last visit.
                                    </p>
                                )}
                                <div>
                                    <h3 className="text-[10px] font-bold text-textSecondary uppercase tracking-[0.2em] mb-6">Evaluation</h3>

                                    <div className="flex items-center gap-2 mb-5">
                                        <Checkbox
                                            id="solo-absent"
                                            checked={absent}
                                            onCheckedChange={(v) => setAbsent(v === true)}
                                        />
                                        <Label htmlFor="solo-absent" className="text-sm font-medium text-text cursor-pointer">
                                            Mark student absent for this component
                                        </Label>
                                    </div>

                                    {absent ? (
                                        <div className="mb-2">
                                            <Label className="block text-sm font-medium text-text mb-2">
                                                Absence Reason <span className="text-error ml-0.5">*</span>
                                            </Label>
                                            <Textarea
                                                value={absentReason}
                                                onChange={(e) => setAbsentReason(e.target.value)}
                                                maxLength={500}
                                                placeholder="e.g., Medical leave, approved by HOD"
                                                className="min-h-[90px] resize-none border-border focus:border-warning p-3"
                                            />
                                            <p className="text-xs text-textSecondary mt-1 text-right">{absentReason.length}/500</p>
                                        </div>
                                    ) : (
                                        <>
                                            <Label className="block text-sm font-semibold text-text mb-3">
                                                Score (0-{maxScore}) <span className="text-error ml-0.5">*</span>
                                            </Label>
                                            <div className="flex items-center gap-3">
                                                <div className="flex-1">
                                                    <div className="relative group">
                                                        <NumericStepper
                                                            value={grade}
                                                            onChange={(val) => setGrade(val)}
                                                            min={0}
                                                            max={maxScore}
                                                            step={1}
                                                            className="w-full"
                                                        />
                                                        <div className="absolute -top-6 right-1 text-[10px] text-textSecondary font-bold uppercase tracking-wider opacity-60 group-hover:opacity-100 transition-opacity">
                                                            Max: {maxScore}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="h-10 w-24 flex items-center justify-center bg-surfaceAlt rounded-lg border border-border">
                                                    <span className="text-sm text-textSecondary font-bold">
                                                        {isValidGrade && grade ? getConvertedScore(parseFloat(grade)) : '--'}
                                                    </span>
                                                </div>
                                            </div>
                                            {!isValidGrade && grade !== '' && (
                                                <p className="text-xs text-error mt-2 flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" /> Grade must be between 0 and {maxScore}
                                                </p>
                                            )}
                                        </>
                                    )}
                                </div>

                                <div>
                                    <Label className="block text-sm font-medium text-text mb-2">
                                        Feedback
                                    </Label>
                                    <Textarea
                                        value={comments}
                                        onChange={(e) => setComments(e.target.value)}
                                        placeholder="Provide constructive feedback..."
                                        className="min-h-[150px] resize-none border-border focus:border-warning p-4 leading-relaxed"
                                    />
                                    <p className="text-xs text-textSecondary mt-2 text-right">
                                        {comments.length} characters
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 border-t border-border bg-surfaceAlt/50">
                            <Button
                                variant="warning"
                                onClick={handleSave}
                                disabled={!canSave || isSubmitting}
                                className="w-full h-11 font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:shadow-none"
                            >
                                {isSubmitting ? (
                                    <span className="flex items-center gap-2">
                                        <span className="animate-spin w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
                                        Saving Grade...
                                    </span>
                                ) : (
                                    <span className="flex items-center gap-2">
                                        <CheckCircle className="w-4 h-4" /> Submit Grade
                                    </span>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};
