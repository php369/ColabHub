import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText, Github, Award, Clock, CheckCircle, AlertCircle, ArrowRight, Presentation,
  MessageSquare, EyeOff, Eye, Download, ShieldCheck, RotateCw,
} from 'lucide-react';
import { TimelineStatus, TimelineStep } from './components/TimelineStatus';
import { FinalGradeCard } from '../../components/assessment/FinalGradeCard';
import { GradingReferenceTrigger } from '../../components/assessment/GradingReferenceTrigger';
import { openPDFModal, downloadFile } from '../../utils/pdfUtils';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { DomComponent } from '../../types/track';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { SubmissionRecord, EvaluationComponent, formatDate } from './shared';
import { cn } from '../../utils/cn';

export function AssessmentPage() {
  const {
    initializing,
    enrollments,
    selectedEnrollmentId,
    setSelectedEnrollmentId,
    activeEnrollment,
    track,
    components,
    evaluations,
    submissionByComponent,
    evaluationComponentByKey,
    loadingSubmissions,
    isError,
    refetch,
  } = useStudentTrackData();

  const [showHistory, setShowHistory] = useState(false);

  if (initializing) {
    return <DashboardPageSkeleton />;
  }

  // A failed fetch is a distinct state from "nothing here yet" (VD2) — shown
  // before the enrollment/components checks below, which would otherwise
  // misread a failed request as "not enrolled".
  if (isError) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="error"
          title="Couldn't load your assessments"
          description="Something went wrong while fetching your grades and submissions."
          action={
            <Button onClick={() => refetch()} className="gap-2">
              <RotateCw className="w-4 h-4" /> Retry
            </Button>
          }
        />
      </div>
    );
  }

  if (!activeEnrollment) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="not-yet-open"
          theme="indigo"
          icon={ShieldCheck}
          subtitle="NOT ENROLLED"
          title="No Active Track"
          description="You don't have an active enrollment this term, so there are no assessments to show yet."
        />
      </div>
    );
  }

  if (components.length === 0) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="not-yet-open"
          theme="indigo"
          icon={Clock}
          subtitle="PENDING"
          title="No Assessment Components"
          description="Your track's assessment structure hasn't been configured yet."
        />
      </div>
    );
  }

  if (loadingSubmissions) {
    return <DashboardPageSkeleton />;
  }

  const timelineSteps: TimelineStep[] = components.map(c => ({
    key: c.key,
    label: c.name,
    completed: !!evaluationComponentByKey[c.key] || !!submissionByComponent[c.key]?.record.isGradeReleased,
  }));

  const primaryEvaluation = evaluations[0];
  const hasAnyHistory = components.some(c => !!submissionByComponent[c.key]);
  // GD5: the API now ships `total` as internal-only (external is never sent
  // to students, full stop) — the denominator is the sum of internal
  // components' convertedWeight, not a hardcoded 100 (which only happened to
  // be correct when internal-external tracks split marks 50/50, and was
  // never guaranteed even then — convertedWeight isn't required to sum to
  // the track's internalSplit).
  const internalMaxScore = components.filter(c => c.kind === 'internal').reduce((sum, c) => sum + c.convertedWeight, 0) || 100;
  const isInternalExternalTrack = track?.dom.gradingMode === 'internal-external';

  return (
    <>
      <PageHeader
        title="Assessments"
        description="Your grading rubrics, released grades, and submission history."
        actions={enrollments.length > 1 ? (
          <div className="flex items-center gap-2 flex-wrap">
            {enrollments.map((e, idx) => (
              <button
                key={e._id}
                onClick={() => setSelectedEnrollmentId(e._id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors',
                  e._id === activeEnrollment._id
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-surface border-border text-textSecondary'
                )}
              >
                Track {idx + 1}
              </button>
            ))}
          </div>
        ) : undefined}
      />

      <div className="lg:px-6 lg:pb-6">
      <div className="max-w-6xl mx-auto space-y-8">

      {!showHistory && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex justify-center">
          <div className="w-full max-w-4xl px-4">
            <TimelineStatus steps={timelineSteps} />
          </div>
        </motion.div>
      )}

      {!showHistory && track && (
        <GradingReferenceTrigger components={components} dom={track.dom} />
      )}

      {!showHistory && (
        <div className="space-y-6">
          {primaryEvaluation && (
            <GlassCard className="p-6 md:p-8 text-center space-y-2 border-primary/20">
              <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                {isInternalExternalTrack ? 'Internal Total' : 'Overall Result'}
              </h3>
              {primaryEvaluation.total !== undefined ? (
                <div className="text-5xl font-black text-text">
                  {primaryEvaluation.total}
                  <span className="text-lg text-muted-foreground font-bold">/{internalMaxScore}</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm font-bold py-4">
                  <EyeOff className="w-4 h-4" /> Hidden by faculty until internal marks are released
                </div>
              )}
              {primaryEvaluation.publishedAt && (
                <p className="text-xs text-muted-foreground">Published {formatDate(primaryEvaluation.publishedAt)}</p>
              )}
              <FinalGradeCard totalScore={primaryEvaluation.total ?? 0} maxScore={internalMaxScore} isReleased={primaryEvaluation.total !== undefined} className="mt-4" />
            </GlassCard>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {components.map(c => (
              <ComponentGradeCard
                key={c.key}
                component={c}
                evalComponent={evaluationComponentByKey[c.key]}
                submitted={!!submissionByComponent[c.key]}
              />
            ))}
          </div>

          {hasAnyHistory && (
            <div className="flex justify-center pt-2">
              <button
                onClick={() => setShowHistory(true)}
                className="flex items-center gap-2 px-8 py-3 bg-surface border border-border rounded-xl text-textSecondary font-bold hover:bg-surfaceAlt transition-colors shadow-sm"
              >
                <ArrowRight className="w-4 h-4 text-primary" /> View Submission History & Feedback
              </button>
            </div>
          )}
        </div>
      )}

      {showHistory && (
        <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-2">
            <button
              onClick={() => setShowHistory(false)}
              className="flex items-center gap-2 px-4 py-2 bg-surfaceAlt text-textSecondary rounded-xl hover:bg-border transition-colors font-bold text-sm w-fit"
            >
              <ArrowRight className="w-4 h-4 rotate-180" /> Back to Overview
            </button>
            <div className="flex items-center gap-3 flex-1">
              <h2 className="text-lg font-semibold text-text flex items-center gap-2 whitespace-nowrap">
                <FileText className="w-5 h-5 text-primary" /> Submission History
              </h2>
              <div className="h-px w-full bg-surfaceAlt" />
            </div>
          </div>

          {!hasAnyHistory ? (
            <div className="min-h-[280px] flex items-center justify-center">
              <EmptyState
                variant="empty"
                icon={FileText}
                subtitle="EMPTY"
                title="No History Found"
                description="No previous submission records are available for your account."
              />
            </div>
          ) : (
            <div className="grid gap-6">
              {components
                .filter(c => !!submissionByComponent[c.key])
                .map(c => (
                  <SubmissionHistoryCard
                    key={c.key}
                    component={c}
                    entry={submissionByComponent[c.key]}
                    evalComponent={evaluationComponentByKey[c.key]}
                  />
                ))}
            </div>
          )}
        </motion.div>
      )}
      </div>
      </div>
    </>
  );
}

// --- Sub-components ----------------------------------------------------------------

function ComponentGradeCard({
  component, evalComponent, submitted,
}: {
  component: DomComponent;
  evalComponent?: EvaluationComponent;
  submitted: boolean;
}) {
  const released = !!evalComponent;

  return (
    <GlassCard className="p-6 space-y-3 border-primary/15">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {component.kind === 'external' ? (
            <Award className="w-5 h-5 text-primary shrink-0" />
          ) : (
            <FileText className="w-5 h-5 text-primary shrink-0" />
          )}
          <h3 className="font-bold text-text truncate">{component.name}</h3>
        </div>
        <Badge className="text-[10px] capitalize shrink-0">{component.kind}</Badge>
      </div>

      {released ? (
        evalComponent!.absent ? (
          <div className="space-y-1">
            <Badge className="bg-error/10 text-error">Absent</Badge>
            {evalComponent!.absentReason && <p className="text-xs text-textSecondary">{evalComponent!.absentReason}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-text">{evalComponent!.conduct ?? '—'}</span>
              <span className="text-xs text-muted-foreground font-bold">/ {evalComponent!.conductedMarks ?? '—'}</span>
              {evalComponent!.convert !== undefined && (
                <span className="text-xs text-muted-foreground ml-1">
                  (weighted {evalComponent!.convert}/{evalComponent!.convertedWeight ?? '—'})
                </span>
              )}
            </div>
            {evalComponent!.comments && (
              <p className="text-xs text-textSecondary italic border-l-2 border-primary/30 pl-2">
                "{evalComponent!.comments}"
              </p>
            )}
          </div>
        )
      ) : submitted ? (
        <div className="flex items-center gap-2 text-warning text-sm font-medium">
          <Clock className="w-4 h-4" /> Awaiting grade release
        </div>
      ) : (
        <div className="flex items-center gap-2 text-muted-foreground text-sm font-medium">
          <AlertCircle className="w-4 h-4" /> Not submitted yet
        </div>
      )}
    </GlassCard>
  );
}

function SubmissionHistoryCard({
  component, entry, evalComponent,
}: {
  component: DomComponent;
  entry: { type: 'solo' | 'group'; record: SubmissionRecord };
  evalComponent?: EvaluationComponent;
}) {
  const record = entry.record;
  const githubUrl = record.githubUrl || record.githubLink;
  const reportUrl = record.reportUrl || record.reportFile?.url;
  const pptUrl = record.pptUrl || record.presentationFile?.url;
  const submittedAt = record.submittedAt || record.createdAt;
  const released = !!evalComponent || !!record.isGradeReleased;

  return (
    <GlassCard className="overflow-hidden">
      <div className="bg-primary/5 p-6 border-b border-primary/15">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-lg font-semibold mb-2 flex items-center gap-2 text-text">
              {entry.type === 'group' ? <Award className="w-6 h-6 text-primary" /> : <FileText className="w-6 h-6 text-primary" />}
              {component.name}
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-sm text-textSecondary">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surfaceAlt text-textSecondary font-medium border border-border">
                <Clock className="w-3.5 h-3.5" /> Submitted:
                <span className="text-text font-bold ml-1">{formatDate(submittedAt)}</span>
              </span>
              <span className="bg-surfaceAlt text-textSecondary px-2 py-1 rounded-full text-xs font-semibold border border-border">
                {entry.type === 'group' ? 'Group Submission' : 'Solo Submission'}
              </span>
            </div>
          </div>
          <div>
            {released ? (
              <div className="flex items-center gap-2 text-success bg-success/10 px-3 py-2 rounded-full border border-success/20">
                <CheckCircle className="w-5 h-5" /> <span className="font-medium">Graded</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-warning bg-warning/5 px-3 py-2 rounded-full border border-warning/15">
                <AlertCircle className="w-5 h-5" /> <span className="font-medium">Under Review</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        <div>
          <h4 className="text-sm font-bold text-text uppercase tracking-wider mb-4 flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" /> Submitted Artifacts
          </h4>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {githubUrl && (
              <div className="group bg-surface rounded-xl p-4 border border-border hover:border-primary/60 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-text group-hover:bg-primary transition-colors" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-text">GitHub Repo</h5>
                    <p className="text-xs text-textSecondary font-medium mt-0.5">Source Code</p>
                  </div>
                  <div className="p-2 bg-surfaceAlt rounded-lg group-hover:scale-110 transition-transform">
                    <Github className="w-5 h-5 text-text" />
                  </div>
                </div>
                <div className="pl-3">
                  <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center w-full py-2 bg-text hover:bg-text/90 text-background text-sm font-medium rounded-lg transition-all">
                    View Repository <ArrowRight className="w-4 h-4 ml-2" />
                  </a>
                </div>
              </div>
            )}

            {reportUrl && (
              <div className="group bg-surface rounded-xl p-4 border border-border hover:border-error/60 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-error" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-text">Project Report</h5>
                    <p className="text-xs text-textSecondary font-medium mt-0.5">PDF Document</p>
                  </div>
                  <div className="p-2 bg-error/10 rounded-lg group-hover:scale-110 transition-transform">
                    <FileText className="w-5 h-5 text-error" />
                  </div>
                </div>
                <div className="pl-3 grid grid-cols-2 gap-2">
                  <button onClick={() => openPDFModal(reportUrl, 'Project Report')} className="flex items-center justify-center py-2 bg-error/10 hover:bg-error/20 text-error text-sm font-semibold rounded-lg transition-colors">
                    <Eye className="w-3.5 h-3.5 mr-1" /> View
                  </button>
                  <button onClick={() => downloadFile(reportUrl, `${component.key}-report.pdf`)} className="flex items-center justify-center py-2 border border-border hover:bg-surfaceAlt text-textSecondary text-sm font-medium rounded-lg transition-colors">
                    <Download className="w-3.5 h-3.5 mr-1" /> Download
                  </button>
                </div>
              </div>
            )}

            {pptUrl && (
              <div className="group bg-surface rounded-xl p-4 border border-border hover:border-secondary/60 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-secondary" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-text">Presentation</h5>
                    <p className="text-xs text-textSecondary font-medium mt-0.5">Slides Deck</p>
                  </div>
                  <div className="p-2 bg-secondary/10 rounded-lg group-hover:scale-110 transition-transform">
                    <Presentation className="w-5 h-5 text-secondary" />
                  </div>
                </div>
                <div className="pl-3">
                  <button onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)} className="flex items-center justify-center w-full py-2 border border-border hover:bg-surfaceAlt text-textSecondary text-sm font-medium rounded-lg transition-colors">
                    <Download className="w-3.5 h-3.5 mr-1" /> Download
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {record.comments && (
          <div className="p-4 bg-primary/5 rounded-2xl border border-primary/15">
            <h5 className="font-bold text-primary mb-1.5 text-xs uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Your Remarks
            </h5>
            <p className="text-textSecondary text-sm italic">"{record.comments}"</p>
          </div>
        )}

        {released && (evalComponent?.comments || record.facultyComments) && (
          <div>
            <h4 className="text-lg font-semibold mb-3 text-text flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-primary" /> Faculty Feedback
            </h4>
            <div className="p-4 bg-primary/5 rounded-2xl border-l-4 border-primary">
              <p className="text-textSecondary text-sm italic">
                "{evalComponent?.comments || record.facultyComments}"
              </p>
            </div>
          </div>
        )}

        {evalComponent && !evalComponent.absent && (
          <FinalGradeCard totalScore={evalComponent.conduct ?? 0} maxScore={evalComponent.conductedMarks ?? 100} isReleased className="mt-2" />
        )}
      </div>
    </GlassCard>
  );
}
