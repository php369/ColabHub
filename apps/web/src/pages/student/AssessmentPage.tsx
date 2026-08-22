import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Github, Award, Clock, CheckCircle, AlertCircle, ArrowRight, Presentation,
  MessageSquare, EyeOff, Eye, Download, ShieldCheck, RotateCw, ChevronDown, Upload,
} from 'lucide-react';
import { FinalGradeCard } from '../../components/assessment/FinalGradeCard';
import { GradingReferenceTrigger } from '../../components/assessment/GradingReferenceTrigger';
import { openPDFModal, downloadFile } from '../../utils/pdfUtils';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { PageHeader } from '../../components/layout/PageHeader';
import { Reveal } from '../../components/ui/Reveal';
import { DomComponent } from '../../types/track';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { SubmissionRecord, EvaluationComponent, formatDate } from './shared';
import { cn } from '../../utils/cn';
import { AssessmentPageSkeleton } from './StudentPageSkeletons';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import { Lock } from 'lucide-react';

export function AssessmentPage() {
  const navigate = useNavigate();
  const {
    initializing,
    enrollments,
    selectedEnrollmentId,
    setSelectedEnrollmentId,
    activeEnrollment,
    track,
    trackId,
    components,
    evaluations,
    submissionByComponent,
    evaluationComponentByKey,
    loadingSubmissions,
    isError,
    refetch,
  } = useStudentTrackData();

  const { loading: windowsLoading, windows } = useTrackWindows(trackId);
  const submissionPhaseStarted = windows.some(
    w => w.windowType === 'submission' && new Date(w.startDate) <= new Date()
  );

  const [historyOpen, setHistoryOpen] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  if (initializing || windowsLoading) {
    return <AssessmentPageSkeleton />;
  }

  if (isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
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
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!activeEnrollment) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={ShieldCheck}
            subtitle="Assessment"
            title="No active enrolment"
            description="You don't have an active enrolment this term, so there are no assessments to show yet."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!submissionPhaseStarted) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={Lock}
            subtitle="Assessment"
            title="Assessment isn't open yet"
            description="You'll be able to view grades and feedback once the first submission window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!activeEnrollment.projectId) {
    return (
      <StudentPageRoot>
        <PageHeader title="Assessment" />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={Award}
              title="Assessment unlocks after project assignment"
              description="Complete your application and wait for faculty approval — then your assessment journey begins here."
              action={
                <Button variant="primary" onClick={() => navigate('/dashboard/application')}>
                  Go to Application
                </Button>
              }
            />
          </div>
        </div>
      </StudentPageRoot>
    );
  }

  if (components.length === 0) {
    return (
      <StudentPageRoot>
        <PageHeader title="Assessment" />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={Clock}
              title="Assessment structure pending"
              description="Your track's assessment components haven't been configured yet."
            />
          </div>
        </div>
      </StudentPageRoot>
    );
  }

  const hasAnySubmission = components.some(c => !!submissionByComponent[c.key]);
  const hasAnyReleasedGrade = components.some(
    c => !!evaluationComponentByKey[c.key] || !!submissionByComponent[c.key]?.record.isGradeReleased
  );

  if (!hasAnySubmission && !hasAnyReleasedGrade) {
    return (
      <StudentPageRoot>
        <PageHeader title="Assessment" />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={Upload}
              title="No submissions yet"
              description={
                loadingSubmissions
                  ? 'Checking for submitted work…'
                  : 'Once you submit work for evaluation, your grades and feedback will appear here.'
              }
              action={
                !loadingSubmissions ? (
                  <Button variant="primary" onClick={() => navigate('/dashboard/submission')}>
                    Go to Submissions
                  </Button>
                ) : undefined
              }
            />
          </div>
        </div>
      </StudentPageRoot>
    );
  }

  const internalMaxScore = components.filter(c => c.kind === 'internal').reduce((sum, c) => sum + c.convertedWeight, 0) || 100;
  const isInternalExternalTrack = track?.dom.gradingMode === 'internal-external';
  const hasAnyHistory = components.some(c => !!submissionByComponent[c.key]);
  const primaryEvaluation = evaluations[0];

  return (
    <StudentPageRoot>
      <PageHeader
        title="Assessment"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {enrollments.length > 1 && (
              <div className="flex items-center gap-2 flex-wrap">
                {enrollments.map((e, idx) => (
                  <button
                    key={e._id}
                    type="button"
                    onClick={() => setSelectedEnrollmentId(e._id)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                      e._id === activeEnrollment._id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface border-border text-textSecondary'
                    )}
                  >
                    Track {idx + 1}
                  </button>
                ))}
              </div>
            )}
            {track && (
              <GradingReferenceTrigger components={components} dom={track.dom} />
            )}
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <Reveal>
            <AssessmentProgressStrip components={components} submissionByComponent={submissionByComponent} evaluationComponentByKey={evaluationComponentByKey} />
          </Reveal>

          {primaryEvaluation && (
            <Reveal delay={50}>
              <SurfaceCard static className="text-center">
                <h2 className="font-heading text-sm font-semibold text-text">
                  {isInternalExternalTrack ? 'Internal total' : 'Overall result'}
                </h2>
                {primaryEvaluation.total !== undefined ? (
                  <div className="mt-2 font-heading text-4xl font-bold tabular-nums text-text">
                    {primaryEvaluation.total}
                    <span className="text-lg font-semibold text-textSecondary">/{internalMaxScore}</span>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center justify-center gap-2 text-sm text-textSecondary">
                    <EyeOff className="h-4 w-4" />
                    Hidden until internal marks are released
                  </div>
                )}
                {primaryEvaluation.publishedAt && (
                  <p className="mt-2 text-xs text-textSecondary">Published {formatDate(primaryEvaluation.publishedAt)}</p>
                )}
                <FinalGradeCard
                  totalScore={primaryEvaluation.total ?? 0}
                  maxScore={internalMaxScore}
                  isReleased={primaryEvaluation.total !== undefined}
                  className="mt-4"
                />
              </SurfaceCard>
            </Reveal>
          )}

          <div className="space-y-3">
            {components.map((c, i) => (
              <Reveal key={c.key} delay={80 + i * 40}>
                <ComponentDossierRow
                  component={c}
                  evalComponent={evaluationComponentByKey[c.key]}
                  submitted={!!submissionByComponent[c.key]}
                  entry={submissionByComponent[c.key]}
                  expanded={expandedKey === c.key}
                  onToggle={() => setExpandedKey(expandedKey === c.key ? null : c.key)}
                />
              </Reveal>
            ))}
          </div>

          {hasAnyHistory && (
            <Reveal delay={120}>
              <div className="border-t border-border pt-6">
                <button
                  type="button"
                  onClick={() => setHistoryOpen(v => !v)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-left transition-[border-color] duration-200 hover:border-primary/30"
                >
                  <span className="font-heading text-sm font-semibold text-text">Submission history</span>
                  <ChevronDown className={cn('h-4 w-4 text-textSecondary transition-transform duration-200', historyOpen && 'rotate-180')} />
                </button>
                {historyOpen && (
                  <div className="mt-4 space-y-4">
                    {components
                      .filter(c => !!submissionByComponent[c.key])
                      .map(c => (
                        <HistoryEntry
                          key={c.key}
                          component={c}
                          entry={submissionByComponent[c.key]!}
                          evalComponent={evaluationComponentByKey[c.key]}
                        />
                      ))}
                  </div>
                )}
              </div>
            </Reveal>
          )}
        </div>
      </div>
    </StudentPageRoot>
  );
}

function AssessmentProgressStrip({
  components,
  submissionByComponent,
  evaluationComponentByKey,
}: {
  components: DomComponent[];
  submissionByComponent: Record<string, { type: 'solo' | 'group'; record: SubmissionRecord }>;
  evaluationComponentByKey: Record<string, EvaluationComponent>;
}) {
  return (
    <nav aria-label="Assessment progress" className="overflow-x-auto scrollbar-hide">
      <ol className="flex min-w-max items-center gap-2">
        {components.map((c, i) => {
          const submitted = !!submissionByComponent[c.key];
          const released = !!evaluationComponentByKey[c.key] || !!submissionByComponent[c.key]?.record.isGradeReleased;
          const pending = submitted && !released;

          return (
            <li key={c.key} className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium',
                  released && 'border-primary/30 bg-primary/10 text-primary',
                  pending && 'border-warning/30 bg-warning/10 text-warning',
                  !submitted && 'border-border bg-surface text-textSecondary',
                )}
              >
                {released ? <CheckCircle className="h-3.5 w-3.5" /> : pending ? <Clock className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                <span className="max-w-[8rem] truncate">{c.name}</span>
              </span>
              {i < components.length - 1 && <span className="h-px w-4 bg-border" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ComponentDossierRow({
  component,
  evalComponent,
  submitted,
  entry,
  expanded,
  onToggle,
}: {
  component: DomComponent;
  evalComponent?: EvaluationComponent;
  submitted: boolean;
  entry?: { type: 'solo' | 'group'; record: SubmissionRecord };
  expanded: boolean;
  onToggle: () => void;
}) {
  const released = !!evalComponent;

  return (
    <SurfaceCard static className="p-0 overflow-hidden">
      <button
        type="button"
        onClick={entry ? onToggle : undefined}
        className={cn(
          'flex w-full items-start gap-3 p-4 sm:p-5 text-left',
          entry && 'hover:bg-surfaceAlt/30 transition-colors',
        )}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {component.kind === 'external' ? <Award className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-base font-semibold text-text">{component.name}</h3>
            <Badge className="text-[10px] capitalize">{component.kind}</Badge>
            <span className="text-xs tabular-nums text-textSecondary">{component.convertedWeight}% weight</span>
          </div>
          {released ? (
            evalComponent!.absent ? (
              <p className="mt-2 text-sm text-error">Marked absent{evalComponent!.absentReason ? ` — ${evalComponent!.absentReason}` : ''}</p>
            ) : (
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="font-heading text-2xl font-bold tabular-nums text-text">{evalComponent!.conduct ?? '—'}</span>
                <span className="text-xs text-textSecondary">/ {evalComponent!.conductedMarks ?? '—'}</span>
                {evalComponent!.comments && (
                  <p className="w-full mt-1 text-sm italic text-textSecondary border-l-2 border-primary/30 pl-2">
                    &ldquo;{evalComponent!.comments}&rdquo;
                  </p>
                )}
              </div>
            )
          ) : submitted ? (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-warning">
              <Clock className="h-4 w-4" /> Awaiting grade release
            </p>
          ) : (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-textSecondary">
              <AlertCircle className="h-4 w-4" /> Not submitted yet
            </p>
          )}
        </div>
        {entry && (
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-textSecondary transition-transform', expanded && 'rotate-180')} />
        )}
      </button>
      {expanded && entry && (
        <div className="border-t border-border px-4 pb-4 sm:px-5 sm:pb-5">
          <ArtifactLinks component={component} record={entry.record} evalComponent={evalComponent} entryType={entry.type} />
        </div>
      )}
    </SurfaceCard>
  );
}

function ArtifactLinks({
  component,
  record,
  evalComponent,
  entryType,
}: {
  component: DomComponent;
  record: SubmissionRecord;
  evalComponent?: EvaluationComponent;
  entryType: 'solo' | 'group';
}) {
  const githubUrl = record.githubUrl || record.githubLink;
  const reportUrl = record.reportUrl || record.reportFile?.url;
  const pptUrl = record.pptUrl || record.presentationFile?.url;
  const released = !!evalComponent || !!record.isGradeReleased;

  return (
    <div className="pt-4 space-y-4">
      <p className="text-xs text-textSecondary">
        Submitted {formatDate(record.submittedAt || record.createdAt)} · {entryType === 'group' ? 'Group' : 'Solo'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {githubUrl && (
          <a
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-lg border border-border bg-surfaceAlt/40 px-3 py-2.5 text-sm font-medium text-text hover:border-primary/30 transition-[border-color]"
          >
            <Github className="h-4 w-4 text-primary" /> Repository
            <ArrowRight className="ml-auto h-3.5 w-3.5 text-textSecondary" />
          </a>
        )}
        {reportUrl && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openPDFModal(reportUrl, 'Project report')}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-2.5 text-sm font-medium hover:border-primary/30"
            >
              <Eye className="h-4 w-4" /> View PDF
            </button>
            <button
              type="button"
              onClick={() => downloadFile(reportUrl, `${component.key}-report.pdf`)}
              className="flex items-center justify-center rounded-lg border border-border px-3 py-2.5 hover:border-primary/30"
              aria-label="Download report"
            >
              <Download className="h-4 w-4" />
            </button>
          </div>
        )}
        {pptUrl && (
          <button
            type="button"
            onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)}
            className="flex items-center gap-2 rounded-lg border border-border bg-surfaceAlt/40 px-3 py-2.5 text-sm font-medium hover:border-primary/30"
          >
            <Presentation className="h-4 w-4 text-primary" /> Download slides
          </button>
        )}
      </div>
      {record.comments && (
        <div className="rounded-lg border border-border bg-surfaceAlt/40 p-3">
          <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" /> Your remarks
          </p>
          <p className="mt-1 text-sm italic text-textSecondary">&ldquo;{record.comments}&rdquo;</p>
        </div>
      )}
      {released && (evalComponent?.comments || record.facultyComments) && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
          <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" /> Faculty feedback
          </p>
          <p className="mt-1 text-sm italic text-textSecondary">
            &ldquo;{evalComponent?.comments || record.facultyComments}&rdquo;
          </p>
        </div>
      )}
    </div>
  );
}

function HistoryEntry({
  component,
  entry,
  evalComponent,
}: {
  component: DomComponent;
  entry: { type: 'solo' | 'group'; record: SubmissionRecord };
  evalComponent?: EvaluationComponent;
}) {
  return (
    <SurfaceCard static>
      <h4 className="font-heading text-sm font-semibold text-text">{component.name}</h4>
      <ArtifactLinks component={component} record={entry.record} evalComponent={evalComponent} entryType={entry.type} />
      {evalComponent && !evalComponent.absent && (
        <FinalGradeCard
          totalScore={evalComponent.conduct ?? 0}
          maxScore={evalComponent.conductedMarks ?? 100}
          isReleased
          className="mt-4"
        />
      )}
    </SurfaceCard>
  );
}
