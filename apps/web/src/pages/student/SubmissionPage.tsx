import { useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  FileText, Github, Presentation, CheckCircle, Users, ArrowRight, Shield,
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
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { PageHeader } from '../../components/layout/PageHeader';
import { SubmissionPageSkeleton } from './StudentPageSkeletons';
import { ContextInfoRow, RepoChip, SubmissionProgress } from './components/SubmissionComponents';
import { useApiMutation } from '../../hooks/api/useApiQuery';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { cn } from '../../utils/cn';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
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

  const { loading: loadingWindows, isOpen, findWindow, windows } = useTrackWindows(trackId);
  const submissionPhaseStarted = windows.some(
    w => w.windowType === 'submission' && new Date(w.startDate) <= new Date()
  );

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

  if (initializing) {
    return <SubmissionPageSkeleton />;
  }

  // A failed fetch is a distinct state from "nothing submitted yet" (VD2) —
  // checked before the enrollment/component checks below so a network/server
  // failure never gets misread as "not enrolled."
  if (isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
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
            icon={FileUp}
            subtitle="Submissions"
            title="No active enrolment"
            description="You don't have an active enrolment this term."
            subDescription="Once you're enrolled in a track, the submission portal will unlock here."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (loadingWindows) {
    return <SubmissionPageSkeleton />;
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
            subtitle="Submissions"
            title="Submissions aren't open yet"
            description="You'll be able to submit work once the first submission window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!activeEnrollment.projectId) {
    return (
      <StudentPageRoot>
        <PageHeader title="Submissions" icon={<Shield className="w-6 h-6" />} />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={FileUp}
              title="Complete your application first"
              description="You need an approved project assignment before you can submit work."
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
        <PageHeader title="Submissions" icon={<Shield className="w-6 h-6" />} />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={FileUp}
              title="Submission structure pending"
              description="Your track's assessment components haven't been configured yet. Check back once your coordinator finalises the term's assessment structure."
            />
          </div>
        </div>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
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
                  'w-full text-left p-4 rounded-lg border transition-all',
                  selected
                    ? 'border-primary bg-primary/10 shadow-md'
                    : 'border-border bg-surface/60 hover:border-primary/30'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-text truncate">{c.name}</span>
                  <StatusPill status={status} />
                </div>
                <span className="mt-1 inline-block text-[10px] font-medium text-muted-foreground">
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
            <SurfaceCard static className="text-center">
              <EmptyState
                variant="not-yet-open"
                size="sm"
                icon={Users}
                title="Group leader submission"
                description={`Only your group leader can submit ${selectedComponent.name}. Coordinate with them before the window closes.`}
              />
            </SurfaceCard>
          ) : !selectedWindowOpen ? (
            <SurfaceCard static className="text-center">
              <EmptyState
                variant="not-yet-open"
                size="sm"
                icon={Lock}
                title={selectedWindow ? 'Submission window closed' : 'Submission not yet open'}
                description={
                  selectedWindow
                    ? `The submission window for ${selectedComponent.name} has ended.`
                    : `The coordinator hasn't scheduled a submission window for ${selectedComponent.name} yet.`
                }
              />
            </SurfaceCard>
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
    </StudentPageRoot>
  );
}

// --- Sub-components ----------------------------------------------------------------

function StatusPill({ status }: { status: ComponentStatus }) {
  const map: Record<ComponentStatus, { label: string; cls: string }> = {
    submitted: { label: 'Submitted', cls: 'bg-success/10 text-success' },
    open: { label: 'Open', cls: 'bg-primary/10 text-primary' },
    closed: { label: 'Closed', cls: 'bg-surfaceAlt text-muted-foreground' },
    upcoming: { label: 'Not open', cls: 'bg-warning/10 text-warning' },
  };
  const s = map[status];
  return <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', s.cls)}>{s.label}</span>;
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

      <SurfaceCard static className="space-y-8">
          <div className="space-y-2">
            <Label className="text-sm font-medium text-text">GitHub repository link *</Label>
            <div className="relative group">
              <div className="absolute left-3 top-2.5 rounded-lg bg-surfaceAlt p-1 text-textSecondary transition-colors group-focus-within:text-primary">
                <Github className="w-4 h-4" />
              </div>
              <Input
                type="url"
                value={formData.githubLink}
                onChange={e => setFormData(prev => ({ ...prev, githubLink: e.target.value }))}
                placeholder="https://github.com/username/repository"
                className={cn(
                  'h-11 rounded-lg border-border bg-surfaceAlt pl-12 focus-visible:border-primary focus-visible:ring-primary/40',
                  errors.githubLink && 'border-error'
                )}
              />
              <RepoChip url={formData.githubLink} />
            </div>
            {errors.githubLink && <p className="ml-1 mt-1 text-xs text-error">{errors.githubLink}</p>}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-sm font-medium text-text">Report PDF *</Label>
              <FileDropZone
                accept=".pdf"
                file={formData.reportFile}
                error={errors.reportFile}
                icon={<FileText className="w-6 h-6" />}
                placeholder="Upload report"
                onChange={file => onFileChange('report', file)}
              />
              {errors.reportFile && <p className="ml-1 mt-1 text-xs text-error">{errors.reportFile}</p>}
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium text-text">Presentation (optional)</Label>
              <FileDropZone
                accept=".ppt,.pptx"
                file={formData.pptFile}
                error={errors.pptFile}
                icon={<Presentation className="w-6 h-6" />}
                placeholder="Upload slides"
                onChange={file => onFileChange('ppt', file)}
              />
              {errors.pptFile && <p className="ml-1 mt-1 text-xs text-error">{errors.pptFile}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-text">Or presentation link (optional)</Label>
            <Input
              type="url"
              value={formData.presentationUrl}
              onChange={e => setFormData(prev => ({ ...prev, presentationUrl: e.target.value }))}
              placeholder="https://docs.google.com/presentation/..."
              className="h-11 rounded-lg border-border bg-surfaceAlt"
            />
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1.5 text-sm font-medium text-text">
              <MessageSquare className="w-3.5 h-3.5" /> Remarks (optional)
            </Label>
            <Textarea
              value={formData.comments}
              onChange={e => setFormData(prev => ({ ...prev, comments: e.target.value }))}
              placeholder="Anything you'd like your faculty to know about this submission…"
              maxLength={1000}
              className="min-h-[100px] rounded-lg border-border bg-surfaceAlt"
            />
          </div>

          <div className="flex gap-3 rounded-lg border border-warning/20 bg-warning/10 p-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <p className="text-xs font-medium leading-relaxed text-warning">
              Once submitted, your work is final for this component. Verify all links and files before proceeding.
            </p>
          </div>

          <Button
            variant="primary"
            size="lg"
            className="w-full gap-2"
            loading={submitting}
            disabled={submitting || progressStep < 2}
            onClick={onSubmit}
          >
            {progressStep < 2 ? 'Complete required fields' : (
              <>
                Submit for evaluation
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
      </SurfaceCard>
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
        'relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border-2 border-dashed p-6 text-center transition-all group',
        file
          ? 'border-primary/40 bg-primary/5'
          : 'border-border hover:border-primary/40 hover:bg-surfaceAlt',
        error && 'border-error bg-error/5'
      )}
    >
      <input
        type="file"
        accept={accept}
        onChange={e => onChange(e.target.files?.[0] || null)}
        className="absolute inset-0 z-30 cursor-pointer opacity-0"
      />
      {file && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-surface/90 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <RefreshCw className="w-4 h-4" /> Replace file
          </div>
        </div>
      )}
      <div
        className={cn(
          'relative z-10 mb-3 flex h-12 w-12 items-center justify-center rounded-lg transition-transform group-hover:scale-105',
          file ? 'bg-primary text-primary-foreground' : 'bg-surfaceAlt text-muted-foreground'
        )}
      >
        {file ? <CheckCircle className="w-6 h-6" /> : icon}
      </div>
      {file ? (
        <div className="relative z-10 space-y-1">
          <p className="max-w-[150px] truncate text-xs font-semibold text-text">{file.name}</p>
          <p className="text-[10px] font-medium text-primary">{formatFileSize(file.size)}</p>
        </div>
      ) : (
        <p className="relative z-10 text-xs font-medium text-textSecondary">{placeholder}</p>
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
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="text-lg font-semibold text-text">{component.name}</h2>
          <p className="text-sm text-textSecondary">Submitted {formatDate(submittedAt)}</p>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-success/20 bg-success/10 p-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success text-white">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-success">Status</p>
            <p className="text-sm font-semibold leading-none text-text">Received</p>
          </div>
        </div>
      </div>

      <SurfaceCard static className="space-y-4">
        {githubUrl && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surfaceAlt p-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface">
                <Github className="w-5 h-5 text-text" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-textSecondary">Source code</p>
                <p className="truncate text-sm font-semibold text-text">{githubUrl}</p>
              </div>
            </div>
            <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg border border-border bg-surface p-2.5 transition-colors hover:text-primary">
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        )}

        {reportUrl && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surfaceAlt p-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface">
                <FileText className="w-5 h-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-textSecondary">Project report</p>
                <p className="text-sm font-semibold text-text">PDF document</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="outline" onClick={() => openPDFModal(reportUrl, 'Project Report')}>
                <Eye className="mr-1.5 h-3.5 w-3.5" /> View
              </Button>
              <Button size="sm" variant="outline" onClick={() => downloadFile(reportUrl, `${component.key}-report.pdf`)}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Download
              </Button>
            </div>
          </div>
        )}

        {(pptUrl || presentationUrl) && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surfaceAlt p-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface">
                <Presentation className="w-5 h-5 text-secondary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-textSecondary">Presentation</p>
                <p className="truncate text-sm font-semibold text-text">{pptUrl ? 'Slide deck' : presentationUrl}</p>
              </div>
            </div>
            {pptUrl ? (
              <Button size="sm" variant="outline" onClick={() => downloadFile(pptUrl, `${component.key}-presentation.pptx`)} className="shrink-0">
                Download
              </Button>
            ) : (
              <a href={presentationUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg border border-border bg-surface p-2.5 transition-colors hover:text-primary">
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        )}

        {record.comments && (
          <div className="rounded-lg border border-primary/15 bg-primary/5 p-4">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-primary">
              <MessageSquare className="h-3.5 w-3.5" /> Your remarks
            </p>
            <p className="text-sm italic text-textSecondary">&ldquo;{record.comments}&rdquo;</p>
          </div>
        )}
      </SurfaceCard>

      <SurfaceCard static>
        <h4 className="mb-4 text-sm font-semibold text-text">Grade</h4>
        {!gradeReleased ? (
          <div className="flex items-center gap-3 text-textSecondary">
            <Clock className="w-5 h-5" />
            <span className="text-sm font-medium">Pending release by your faculty</span>
          </div>
        ) : evalComponent?.absent ? (
          <div className="space-y-1">
            <Badge className="bg-error/10 text-error">Absent</Badge>
            {evalComponent.absentReason && <p className="mt-2 text-sm text-textSecondary">{evalComponent.absentReason}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-text">
                {evalComponent?.conduct ?? record.facultyGrade ?? '—'}
              </span>
              <span className="text-sm font-medium text-muted-foreground">
                / {evalComponent?.conductedMarks ?? 100}
              </span>
            </div>
            {(evalComponent?.comments || record.facultyComments) && (
              <p className="border-l-2 border-primary/20 pl-3 text-sm italic text-textSecondary">
                &ldquo;{evalComponent?.comments || record.facultyComments}&rdquo;
              </p>
            )}
          </div>
        )}
      </SurfaceCard>
    </motion.div>
  );
}
