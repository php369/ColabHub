import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText, Github, Award, Clock, CheckCircle, AlertCircle, ArrowRight, Presentation,
  MessageSquare, EyeOff, Eye, Download, ShieldCheck,
} from 'lucide-react';
import { TimelineStatus, TimelineStep } from './components/TimelineStatus';
import { FinalGradeCard } from '../../components/assessment/FinalGradeCard';
import { openPDFModal, downloadFile } from '../../utils/pdfUtils';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { RubricsViewer } from '../../components/RubricsViewer';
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
    components,
    evaluations,
    submissionByComponent,
    evaluationComponentByKey,
    loadingSubmissions,
  } = useStudentTrackData();

  const [showHistory, setShowHistory] = useState(false);

  if (initializing) {
    return <DashboardPageSkeleton />;
  }

  if (!activeEnrollment) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <EmptyState
          variant="empty"
          theme="amber"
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
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <EmptyState
          variant="not-yet-open"
          theme="amber"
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

  return (
    <div className="p-6 pb-8 pt-4">
      <div className="max-w-6xl mx-auto space-y-8">
        {enrollments.length > 1 && (
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {enrollments.map((e, idx) => (
              <button
                key={e._id}
                onClick={() => setSelectedEnrollmentId(e._id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors',
                  e._id === activeEnrollment._id
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                )}
              >
                Track {idx + 1}
              </button>
            ))}
          </div>
        )}

        <div className="text-center space-y-2">
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            My <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-500 to-orange-500">Assessments</span>
          </h1>
          <p className="text-slate-500 dark:text-slate-400">Your grading rubrics, released grades, and submission history.</p>
        </div>

        <RubricsViewer components={components} className="max-w-3xl mx-auto" />

        {!showHistory && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex justify-center">
            <div className="w-full max-w-4xl px-4">
              <TimelineStatus steps={timelineSteps} />
            </div>
          </motion.div>
        )}

        {!showHistory && (
          <div className="space-y-6">
            {primaryEvaluation && (
              <GlassCard className="p-6 md:p-8 text-center space-y-2 border-amber-100 dark:border-amber-500/20">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">Overall Result</h3>
                {primaryEvaluation.total !== undefined ? (
                  <div className="text-5xl font-black text-slate-900 dark:text-white">
                    {primaryEvaluation.total}
                    <span className="text-lg text-slate-400 font-bold">/100</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-2 text-slate-400 text-sm font-bold py-4">
                    <EyeOff className="w-4 h-4" /> Hidden by faculty until internal marks are released
                  </div>
                )}
                {primaryEvaluation.publishedAt && (
                  <p className="text-xs text-slate-400">Published {formatDate(primaryEvaluation.publishedAt)}</p>
                )}
                <FinalGradeCard totalScore={primaryEvaluation.total ?? 0} isReleased={primaryEvaluation.total !== undefined} className="mt-4" />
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
                  className="flex items-center gap-2 px-8 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-sm"
                >
                  <ArrowRight className="w-4 h-4 text-amber-500" /> View Submission History & Feedback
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
                className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors font-bold text-sm w-fit"
              >
                <ArrowRight className="w-4 h-4 rotate-180" /> Back to Overview
              </button>
              <div className="flex items-center gap-3 flex-1">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
                  <FileText className="w-5 h-5 text-amber-500" /> Submission History
                </h2>
                <div className="h-px w-full bg-slate-100 dark:bg-slate-800" />
              </div>
            </div>

            {!hasAnyHistory ? (
              <div className="py-12 text-center">
                <EmptyState
                  variant="empty"
                  theme="amber"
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
    <GlassCard className="p-6 space-y-3 border-amber-100/60 dark:border-amber-500/10">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {component.kind === 'external' ? (
            <Award className="w-5 h-5 text-amber-500 shrink-0" />
          ) : (
            <FileText className="w-5 h-5 text-amber-500 shrink-0" />
          )}
          <h3 className="font-bold text-slate-900 dark:text-white truncate">{component.name}</h3>
        </div>
        <Badge className="text-[10px] capitalize shrink-0">{component.kind}</Badge>
      </div>

      {released ? (
        evalComponent!.absent ? (
          <div className="space-y-1">
            <Badge className="bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400">Absent</Badge>
            {evalComponent!.absentReason && <p className="text-xs text-slate-500">{evalComponent!.absentReason}</p>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-slate-900 dark:text-white">{evalComponent!.conduct ?? '—'}</span>
              <span className="text-xs text-slate-400 font-bold">/ {evalComponent!.conductedMarks ?? '—'}</span>
              {evalComponent!.convert !== undefined && (
                <span className="text-xs text-slate-400 ml-1">
                  (weighted {evalComponent!.convert}/{evalComponent!.convertedWeight ?? '—'})
                </span>
              )}
            </div>
            {evalComponent!.comments && (
              <p className="text-xs text-slate-600 dark:text-slate-300 italic border-l-2 border-amber-200 dark:border-amber-800 pl-2">
                "{evalComponent!.comments}"
              </p>
            )}
          </div>
        )
      ) : submitted ? (
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-sm font-medium">
          <Clock className="w-4 h-4" /> Awaiting grade release
        </div>
      ) : (
        <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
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
      <div className="bg-amber-50/50 dark:bg-amber-500/5 p-6 border-b border-amber-100 dark:border-amber-500/10">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-xl font-bold mb-2 flex items-center gap-2 text-slate-900 dark:text-slate-100">
              {entry.type === 'group' ? <Award className="w-6 h-6 text-amber-500" /> : <FileText className="w-6 h-6 text-amber-500" />}
              {component.name}
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium border border-slate-200 dark:border-slate-700">
                <Clock className="w-3.5 h-3.5" /> Submitted:
                <span className="text-slate-900 dark:text-white font-bold ml-1">{formatDate(submittedAt)}</span>
              </span>
              <span className="bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-400 px-2 py-1 rounded-full text-xs font-semibold border border-amber-200 dark:border-amber-500/30">
                {entry.type === 'group' ? 'Group Submission' : 'Solo Submission'}
              </span>
            </div>
          </div>
          <div>
            {released ? (
              <div className="flex items-center gap-2 text-emerald-600 bg-emerald-50 px-3 py-2 rounded-full border border-emerald-100">
                <CheckCircle className="w-5 h-5" /> <span className="font-medium">Graded</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-600 bg-amber-50 dark:bg-amber-500/5 px-3 py-2 rounded-full border border-amber-100 dark:border-amber-500/10">
                <AlertCircle className="w-5 h-5" /> <span className="font-medium">Under Review</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-4 flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-500" /> Submitted Artifacts
          </h4>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {githubUrl && (
              <div className="group bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500/50 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-slate-900 group-hover:bg-amber-500 transition-colors" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-slate-800 dark:text-slate-200">GitHub Repo</h5>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Source Code</p>
                  </div>
                  <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded-lg group-hover:scale-110 transition-transform">
                    <Github className="w-5 h-5 text-slate-900 dark:text-white" />
                  </div>
                </div>
                <div className="pl-3">
                  <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-all">
                    View Repository <ArrowRight className="w-4 h-4 ml-2" />
                  </a>
                </div>
              </div>
            )}

            {reportUrl && (
              <div className="group bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 hover:border-red-400 dark:hover:border-red-500/50 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-red-500" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-slate-800 dark:text-slate-200">Project Report</h5>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">PDF Document</p>
                  </div>
                  <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-lg group-hover:scale-110 transition-transform">
                    <FileText className="w-5 h-5 text-red-600 dark:text-red-500" />
                  </div>
                </div>
                <div className="pl-3 grid grid-cols-2 gap-2">
                  <button onClick={() => openPDFModal(reportUrl, 'Project Report')} className="flex items-center justify-center py-2 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-semibold rounded-lg transition-colors">
                    <Eye className="w-3.5 h-3.5 mr-1" /> View
                  </button>
                  <button onClick={() => downloadFile(reportUrl, `${component.key}-report.pdf`)} className="flex items-center justify-center py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 text-sm font-medium rounded-lg transition-colors">
                    <Download className="w-3.5 h-3.5 mr-1" /> Download
                  </button>
                </div>
              </div>
            )}

            {pptUrl && (
              <div className="group bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 hover:border-orange-400 dark:hover:border-orange-500/50 hover:shadow-md transition-all relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-orange-500" />
                <div className="flex items-start justify-between mb-4 pl-3">
                  <div>
                    <h5 className="font-bold text-slate-800 dark:text-slate-200">Presentation</h5>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">Slides Deck</p>
                  </div>
                  <div className="p-2 bg-orange-50 dark:bg-orange-900/20 rounded-lg group-hover:scale-110 transition-transform">
                    <Presentation className="w-5 h-5 text-orange-600 dark:text-orange-500" />
                  </div>
                </div>
                <div className="pl-3">
                  <button onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)} className="flex items-center justify-center w-full py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 text-sm font-medium rounded-lg transition-colors">
                    <Download className="w-3.5 h-3.5 mr-1" /> Download
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {record.comments && (
          <div className="p-4 bg-violet-50/50 dark:bg-violet-500/5 rounded-2xl border border-violet-100 dark:border-violet-500/20">
            <h5 className="font-bold text-violet-700 dark:text-violet-400 mb-1.5 text-xs uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Your Remarks
            </h5>
            <p className="text-slate-700 dark:text-slate-300 text-sm italic">"{record.comments}"</p>
          </div>
        )}

        {(evalComponent?.comments || record.facultyComments) && (
          <div>
            <h4 className="text-lg font-semibold mb-3 text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-amber-500" /> Faculty Feedback
            </h4>
            <div className="p-4 bg-amber-50 dark:bg-amber-500/5 rounded-2xl border-l-4 border-amber-400">
              <p className="text-slate-700 dark:text-slate-300 text-sm italic">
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
