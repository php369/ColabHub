import { Dialog, DialogContent, DialogHeader, DialogTitle, Button, Label, Input, Textarea, Badge, NumericStepper, Separator, Checkbox } from "../../../components/ui";
import { Github, FileText, Presentation, ExternalLink, Calendar, CheckCircle, AlertCircle, Users } from "lucide-react";
import { useState } from "react";
import { RubricsViewer } from "../../../components/RubricsViewer";
import { DomComponent } from "../../../types/track";
import { useDraftForm } from "../../../hooks/useDraftForm";
import { useFormGuard } from "../../../contexts/FormGuardContext";

interface GroupGradingDraft {
    studentGrades: Record<string, string>;
    absentMap: Record<string, boolean>;
    absentReasonMap: Record<string, string>;
    comments: string;
}

interface GroupGradingModalProps {
    isOpen: boolean;
    onClose: () => void;
    group: { _id: string; groupCode: string; groupName?: string } | null;
    /** Roster rows for the group's members (each carries its own `evaluation`). */
    members: any[];
    submission: any;
    /** DOM-driven (P5): componentKey replaces the old hardcoded cla1/cla2/cla3 lookup. */
    componentKey: string;
    componentName: string;
    componentKind: 'internal' | 'external';
    maxScore: number;
    domComponents: DomComponent[];
    onSave: (grades: Record<string, { grade: string; absent: boolean; absentReason: string }>, comments: string) => Promise<void>;
    getConvertedScore: (score: number) => number;
}

export const GroupGradingModal = ({
    isOpen,
    onClose,
    group,
    members,
    submission,
    componentKey,
    componentName,
    componentKind,
    maxScore,
    domComponents,
    onSave,
    getConvertedScore
}: GroupGradingModalProps) => {
    const [isSubmitting, setIsSubmitting] = useState(false);

    // P9A.7 (item 7a): keyed per (group, component) via the `key` prop the
    // caller passes on this component, so mounting fresh here always means a
    // genuinely new grading target — not just a background-refetch-driven
    // prop-identity change. DOM-driven (item 22): look up each member's saved
    // score by componentKey against evaluation.components, instead of a
    // hardcoded cla1/cla2/cla3 switch. Members previously marked absent for
    // this component reopen in the absent state with their saved reason.
    const draftId = `grading-group-${componentKey}-${group?._id ?? 'unknown'}`;
    const seedDraft: GroupGradingDraft = (() => {
        const initialGrades: Record<string, string> = {};
        const initialAbsent: Record<string, boolean> = {};
        const initialAbsentReason: Record<string, string> = {};
        let existingComment = '';

        (members || []).forEach((member: any) => {
            const studentId = member.student._id;
            const existing = member.evaluation?.components?.find(
                (c: any) => c.componentKey === componentKey
            );
            if (existing) {
                initialGrades[studentId] = !existing.absent ? (existing.conduct?.toString() || '') : '';
                initialAbsent[studentId] = !!existing.absent;
                initialAbsentReason[studentId] = existing.absent ? (existing.absentReason || '') : '';
                if (!existingComment && existing.comments) {
                    existingComment = existing.comments;
                }
            } else {
                initialGrades[studentId] = '';
                initialAbsent[studentId] = false;
                initialAbsentReason[studentId] = '';
            }
        });

        return {
            studentGrades: initialGrades,
            absentMap: initialAbsent,
            absentReasonMap: initialAbsentReason,
            comments: existingComment,
        };
    })();
    const { value: draft, setValue: setDraft, restored, clear: clearDraft } =
        useDraftForm<GroupGradingDraft>(draftId, seedDraft);
    const { studentGrades, absentMap, absentReasonMap, comments } = draft;

    const isDirty = JSON.stringify(draft) !== JSON.stringify(seedDraft);
    useFormGuard(draftId, isDirty);
    const draftRestored = restored && isDirty;

    const setComments = (value: string) => setDraft(d => ({ ...d, comments: value }));

    const handleGradeChange = (studentId: string, value: string) => {
        setDraft(prev => ({
            ...prev,
            studentGrades: { ...prev.studentGrades, [studentId]: value }
        }));
    };

    const handleAbsentChange = (studentId: string, value: boolean) => {
        setDraft(prev => ({ ...prev, absentMap: { ...prev.absentMap, [studentId]: value } }));
    };

    const handleAbsentReasonChange = (studentId: string, value: string) => {
        setDraft(prev => ({ ...prev, absentReasonMap: { ...prev.absentReasonMap, [studentId]: value } }));
    };

    const handleSave = async () => {
        setIsSubmitting(true);
        try {
            const grades: Record<string, { grade: string; absent: boolean; absentReason: string }> = {};
            members.forEach((member: any) => {
                const studentId = member.student._id;
                grades[studentId] = {
                    grade: studentGrades[studentId] || '',
                    absent: !!absentMap[studentId],
                    absentReason: absentReasonMap[studentId] || '',
                };
            });
            await onSave(grades, comments);
            clearDraft();
            onClose();
        } catch (error) {
            console.error("Failed to save group grades", error);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!members || members.length === 0) return null;

    // Validation: every member must either be marked absent with a reason,
    // or have a valid in-range score.
    const isReadyToSubmit = members.every((member: any) => {
        const studentId = member.student._id;
        if (absentMap[studentId]) {
            return (absentReasonMap[studentId] || '').trim().length > 0;
        }
        const grade = studentGrades[studentId];
        if (grade === undefined || grade === '') return false;
        const num = parseFloat(grade);
        return !isNaN(num) && num >= 0 && num <= maxScore;
    });

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col p-0 overflow-hidden bg-surface border-border">

                {/* Header - Sticky */}
                <div className="p-6 border-b border-border bg-surfaceAlt/50 backdrop-blur-sm">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                            <DialogTitle className="flex flex-wrap items-center gap-3 pr-12 text-xl font-bold text-text">
                                <span className="truncate">{group ? `Group ${group.groupCode}` : 'Group Submission'}</span>
                                <Badge variant="secondary" className="font-normal text-xs flex shrink-0 items-center gap-1 bg-surfaceAlt text-textSecondary border-border">
                                    <Users className="w-3 h-3" /> {members.length} Members
                                </Badge>
                            </DialogTitle>
                            <div className="text-sm text-textSecondary mt-1 flex items-center gap-2">
                                <Calendar className="w-3.5 h-3.5 shrink-0" />
                                {submission?.submittedAt
                                    ? `Submitted on ${new Date(submission.submittedAt).toLocaleDateString()}`
                                    : 'Not yet submitted'}
                            </div>
                        </div>
                        <div className="flex flex-col items-start sm:items-end sm:pr-10">
                            <Badge className="bg-chart-4/10 text-chart-4 border-chart-4/20 mb-1 capitalize">
                                {componentName} <span className="opacity-60 ml-1">({componentKind})</span> - Group Grading
                            </Badge>
                            <span className="text-xs text-textSecondary font-medium tracking-tight">Max Score: {maxScore}</span>
                        </div>
                    </div>
                </div>

                <div className="flex-1 flex flex-col md:flex-row overflow-y-auto md:overflow-hidden">
                    {/* Left: Project & Submission Info - Scrollable */}
                    <div className="md:w-1/3 p-6 md:overflow-y-auto border-b md:border-b-0 md:border-r border-border bg-surfaceAlt/30">
                        <div className="space-y-6">
                            <div>
                                <h3 className="text-[10px] font-bold text-textSecondary uppercase tracking-[0.2em] mb-4">Project Details</h3>
                                <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm transition-all hover:shadow-md">
                                    <h4 className="font-bold text-text mb-1.5 leading-snug">{submission?.projectTitle || "Project Title"}</h4>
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
                                                <FileText className="w-3.5 h-3.5" /> Report <ExternalLink className="w-3 h-3 opacity-50" />
                                            </a>
                                        )}
                                        {!submission?.githubLink && !submission?.reportUrl && (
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

                    {/* Right: Grading Form */}
                    <div className="flex-1 flex flex-col bg-surface md:h-full">
                        <div className="flex-1 p-6 md:overflow-y-auto">
                            <div className="space-y-6">
                                {draftRestored && (
                                    <p className="text-xs text-info bg-info/10 border border-info/20 rounded-lg px-3 py-1.5">
                                        Draft grades restored from your last visit.
                                    </p>
                                )}
                                <div className="flex items-center justify-between">
                                    <h3 className="text-lg font-medium text-text">Student Grades</h3>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            // Copy first (non-absent) grade to every non-absent member
                                            const firstGrade = Object.entries(studentGrades).find(([id, v]) => v !== '' && !absentMap[id])?.[1];
                                            if (firstGrade) {
                                                setDraft(prev => {
                                                    const newGrades = { ...prev.studentGrades };
                                                    members.forEach((m: any) => {
                                                        const id = m.student._id;
                                                        if (!prev.absentMap[id]) newGrades[id] = firstGrade;
                                                    });
                                                    return { ...prev, studentGrades: newGrades };
                                                });
                                            }
                                        }}
                                        className="text-xs h-8"
                                    >
                                        Distribute First Grade
                                    </Button>
                                </div>

                                <div className="grid gap-3">
                                    {members.map((member: any) => {
                                        const studentId = member.student._id;
                                        const grade = studentGrades[studentId] || '';
                                        const numGrade = parseFloat(grade);
                                        const isValid = grade === '' || (!isNaN(numGrade) && numGrade >= 0 && numGrade <= maxScore);
                                        const isAbsent = !!absentMap[studentId];

                                        return (
                                            <div key={studentId} className="p-3 bg-surfaceAlt rounded-lg border border-border hover:border-warning/40 transition-colors space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex-1">
                                                        <p className="font-medium text-text">{member.student.name}</p>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <label className="flex items-center gap-1.5 text-xs text-textSecondary cursor-pointer select-none">
                                                            <Checkbox
                                                                checked={isAbsent}
                                                                onCheckedChange={(v) => handleAbsentChange(studentId, v === true)}
                                                            />
                                                            Absent
                                                        </label>
                                                        {!isAbsent && (
                                                            <>
                                                                <div className="text-right w-24">
                                                                    <span className="text-sm text-textSecondary font-medium">
                                                                        {isValid && grade ? (
                                                                            <span className="text-warning">
                                                                                {getConvertedScore(parseFloat(grade))}
                                                                            </span>
                                                                        ) : '--'}
                                                                    </span>
                                                                </div>
                                                                <div className="w-32 relative">
                                                                    <NumericStepper
                                                                        value={grade}
                                                                        onChange={(val) => handleGradeChange(studentId, val)}
                                                                        min={0}
                                                                        max={maxScore}
                                                                        step={1}
                                                                        size="sm"
                                                                        className="w-full"
                                                                    />
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                                {isAbsent && (
                                                    <div>
                                                        <Textarea
                                                            value={absentReasonMap[studentId] || ''}
                                                            onChange={(e) => handleAbsentReasonChange(studentId, e.target.value)}
                                                            maxLength={500}
                                                            placeholder="Absence reason (required)..."
                                                            className="min-h-[60px] resize-none border-border focus:border-warning p-2.5 text-sm"
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="pt-4 border-t border-border">
                                    <Label className="block text-sm font-medium text-text mb-2">
                                        Group Feedback
                                    </Label>
                                    <Textarea
                                        value={comments}
                                        onChange={(e) => setComments(e.target.value)}
                                        placeholder="Provide feedback for the entire group..."
                                        className="min-h-[100px] resize-none border-border focus:border-warning p-4"
                                    />
                                    <p className="text-xs text-textSecondary mt-2">
                                        This comment will be applied to all students in the group.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 border-t border-border bg-surfaceAlt/50">
                            <Button
                                variant="warning"
                                onClick={handleSave}
                                disabled={!isReadyToSubmit || isSubmitting}
                                className="w-full h-11 font-medium shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:shadow-none"
                            >
                                {isSubmitting ? (
                                    <span className="flex items-center gap-2">
                                        <span className="animate-spin w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
                                        Saving Grades...
                                    </span>
                                ) : (
                                    <span className="flex items-center gap-2">
                                        <CheckCircle className="w-4 h-4" /> Submit Grades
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
