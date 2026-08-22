import { useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  FileText, Github, Presentation, CheckCircle, Loader, Users, ArrowRight, Shield,
  Info, RefreshCw, ExternalLink, Lock, Clock, Eye, Download, MessageSquare, FileUp, RotateCw,
} from 'lucide-react';
import { validateGitHubURL, validatePDF, validatePPT, formatFileSize } from '../../utils/fileValidator';
import { api } from '../../utils/api';
import { toast } from 'sonner';
import { openPDFModal, downloadFile } from '../../utils/pdfUtils';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import { RubricsViewer } from '../../components/RubricsViewer';
import { DomComponent } from '../../types/track';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { SubmissionRecord, EvaluationComponent, formatDate } from './shared';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { ContextInfoRow, RepoChip, SubmissionProgress } from './components/SubmissionComponents';
import { useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { Skeleton } from '../../components/ui/skeleton';
import { cn } from '../../utils/cn';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';

type ComponentStatus = 'submitted' | 'open' | 'closed' | 'upcoming';

export function SubmissionPage() {
  const navigate = useNavigate();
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
    isError,
    refetch,
  } = useStudentTrackData();

  const { loading: loadingWindows, isOpen, findWindow } = useTrackWindows(trackId);

  const [selectedComponentKey, setSelectedComponentKey] = useState<string | null>(null);

  // Raw multipart upload form (used when the track has no report template for this component)
  const [formData, setFormData] = useState({
    githubLink: '',
    reportFile: null as File | null,
    pptFile: null as File | null,
    presentationUrl: '',
    comments: '',
  });
  const [errors, setErrors] = useState({ githubLink: '', reportFile: '', pptFile: '' });
  // P9A.6: raw multipart submit converted to useMutation (was a bare api.post
  // in a hand-rolled try/finally). Kept as two mutations (solo vs group) so
  // the submit button's spinner reads one clear `.isPending`, not a branch.
  const submitSolo = useApiMutation<unknown, FormData>((fd) => api.post('/submissions', fd));
  const submitGroup = useApiMutation<unknown, FormData>((fd) => api.post('/group-submissions', fd));
  const submitting = submitSolo.isPending || submitGroup.isPending;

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
  }, [selectedComponentKey]);

  const selectedComponent: DomComponent | null = components.find(c => c.key === selectedComponentKey) || null;
  const selectedEntry = selectedComponentKey ? submissionByComponent[selectedComponentKey] : undefined;
  const selectedWindow = selectedComponentKey ? findWindow('submission', selectedComponentKey) : undefined;
  const selectedWindowOpen = selectedComponentKey ? isOpen('submission', selectedComponentKey) : false;
  const selectedEvalComponent: EvaluationComponent | undefined = selectedComponentKey
    ? evaluationComponentByKey[selectedComponentKey]
    : undefined;
  const canSubmitForm = !isGroupMember || isLeader;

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

  const handleRawSubmit = () => {
    if (!selectedComponent || !trackId) return;
    if (!validateForm()) {
      toast.error('Please fix all errors before submitting');
      return;
    }

    const fd = new FormData();
    fd.append('componentKey', selectedComponent.key);
    fd.append('githubUrl', formData.githubLink);
    if (formData.comments.trim()) fd.append('comments', formData.comments.trim());
    if (formData.presentationUrl.trim()) fd.append('presentationUrl', formData.presentationUrl.trim());
    if (formData.reportFile) fd.append('reportFile', formData.reportFile);
    if (formData.pptFile) fd.append('presentationFile', formData.pptFile);

    const onSuccess = {
      onSuccess: () => {
        toast.success('Submission received', { duration: 1500 });
        reload();
      },
    };

    if (isGroupMember && group) {
      fd.append('groupId', group._id);
      submitGroup.mutate(fd, onSuccess);
    } else {
      fd.append('studentId', user?.id || '');
      fd.append('trackId', trackId);
      submitSolo.mutate(fd, onSuccess);
    }
  };

  // --- Render ---------------------------------------------------------------------

  if (initializing || loadingWindows) {
    return (
      <div className="space-y-8 animate-in fade-in duration-500">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-4">
            <Skeleton className="h-4 w-24 bg-primary/20" />
            <Skeleton className="h-12 w-80 md:w-[450px] rounded-lg" />
            <Skeleton className="h-4 w-64 md:w-[500px]" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Skeleton className="h-[400px] rounded-lg border border-border" />
          <Skeleton className="h-[400px] rounded-lg border border-border" />
        </div>
      </div>
    );
  }

  // A failed fetch is a distinct state from "nothing submitted yet" (VD2) —
  // checked before the enrollment/component checks below so a network/server
  // failure never gets misread as "not enrolled."
  if (isError) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="error"
          title="Couldn't load your submissions"
          description="Something went wrong while fetching your submission data."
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
          size="lg"
          icon={FileUp}
          subtitle="Submissions"
          title="No active enrolment"
          description="You don't have an active enrolment this term."
          subDescription="Once you're enrolled in a track, the submission portal will unlock here."
        />
      </div>
    );
  }

  if (!activeEnrollment.projectId) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <EmptyState
          variant="not-yet-open"
          theme="indigo"
          size="lg"
          icon={FileUp}
          subtitle="Submissions"
          title="Complete your application first"
          description="You need an approved project assignment before you can submit work."
          subDescription="Finish your application and wait for faculty approval — then submissions will unlock here."
          action={
            <Button variant="primary" onClick={() => navigate('/dashboard/application')}>
              Go to Application
            </Button>
          }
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
          size="lg"
          icon={FileUp}
          subtitle="Student Portal"
          title="Submission Portal"
          description="Your track's assessment components haven't been configured yet."
          subDescription="Check back once your coordinator finalizes the term's assessment structure."
        />
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Submissions"
        icon={<Shield className="w-6 h-6" />}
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
        <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
        <div className="text-center -mt-4">
          <ContextInfoRow group={group} isLeader={isLeader} />
        </div>

        <RubricsViewer components={components} className="max-w-3xl mx-auto" />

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
                    ? 'border-primary bg-primary/10 shadow-md'
                    : 'border-border bg-surface/60 hover:border-primary/30'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-text truncate">{c.name}</span>
                  <StatusPill status={status} />
                </div>
                <span className="mt-1 inline-block text-[10px] uppercase tracking-wider text-muted-foreground font-bold">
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
            <GlassCard className="p-10 text-center space-y-3 border-border">
              <Users className="w-10 h-10 mx-auto text-muted-foreground" />
              <h3 className="text-lg font-semibold text-text">Group Leader Submission</h3>
              <p className="text-sm text-textSecondary max-w-sm mx-auto">
                Only your group leader can submit {selectedComponent.name}. Coordinate with them before the window closes.
              </p>
            </GlassCard>
          ) : !selectedWindowOpen ? (
            <GlassCard className="p-10 text-center space-y-3 border-border">
              <Lock className="w-10 h-10 mx-auto text-muted-foreground" />
              <h3 className="text-lg font-semibold text-text">
                {selectedWindow ? 'Submission Window Closed' : 'Submission Not Yet Open'}
              </h3>
              <p className="text-sm text-textSecondary max-w-sm mx-auto">
                {selectedWindow
                  ? `The submission window for ${selectedComponent.name} has ended.`
                  : `The coordinator hasn't scheduled a submission window for ${selectedComponent.name} yet.`}
              </p>
            </GlassCard>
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
      </div>
    </>
  );
}

// --- Sub-components ----------------------------------------------------------------

function StatusPill({ status }: { status: ComponentStatus }) {
  const map: Record<ComponentStatus, { label: string; cls: string }> = {
    submitted: { label: 'Submitted', cls: 'bg-success/10 text-success' },
    open: { label: 'Open', cls: 'bg-primary/10 text-primary' },
    closed: { label: 'Closed', cls: 'bg-surfaceAlt text-muted-foreground' },
    upcoming: { label: 'Not Open', cls: 'bg-warning/10 text-warning' },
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
        <h2 className="text-lg font-semibold text-text">{component.name}</h2>
        <p className="text-sm text-textSecondary">Upload your deliverables below.</p>
      </div>

      <SubmissionProgress currentStep={progressStep} />

      <GlassCard className="p-8 md:p-10 border-primary/15 shadow-2xl shadow-primary/5">
        <div className="space-y-8">
          <div className="space-y-2">
            <Label className="text-text font-black text-xs uppercase tracking-widest pl-1">
              GitHub Repository Link *
            </Label>
            <div className="relative group">
              <div className="absolute left-3 top-2.5 p-1 bg-surfaceAlt rounded-lg text-textSecondary group-focus-within:text-primary transition-colors">
                <Github className="w-4 h-4" />
              </div>
              <Input
                type="url"
                value={formData.githubLink}
                onChange={e => setFormData(prev => ({ ...prev, githubLink: e.target.value }))}
                placeholder="https://github.com/username/repository"
                className={cn(
                  'pl-12 h-12 border-border focus-visible:ring-primary/40 focus-visible:border-primary rounded-xl bg-surfaceAlt',
                  errors.githubLink && 'border-error'
                )}
              />
              <RepoChip url={formData.githubLink} />
            </div>
            {errors.githubLink && <p className="text-error text-[10px] font-bold uppercase mt-1 ml-1">{errors.githubLink}</p>}
          </div>

          <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-text font-black text-xs uppercase tracking-widest pl-1">Report PDF *</Label>
              <FileDropZone
                accept=".pdf"
                file={formData.reportFile}
                error={errors.reportFile}
                icon={<FileText className="w-6 h-6" />}
                placeholder="Upload Report"
                onChange={file => onFileChange('report', file)}
              />
              {errors.reportFile && <p className="text-error text-[10px] font-bold uppercase mt-1 ml-1">{errors.reportFile}</p>}
            </div>

            <div className="space-y-2">
              <Label className="text-text font-black text-xs uppercase tracking-widest pl-1">Presentation (optional)</Label>
              <FileDropZone
                accept=".ppt,.pptx"
                file={formData.pptFile}
                error={errors.pptFile}
                icon={<Presentation className="w-6 h-6" />}
                placeholder="Upload PPT"
                onChange={file => onFileChange('ppt', file)}
              />
              {errors.pptFile && <p className="text-error text-[10px] font-bold uppercase mt-1 ml-1">{errors.pptFile}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-text font-black text-xs uppercase tracking-widest pl-1">
              Or Presentation Link (optional)
            </Label>
            <Input
              type="url"
              value={formData.presentationUrl}
              onChange={e => setFormData(prev => ({ ...prev, presentationUrl: e.target.value }))}
              placeholder="https://docs.google.com/presentation/..."
              className="h-12 border-border rounded-xl bg-surfaceAlt"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-text font-black text-xs uppercase tracking-widest pl-1 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Remarks (optional)
            </Label>
            <Textarea
              value={formData.comments}
              onChange={e => setFormData(prev => ({ ...prev, comments: e.target.value }))}
              placeholder="Anything you'd like your faculty to know about this submission..."
              maxLength={1000}
              className="min-h-[100px] border-border rounded-xl bg-surfaceAlt"
            />
          </div>

          <div className="p-4 bg-warning/10 border border-warning/20 rounded-2xl flex gap-3">
            <Info className="w-5 h-5 text-warning shrink-0 mt-0.5" />
            <p className="text-xs text-warning font-medium leading-relaxed">
              <span className="font-bold">Important:</span> Once submitted, your work is final for this component. Verify all links and files before proceeding.
            </p>
          </div>

          <Button
            onClick={onSubmit}
            disabled={submitting || progressStep < 2}
            className={cn(
              'w-full h-14 rounded-2xl shadow-xl text-lg font-bold tracking-tight transition-all relative overflow-hidden group',
              submitting || progressStep < 2
                ? 'bg-surfaceAlt text-muted-foreground shadow-none border border-border'
                : 'bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] shadow-primary/30'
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
          ? 'border-primary bg-primary/10'
          : 'border-border hover:border-primary/60 hover:bg-surfaceAlt',
        error && 'border-error bg-error/10'
      )}
    >
      <input
        type="file"
        accept={accept}
        onChange={e => onChange(e.target.files?.[0] || null)}
        className="absolute inset-0 opacity-0 cursor-pointer z-30"
      />
      {file && (
        <div className="absolute inset-0 bg-surface/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-wider">
            <RefreshCw className="w-4 h-4" /> <span>Replace File</span>
          </div>
        </div>
      )}
      <div
        className={cn(
          'w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-sm transition-transform group-hover:scale-110 relative z-10',
          file ? 'bg-primary text-primary-foreground' : 'bg-surfaceAlt text-muted-foreground'
        )}
      >
        {file ? <CheckCircle className="w-6 h-6" /> : icon}
      </div>
      {file ? (
        <div className="space-y-1 relative z-10">
          <p className="text-xs font-bold text-text truncate max-w-[150px]">{file.name}</p>
          <p className="text-[10px] font-bold text-primary">{formatFileSize(file.size)}</p>
        </div>
      ) : (
        <p className="text-[10px] font-bold text-textSecondary uppercase tracking-wider relative z-10">{placeholder}</p>
      )}
    </div>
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
  const pptUrl = record.pptUrl || record.presentationFile?.url;
  const presentationUrl = record.presentationUrl;
  const submittedAt = record.submittedAt || record.createdAt;
  const gradeReleased = !!evalComponent || !!record.isGradeReleased;

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-text">{component.name}</h2>
          <p className="text-sm text-textSecondary">Submitted {formatDate(submittedAt)}</p>
        </div>
        <div className="p-3 bg-success/10 border border-success/20 rounded-xl flex items-center gap-3">
          <div className="w-9 h-9 bg-success rounded-lg flex items-center justify-center text-white">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-success uppercase tracking-wider">Status</p>
            <p className="text-sm font-black text-text leading-none">Received</p>
          </div>
        </div>
      </div>

      <GlassCard className="p-6 md:p-8 border-primary/15 space-y-4">
        {githubUrl && (
          <div className="p-5 bg-surfaceAlt rounded-2xl border border-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-surface rounded-xl flex items-center justify-center shadow-sm border border-border shrink-0">
                <Github className="w-5 h-5 text-text" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-textSecondary uppercase tracking-wider">Source Code</p>
                <p className="text-sm font-bold text-text truncate">{githubUrl}</p>
              </div>
            </div>
            <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="p-2.5 bg-surface rounded-xl shadow-sm border border-border hover:text-primary transition-colors shrink-0">
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}

        {reportUrl && (
          <div className="p-5 bg-surfaceAlt rounded-2xl border border-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-surface rounded-xl flex items-center justify-center shadow-sm border border-border shrink-0">
                <FileText className="w-5 h-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-textSecondary uppercase tracking-wider">Project Report</p>
                <p className="text-sm font-bold text-text">PDF Document</p>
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

        {(pptUrl || presentationUrl) && (
          <div className="p-5 bg-surfaceAlt rounded-2xl border border-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-11 h-11 bg-surface rounded-xl flex items-center justify-center shadow-sm border border-border shrink-0">
                <Presentation className="w-5 h-5 text-secondary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-textSecondary uppercase tracking-wider">Presentation</p>
                <p className="text-sm font-bold text-text truncate">{pptUrl ? 'Slide Deck' : presentationUrl}</p>
              </div>
            </div>
            {pptUrl ? (
              <Button size="sm" variant="outline" onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)} className="shrink-0">
                Download
              </Button>
            ) : (
              <a href={presentationUrl} target="_blank" rel="noopener noreferrer" className="p-2.5 bg-surface rounded-xl shadow-sm border border-border hover:text-primary transition-colors shrink-0">
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        )}

        {record.comments && (
          <div className="p-5 bg-primary/5 rounded-2xl border border-primary/15">
            <p className="text-xs font-bold text-primary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Your Remarks
            </p>
            <p className="text-sm text-textSecondary italic">"{record.comments}"</p>
          </div>
        )}
      </GlassCard>

      <GlassCard className="p-6 md:p-8 border-primary/15">
        <h4 className="text-sm font-black text-text uppercase tracking-wider mb-4">Grade</h4>
        {!gradeReleased ? (
          <div className="flex items-center gap-3 text-textSecondary">
            <Clock className="w-5 h-5" />
            <span className="text-sm font-medium">Pending release by your faculty</span>
          </div>
        ) : evalComponent?.absent ? (
          <div className="space-y-1">
            <Badge className="bg-error/10 text-error">Absent</Badge>
            {evalComponent.absentReason && <p className="text-sm text-textSecondary mt-2">{evalComponent.absentReason}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-text">
                {evalComponent?.conduct ?? record.facultyGrade ?? '—'}
              </span>
              <span className="text-sm text-muted-foreground font-bold">
                / {evalComponent?.conductedMarks ?? 100}
              </span>
            </div>
            {(evalComponent?.comments || record.facultyComments) && (
              <p className="text-sm text-textSecondary italic border-l-2 border-primary/20 pl-3">
                "{evalComponent?.comments || record.facultyComments}"
              </p>
            )}
          </div>
        )}
      </GlassCard>
    </motion.div>
  );
}
