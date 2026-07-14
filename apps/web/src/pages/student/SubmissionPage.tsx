import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  FileText, Github, Presentation, CheckCircle, Loader, Users, ArrowRight, Shield,
  Info, RefreshCw, ExternalLink, Lock, Clock, Eye, Download, MessageSquare,
} from 'lucide-react';
import { validateGitHubURL, validatePDF, validatePPT, formatFileSize } from '../../utils/fileValidator';
import { api } from '../../utils/api';
import { toast } from 'sonner';
import { openPDFModal, downloadFile } from '../../utils/pdfUtils';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import { RubricsViewer } from '../../components/RubricsViewer';
import { DomComponent, TexTemplateFieldSpec } from '../../types/track';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { SubmissionRecord, EvaluationComponent, formatDate } from './shared';
import { SubmissionEmptyState } from './components/SubmissionEmptyState';
import { ContextInfoRow, Confetti, RepoChip, SubmissionProgress } from './components/SubmissionComponents';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { Skeleton } from '../../components/ui/skeleton';
import { cn } from '../../utils/cn';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';

interface ReportContextData {
  trackId: string;
  componentKey: string;
  componentName?: string;
  fields: TexTemplateFieldSpec[];
}

type ComponentStatus = 'submitted' | 'open' | 'closed' | 'upcoming';

export function SubmissionPage() {
  const {
    user,
    initializing,
    enrollments,
    selectedEnrollmentId,
    setSelectedEnrollmentId,
    activeEnrollment,
    track,
    trackId,
    components,
    group,
    isGroupMember,
    isLeader,
    submissionByComponent,
    evaluationComponentByKey,
    reload,
  } = useStudentTrackData();

  const { loading: loadingWindows, isOpen, findWindow } = useTrackWindows(trackId);

  const [selectedComponentKey, setSelectedComponentKey] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  // Raw multipart upload form (used when the track has no report template for this component)
  const [formData, setFormData] = useState({
    githubLink: '',
    reportFile: null as File | null,
    pptFile: null as File | null,
    presentationUrl: '',
    comments: '',
  });
  const [errors, setErrors] = useState({ githubLink: '', reportFile: '', pptFile: '' });
  const [submitting, setSubmitting] = useState(false);

  // LaTeX report pipeline (item 29)
  const [reportContext, setReportContext] = useState<ReportContextData | null>(null);
  const [reportContextLoading, setReportContextLoading] = useState(false);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [latexTop, setLatexTop] = useState({ githubLink: '', presentationUrl: '', comments: '' });

  // Reset the selected component whenever the active track changes (multi-track students)
  useEffect(() => {
    setSelectedComponentKey(null);
  }, [trackId]);

  // Default selection: first open+unsubmitted component, else the first component overall
  useEffect(() => {
    if (!components.length || selectedComponentKey) return;
    const openUnsubmitted = components.find(c => !submissionByComponent[c.key] && isOpen('submission', c.key));
    setSelectedComponentKey((openUnsubmitted || components[0]).key);
  }, [components, submissionByComponent, isOpen, selectedComponentKey]);

  // Reset per-component form state on selection change
  useEffect(() => {
    setFormData({ githubLink: '', reportFile: null, pptFile: null, presentationUrl: '', comments: '' });
    setErrors({ githubLink: '', reportFile: '', pptFile: '' });
    setFieldValues({});
    setLatexTop({ githubLink: '', presentationUrl: '', comments: '' });
    setReportContext(null);
  }, [selectedComponentKey]);

  const selectedComponent: DomComponent | null = components.find(c => c.key === selectedComponentKey) || null;
  const selectedEntry = selectedComponentKey ? submissionByComponent[selectedComponentKey] : undefined;
  const selectedWindow = selectedComponentKey ? findWindow('submission', selectedComponentKey) : undefined;
  const selectedWindowOpen = selectedComponentKey ? isOpen('submission', selectedComponentKey) : false;
  const selectedEvalComponent: EvaluationComponent | undefined = selectedComponentKey
    ? evaluationComponentByKey[selectedComponentKey]
    : undefined;
  const canSubmitForm = !isGroupMember || isLeader;

  const subjectParams = useCallback((): Record<string, string> | null => {
    if (!trackId || !selectedComponent) return null;
    const base: Record<string, string> = { trackId, componentKey: selectedComponent.key };
    if (isGroupMember && group) base.groupId = group._id;
    else if (user?.id) base.studentId = user.id;
    return base;
  }, [trackId, selectedComponent, isGroupMember, group, user?.id]);

  // Fetch the report context (LaTeX field spec) whenever the form would be shown.
  // REPORT_TEMPLATE_NOT_CONFIGURED (the normal case for most tracks today) simply
  // means "fall back to the raw-upload form" — not an error toast.
  useEffect(() => {
    const subject = subjectParams();
    const shouldFetch = !!subject && !selectedEntry && selectedWindowOpen && canSubmitForm;
    if (!shouldFetch) {
      setReportContext(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setReportContextLoading(true);
      try {
        const res: any = await api.get('/reports/context', subject as Record<string, string>);
        if (cancelled) return;
        setReportContext(res?.success ? res.data : null);
      } catch {
        if (!cancelled) setReportContext(null);
      } finally {
        if (!cancelled) setReportContextLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subjectParams, selectedEntry, selectedWindowOpen, canSubmitForm]);

  const componentStatus = (key: string): ComponentStatus => {
    if (submissionByComponent[key]) return 'submitted';
    if (isOpen('submission', key)) return 'open';
    return findWindow('submission', key) ? 'closed' : 'upcoming';
  };

  // --- Raw upload form handlers -------------------------------------------------

  const validateForm = (): boolean => {
    const newErrors = { githubLink: '', reportFile: '', pptFile: '' };
    const githubValidation = validateGitHubURL(formData.githubLink);
    if (!githubValidation.valid) newErrors.githubLink = githubValidation.error || '';

    if (!formData.reportFile) {
      newErrors.reportFile = 'Report PDF is required';
    } else {
      const pdfValidation = validatePDF(formData.reportFile);
      if (!pdfValidation.valid) newErrors.reportFile = pdfValidation.error || '';
    }

    if (formData.pptFile) {
      const pptValidation = validatePPT(formData.pptFile);
      if (!pptValidation.valid) newErrors.pptFile = pptValidation.error || '';
    }
    if (formData.pptFile && formData.presentationUrl.trim()) {
      newErrors.pptFile = 'Provide either a presentation file or a link, not both';
    }

    setErrors(newErrors);
    return !Object.values(newErrors).some(Boolean);
  };

  const handleFileChange = (type: 'report' | 'ppt', file: File | null) => {
    if (type === 'report') {
      setFormData(prev => ({ ...prev, reportFile: file }));
      if (file) {
        const validation = validatePDF(file);
        setErrors(prev => ({ ...prev, reportFile: validation.error || '' }));
      }
    } else {
      setFormData(prev => ({ ...prev, pptFile: file }));
      if (file) {
        const validation = validatePPT(file);
        setErrors(prev => ({ ...prev, pptFile: validation.error || '' }));
      }
    }
  };

  const getProgressStep = () => {
    const hasGithub = validateGitHubURL(formData.githubLink).valid;
    const hasReport = !!formData.reportFile;
    if (hasGithub && hasReport) return 2;
    if (hasGithub) return 1;
    return 0;
  };

  const handleRawSubmit = async () => {
    if (!selectedComponent || !trackId) return;
    if (!validateForm()) {
      toast.error('Please fix all errors before submitting');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('componentKey', selectedComponent.key);
      fd.append('githubUrl', formData.githubLink);
      if (formData.comments.trim()) fd.append('comments', formData.comments.trim());
      if (formData.presentationUrl.trim()) fd.append('presentationUrl', formData.presentationUrl.trim());
      if (formData.reportFile) fd.append('reportFile', formData.reportFile);
      if (formData.pptFile) fd.append('presentationFile', formData.pptFile);

      if (isGroupMember && group) {
        fd.append('groupId', group._id);
        await api.post('/group-submissions', fd);
      } else {
        fd.append('studentId', user?.id || '');
        fd.append('trackId', trackId);
        await api.post('/submissions', fd);
      }

      toast.success('Submission received');
      setJustSubmitted(true);
      setTimeout(() => setJustSubmitted(false), 4000);
      await reload();
    } catch (error: any) {
      toast.error(error?.message || 'Failed to submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- LaTeX report pipeline handlers --------------------------------------------

  const previewReport = async () => {
    const subject = subjectParams();
    if (!subject) return;
    setSubmitting(true);
    try {
      const response = await api.post('/reports/preview', { ...subject, fieldValues });
      if (response.success && response.data instanceof Response) {
        const blob = await (response.data as Response).blob();
        window.open(URL.createObjectURL(blob), '_blank');
      } else {
        toast.error('Failed to generate preview');
      }
    } catch (error: any) {
      toast.error(error?.message || 'Failed to generate preview');
    } finally {
      setSubmitting(false);
    }
  };

  const submitReport = async () => {
    const subject = subjectParams();
    if (!subject) return;
    const githubValidation = validateGitHubURL(latexTop.githubLink);
    if (!githubValidation.valid) {
      toast.error(githubValidation.error || 'A valid GitHub URL is required');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.post('/reports/submit', {
        ...subject,
        githubUrl: latexTop.githubLink,
        presentationUrl: latexTop.presentationUrl.trim() || undefined,
        comments: latexTop.comments.trim() || undefined,
        fieldValues,
      });
      if (response.success) {
        toast.success('Report submitted successfully');
        setJustSubmitted(true);
        setTimeout(() => setJustSubmitted(false), 4000);
        await reload();
      }
    } catch (error: any) {
      toast.error(error?.message || 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Render ---------------------------------------------------------------------

  if (initializing || loadingWindows) {
    return (
      <div className="flex-1 flex flex-col p-6 md:p-8 space-y-8 animate-in fade-in duration-500 max-w-7xl mx-auto w-full">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-4">
            <Skeleton className="h-4 w-24 bg-violet-200/50 dark:bg-violet-900/20" />
            <Skeleton className="h-12 w-80 md:w-[450px] rounded-2xl" />
            <Skeleton className="h-4 w-64 md:w-[500px]" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Skeleton className="h-[400px] rounded-[2.5rem] border border-slate-100 dark:border-slate-800" />
          <Skeleton className="h-[400px] rounded-[2.5rem] border border-slate-100 dark:border-slate-800" />
        </div>
      </div>
    );
  }

  if (!activeEnrollment) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[calc(100vh-10rem)] p-6">
        <SubmissionEmptyState
          title="No Active Track"
          description="You don't have an active enrollment this term."
          subDescription="Once you're enrolled in a track for the current term, the submission portal will unlock here."
        />
      </div>
    );
  }

  if (!activeEnrollment.projectId) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[calc(100vh-10rem)] p-6">
        <SubmissionEmptyState
          title="Application Required"
          description="You need an approved project assignment before you can access the submission portal."
          subDescription="Please complete your application and wait for coordinator approval."
        />
      </div>
    );
  }

  if (components.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[calc(100vh-10rem)] p-6">
        <SubmissionEmptyState
          title="Submission Portal"
          description="Your track's assessment components haven't been configured yet."
          subDescription="Check back once your coordinator finalizes the term's assessment structure."
        />
      </div>
    );
  }

  return (
    <div className="w-full px-6 md:px-8 pt-10 pb-10 mx-auto max-w-7xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <Confetti isActive={justSubmitted} />

      {enrollments.length > 1 && (
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {enrollments.map((e, idx) => (
            <button
              key={e._id}
              onClick={() => setSelectedEnrollmentId(e._id)}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors',
                e._id === activeEnrollment._id
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              )}
            >
              Track {idx + 1}
            </button>
          ))}
        </div>
      )}

      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 text-violet-600 dark:text-violet-400 font-bold uppercase text-xs tracking-widest">
          <Shield className="w-4 h-4" /> Submission Portal
        </div>
        <h1 className="text-4xl md:text-5xl font-black text-slate-900 dark:text-white tracking-tight">
          Project <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-600 to-indigo-600">Submissions</span>
        </h1>
        <ContextInfoRow group={group} isLeader={isLeader} />
      </div>

      <RubricsViewer components={components} defaultOpenKey={selectedComponentKey || undefined} className="max-w-3xl mx-auto" />

      <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-8 items-start">
        {/* Component rail */}
        <div className="space-y-2 lg:sticky lg:top-6">
          {components.map(c => {
            const status = componentStatus(c.key);
            const selected = c.key === selectedComponentKey;
            return (
              <button
                key={c.key}
                onClick={() => setSelectedComponentKey(c.key)}
                className={cn(
                  'w-full text-left p-4 rounded-2xl border transition-all',
                  selected
                    ? 'border-violet-400 dark:border-violet-500 bg-violet-50 dark:bg-violet-500/10 shadow-md'
                    : 'border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 hover:border-violet-200 dark:hover:border-violet-500/30'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{c.name}</span>
                  <StatusPill status={status} />
                </div>
                <span className="mt-1 inline-block text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                  {c.kind}
                </span>
              </button>
            );
          })}
        </div>

        {/* Main panel */}
        <div>
          {!selectedComponent ? null : selectedEntry ? (
            <SubmissionDossier
              component={selectedComponent}
              record={selectedEntry.record}
              evalComponent={selectedEvalComponent}
            />
          ) : !canSubmitForm ? (
            <GlassCard className="p-10 text-center space-y-3 border-slate-100 dark:border-slate-800">
              <Users className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Group Leader Submission</h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto">
                Only your group leader can submit {selectedComponent.name}. Coordinate with them before the window closes.
              </p>
            </GlassCard>
          ) : !selectedWindowOpen ? (
            <GlassCard className="p-10 text-center space-y-3 border-slate-100 dark:border-slate-800">
              <Lock className="w-10 h-10 mx-auto text-slate-300" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {selectedWindow ? 'Submission Window Closed' : 'Submission Not Yet Open'}
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto">
                {selectedWindow
                  ? `The submission window for ${selectedComponent.name} has ended.`
                  : `The coordinator hasn't scheduled a submission window for ${selectedComponent.name} yet.`}
              </p>
            </GlassCard>
          ) : reportContextLoading ? (
            <GlassCard className="p-10 space-y-4 border-slate-100 dark:border-slate-800">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </GlassCard>
          ) : reportContext ? (
            <LatexReportForm
              component={selectedComponent}
              fields={reportContext.fields}
              fieldValues={fieldValues}
              setFieldValues={setFieldValues}
              top={latexTop}
              setTop={setLatexTop}
              submitting={submitting}
              onPreview={previewReport}
              onSubmit={submitReport}
            />
          ) : (
            <RawUploadForm
              component={selectedComponent}
              formData={formData}
              setFormData={setFormData}
              errors={errors}
              onFileChange={handleFileChange}
              progressStep={getProgressStep()}
              submitting={submitting}
              onSubmit={handleRawSubmit}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// --- Sub-components ----------------------------------------------------------------

function StatusPill({ status }: { status: ComponentStatus }) {
  const map: Record<ComponentStatus, { label: string; cls: string }> = {
    submitted: { label: 'Submitted', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400' },
    open: { label: 'Open', cls: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-400' },
    closed: { label: 'Closed', cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' },
    upcoming: { label: 'Not Open', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400' },
  };
  const s = map[status];
  return <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shrink-0', s.cls)}>{s.label}</span>;
}

interface RawFormData {
  githubLink: string;
  reportFile: File | null;
  pptFile: File | null;
  presentationUrl: string;
  comments: string;
}

function RawUploadForm({
  component, formData, setFormData, errors, onFileChange, progressStep, submitting, onSubmit,
}: {
  component: DomComponent;
  formData: RawFormData;
  setFormData: React.Dispatch<React.SetStateAction<RawFormData>>;
  errors: { githubLink: string; reportFile: string; pptFile: string };
  onFileChange: (type: 'report' | 'ppt', file: File | null) => void;
  progressStep: number;
  submitting: boolean;
  onSubmit: () => void;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">{component.name}</h2>
        <p className="text-sm text-slate-500">Upload your deliverables below.</p>
      </div>

      <SubmissionProgress currentStep={progressStep} />

      <GlassCard className="p-8 md:p-10 border-violet-100/50 dark:border-violet-500/20 shadow-2xl shadow-violet-500/5">
        <div className="space-y-8">
          <div className="space-y-2">
            <Label className="text-slate-900 dark:text-white font-black text-xs uppercase tracking-widest pl-1">
              GitHub Repository Link *
            </Label>
            <div className="relative group">
              <div className="absolute left-3 top-2.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-500 group-focus-within:text-violet-600 transition-colors">
                <Github className="w-4 h-4" />
              </div>
              <Input
                type="url"
                value={formData.githubLink}
                onChange={e => setFormData(prev => ({ ...prev, githubLink: e.target.value }))}
                placeholder="https://github.com/username/repository"
                className={cn(
                  'pl-12 h-12 border-slate-200 dark:border-slate-800 focus-visible:ring-violet-500 focus-visible:border-violet-500 rounded-xl bg-slate-50/50 dark:bg-slate-900/50',
                  errors.githubLink && 'border-red-500'
                )}
              />
              <RepoChip url={formData.githubLink} />
            </div>
            {errors.githubLink && <p className="text-red-500 text-[10px] font-bold uppercase mt-1 ml-1">{errors.githubLink}</p>}
          </div>

          <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-slate-900 dark:text-white font-black text-xs uppercase tracking-widest pl-1">Report PDF *</Label>
              <FileDropZone
                accept=".pdf"
                file={formData.reportFile}
                error={errors.reportFile}
                icon={<FileText className="w-6 h-6" />}
                placeholder="Upload Report"
                onChange={file => onFileChange('report', file)}
              />
              {errors.reportFile && <p className="text-red-500 text-[10px] font-bold uppercase mt-1 ml-1">{errors.reportFile}</p>}
            </div>

            <div className="space-y-2">
              <Label className="text-slate-900 dark:text-white font-black text-xs uppercase tracking-widest pl-1">Presentation (optional)</Label>
              <FileDropZone
                accept=".ppt,.pptx"
                file={formData.pptFile}
                error={errors.pptFile}
                icon={<Presentation className="w-6 h-6" />}
                placeholder="Upload PPT"
                onChange={file => onFileChange('ppt', file)}
              />
              {errors.pptFile && <p className="text-red-500 text-[10px] font-bold uppercase mt-1 ml-1">{errors.pptFile}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-slate-900 dark:text-white font-black text-xs uppercase tracking-widest pl-1">
              Or Presentation Link (optional)
            </Label>
            <Input
              type="url"
              value={formData.presentationUrl}
              onChange={e => setFormData(prev => ({ ...prev, presentationUrl: e.target.value }))}
              placeholder="https://docs.google.com/presentation/..."
              className="h-12 border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-900/50"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-slate-900 dark:text-white font-black text-xs uppercase tracking-widest pl-1 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Remarks (optional)
            </Label>
            <Textarea
              value={formData.comments}
              onChange={e => setFormData(prev => ({ ...prev, comments: e.target.value }))}
              placeholder="Anything you'd like your faculty to know about this submission..."
              maxLength={1000}
              className="min-h-[100px] border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-900/50"
            />
          </div>

          <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/20 rounded-2xl flex gap-3">
            <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800 dark:text-amber-400 font-medium leading-relaxed">
              <span className="font-bold">Important:</span> Once submitted, your work is final for this component. Verify all links and files before proceeding.
            </p>
          </div>

          <Button
            onClick={onSubmit}
            disabled={submitting || progressStep < 2}
            className={cn(
              'w-full h-14 rounded-2xl shadow-xl text-lg font-black tracking-tight transition-all relative overflow-hidden group',
              submitting || progressStep < 2
                ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-600 shadow-none border border-slate-200 dark:border-slate-800'
                : 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:scale-[1.02] active:scale-[0.98] shadow-violet-600/30'
            )}
          >
            {submitting ? (
              <div className="flex items-center justify-center gap-3">
                <Loader className="w-5 h-5 animate-spin" /> <span>Processing Submission...</span>
              </div>
            ) : progressStep < 2 ? (
              <span>Complete required fields</span>
            ) : (
              <div className="flex items-center justify-center gap-3">
                <span>Submit for Evaluation</span> <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </div>
            )}
          </Button>
        </div>
      </GlassCard>
    </motion.div>
  );
}

function FileDropZone({
  accept, file, error, icon, placeholder, onChange,
}: {
  accept: string;
  file: File | null;
  error?: string;
  icon: React.ReactNode;
  placeholder: string;
  onChange: (file: File | null) => void;
}) {
  return (
    <div
      className={cn(
        'relative border-2 border-dashed rounded-2xl p-6 transition-all group flex flex-col items-center justify-center text-center cursor-pointer overflow-hidden',
        file
          ? 'border-violet-500 bg-violet-50/50 dark:bg-violet-500/10'
          : 'border-slate-200 dark:border-slate-800 hover:border-violet-400 hover:bg-slate-50 dark:hover:bg-slate-900/50',
        error && 'border-red-500 bg-red-50 dark:bg-red-500/10'
      )}
    >
      <input
        type="file"
        accept={accept}
        onChange={e => onChange(e.target.files?.[0] || null)}
        className="absolute inset-0 opacity-0 cursor-pointer z-30"
      />
      {file && (
        <div className="absolute inset-0 bg-white/90 dark:bg-slate-900/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-violet-600 font-bold text-xs uppercase tracking-wider">
            <RefreshCw className="w-4 h-4" /> <span>Replace File</span>
          </div>
        </div>
      )}
      <div
        className={cn(
          'w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-sm transition-transform group-hover:scale-110 relative z-10',
          file ? 'bg-violet-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
        )}
      >
        {file ? <CheckCircle className="w-6 h-6" /> : icon}
      </div>
      {file ? (
        <div className="space-y-1 relative z-10">
          <p className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[150px]">{file.name}</p>
          <p className="text-[10px] font-bold text-violet-600 dark:text-violet-400">{formatFileSize(file.size)}</p>
        </div>
      ) : (
        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider relative z-10">{placeholder}</p>
      )}
    </div>
  );
}

function LatexReportForm({
  component, fields, fieldValues, setFieldValues, top, setTop, submitting, onPreview, onSubmit,
}: {
  component: DomComponent;
  fields: TexTemplateFieldSpec[];
  fieldValues: Record<string, string>;
  setFieldValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  top: { githubLink: string; presentationUrl: string; comments: string };
  setTop: React.Dispatch<React.SetStateAction<{ githubLink: string; presentationUrl: string; comments: string }>>;
  submitting: boolean;
  onPreview: () => void;
  onSubmit: () => void;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">{component.name}</h2>
        <p className="text-sm text-slate-500">Fill in the fields below — a compiled report PDF is generated on submit.</p>
      </div>

      <GlassCard className="p-8 md:p-10 border-violet-100/50 dark:border-violet-500/20 shadow-2xl shadow-violet-500/5 space-y-6">
        <div className="space-y-2">
          <Label className="font-black text-xs uppercase tracking-widest pl-1">GitHub Repository Link *</Label>
          <Input
            type="url"
            value={top.githubLink}
            onChange={e => setTop(prev => ({ ...prev, githubLink: e.target.value }))}
            placeholder="https://github.com/username/repository"
            className="h-12 rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label className="font-black text-xs uppercase tracking-widest pl-1">Presentation Link (optional)</Label>
          <Input
            type="url"
            value={top.presentationUrl}
            onChange={e => setTop(prev => ({ ...prev, presentationUrl: e.target.value }))}
            placeholder="https://docs.google.com/presentation/..."
            className="h-12 rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label className="font-black text-xs uppercase tracking-widest pl-1 flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5" /> Remarks (optional)
          </Label>
          <Textarea
            value={top.comments}
            onChange={e => setTop(prev => ({ ...prev, comments: e.target.value }))}
            maxLength={1000}
            className="min-h-[80px] rounded-xl"
          />
        </div>

        <div className="h-px bg-slate-100 dark:bg-slate-800" />

        {fields.map(field => (
          <div key={field.key} className="space-y-1.5">
            <Label className="flex justify-between">
              <span>
                {field.label}
                {field.required && <span className="text-red-500"> *</span>}
              </span>
              {field.maxChars && (
                <span className="text-xs text-slate-400">
                  {(fieldValues[field.key] || '').length}/{field.maxChars}
                </span>
              )}
            </Label>
            <Textarea
              value={fieldValues[field.key] || ''}
              onChange={e => setFieldValues(prev => ({ ...prev, [field.key]: e.target.value }))}
              maxLength={field.maxChars}
              className="min-h-[120px] rounded-xl"
            />
            {field.minChars !== undefined &&
              (fieldValues[field.key]?.length || 0) > 0 &&
              (fieldValues[field.key]?.length || 0) < field.minChars && (
                <p className="text-xs text-amber-600">At least {field.minChars} characters required</p>
              )}
          </div>
        ))}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Button variant="outline" onClick={onPreview} disabled={submitting} className="flex-1 h-12 rounded-xl">
            Preview PDF
          </Button>
          <Button
            onClick={onSubmit}
            disabled={submitting}
            className="flex-1 h-12 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold"
          >
            {submitting ? (
              <div className="flex items-center justify-center gap-2">
                <Loader className="w-4 h-4 animate-spin" /> Submitting...
              </div>
            ) : (
              'Submit Report'
            )}
          </Button>
        </div>
      </GlassCard>
    </motion.div>
  );
}

function SubmissionDossier({
  component, record, evalComponent,
}: {
  component: DomComponent;
  record: SubmissionRecord;
  evalComponent?: EvaluationComponent;
}) {
  const githubUrl = record.githubUrl || record.githubLink;
  const reportUrl = record.reportUrl || record.reportFile?.url;
  const reportTexUrl = record.reportTexUrl;
  const pptUrl = record.pptUrl || record.presentationFile?.url;
  const presentationUrl = record.presentationUrl;
  const submittedAt = record.submittedAt || record.createdAt;
  const gradeReleased = !!evalComponent || !!record.isGradeReleased;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white">{component.name}</h2>
          <p className="text-sm text-slate-500">Submitted {formatDate(submittedAt)}</p>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-500 rounded-lg flex items-center justify-center text-white">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Status</p>
            <p className="text-sm font-black text-slate-900 dark:text-white leading-none">Received</p>
          </div>
        </div>
      </div>

      <GlassCard className="p-6 md:p-8 border-violet-100 dark:border-violet-500/20 space-y-4">
        {githubUrl && (
          <div className="p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center shadow-sm border border-slate-100 dark:border-slate-800 shrink-0">
                <Github className="w-5 h-5 text-slate-900 dark:text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Source Code</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{githubUrl}</p>
              </div>
            </div>
            <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="p-2.5 bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 hover:text-violet-600 transition-colors shrink-0">
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}

        {reportUrl && (
          <div className="p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center shadow-sm border border-slate-100 dark:border-slate-800 shrink-0">
                <FileText className="w-5 h-5 text-violet-600" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Project Report</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">PDF Document</p>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button size="sm" variant="outline" onClick={() => openPDFModal(reportUrl, 'Project Report')}>
                <Eye className="w-3.5 h-3.5 mr-1.5" /> View
              </Button>
              <Button size="sm" variant="outline" onClick={() => downloadFile(reportUrl, `${component.key}-report.pdf`)}>
                <Download className="w-3.5 h-3.5 mr-1.5" /> Download
              </Button>
            </div>
          </div>
        )}

        {reportTexUrl && (
          <a
            href={reportTexUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline pl-1"
          >
            <FileText className="w-3.5 h-3.5" /> View LaTeX source (.tex) <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
        )}

        {(pptUrl || presentationUrl) && (
          <div className="p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-white dark:bg-slate-900 rounded-xl flex items-center justify-center shadow-sm border border-slate-100 dark:border-slate-800 shrink-0">
                <Presentation className="w-5 h-5 text-orange-500" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Presentation</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{pptUrl ? 'Slide Deck' : presentationUrl}</p>
              </div>
            </div>
            {pptUrl ? (
              <Button size="sm" variant="outline" onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)} className="shrink-0">
                Download
              </Button>
            ) : (
              <a href={presentationUrl} target="_blank" rel="noopener noreferrer" className="p-2.5 bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800 hover:text-violet-600 transition-colors shrink-0">
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        )}

        {record.comments && (
          <div className="p-5 bg-violet-50/50 dark:bg-violet-500/5 rounded-2xl border border-violet-100 dark:border-violet-500/20">
            <p className="text-xs font-bold text-violet-700 dark:text-violet-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Your Remarks
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-300 italic">"{record.comments}"</p>
          </div>
        )}
      </GlassCard>

      <GlassCard className="p-6 md:p-8 border-violet-100 dark:border-violet-500/20">
        <h4 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider mb-4">Grade</h4>
        {!gradeReleased ? (
          <div className="flex items-center gap-3 text-slate-500">
            <Clock className="w-5 h-5" />
            <span className="text-sm font-medium">Pending release by your faculty</span>
          </div>
        ) : evalComponent?.absent ? (
          <div className="space-y-1">
            <Badge className="bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400">Absent</Badge>
            {evalComponent.absentReason && <p className="text-sm text-slate-500 mt-2">{evalComponent.absentReason}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 dark:text-white">
                {evalComponent?.conduct ?? record.facultyGrade ?? '—'}
              </span>
              <span className="text-sm text-slate-400 font-bold">
                / {evalComponent?.conductedMarks ?? 100}
              </span>
            </div>
            {(evalComponent?.comments || record.facultyComments) && (
              <p className="text-sm text-slate-600 dark:text-slate-300 italic border-l-2 border-violet-200 dark:border-violet-800 pl-3">
                "{evalComponent?.comments || record.facultyComments}"
              </p>
            )}
          </div>
        )}
      </GlassCard>
    </motion.div>
  );
}
