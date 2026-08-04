import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Skeleton } from '../../../../components/ui/skeleton';
import { Badge } from '../../../../components/ui/Badge';
import { PageHeader } from '../../../../components/layout/PageHeader';
import { TERM_PLAN_BASE_PATH } from '../termPlanPaths';
import { useTermDetail } from '../hooks/useTermDetail';
import { WizardNav, WizardStepDef } from './wizard/WizardNav';
import { DomStep } from './wizard/DomStep';
import { GroupRulesStep } from './wizard/GroupRulesStep';
import { VisibilityStep } from './wizard/VisibilityStep';
import { FieldLimitsStep } from './wizard/FieldLimitsStep';
import { PanelConfigStep } from './wizard/PanelConfigStep';
import { ProjectIdPatternStep } from './wizard/ProjectIdPatternStep';
import { ReviewStep } from './wizard/ReviewStep';
import { Dom, GroupRules, Visibility, FieldLimit, PanelConfig, projectTypeLabel } from '../types';

const STEPS: WizardStepDef[] = [
  { id: 'dom', label: 'Assessment DOM' },
  { id: 'group-rules', label: 'Group rules' },
  { id: 'visibility', label: 'Visibility' },
  { id: 'field-limits', label: 'Field limits' },
  { id: 'panel-config', label: 'Panel config' },
  { id: 'project-id', label: 'Project ID pattern' },
  { id: 'review', label: 'Review & finalize' },
];

interface TrackWizardPageProps {
  /** Forces the entire wizard read-only, e.g. when browsing an archived term. */
  forceReadOnly?: boolean;
}

export function TrackWizardPage({ forceReadOnly }: TrackWizardPageProps) {
  const { termId, trackId } = useParams<{ termId: string; trackId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isArchiveMount = location.pathname.includes('/archive/');
  const { term, loading, updateTrack, finalizeTrack, archiveTrack } = useTermDetail(termId);
  const [currentStep, setCurrentStep] = useState('dom');
  const [saving, setSaving] = useState(false);

  const track = useMemo(() => term?.tracks.find((t) => t._id === trackId), [term, trackId]);

  // Bug fix: this used to stop at "Term Plan" (or "Past terms"), skipping the
  // term itself — so a track's breadcrumb read Dashboard > Term Plan > [Track
  // Name], silently dropping the [Term Name] level the user actually
  // navigated through to get here. `term` isn't available yet on first
  // render (still loading), so this crumb is added conditionally.
  const termCrumb = term
    ? { label: `${term.academicYear} — ${term.name}`, path: isArchiveMount ? `${TERM_PLAN_BASE_PATH}/archive/${term._id}` : `${TERM_PLAN_BASE_PATH}/${term._id}` }
    : null;

  const parentCrumbs = isArchiveMount
    ? [
        { label: 'Dashboard', path: '/dashboard' },
        { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
        { label: 'Past terms', path: `${TERM_PLAN_BASE_PATH}/archive` },
        ...(termCrumb ? [termCrumb] : []),
      ]
    : [
        { label: 'Dashboard', path: '/dashboard' },
        { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
        ...(termCrumb ? [termCrumb] : []),
      ];

  if (loading || !term || !track) {
    return (
      <>
        <PageHeader title="Track" breadcrumbItems={[...parentCrumbs, { label: 'Track' }]} />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto space-y-4">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        </div>
      </>
    );
  }

  const termArchived = term.status === 'archived';
  const fullyReadOnly = !!forceReadOnly || termArchived || track.status === 'archived';
  const domReadOnly = fullyReadOnly || track.domLocked;

  const goToStep = (id: string) => setCurrentStep(id);
  const stepIndex = STEPS.findIndex((s) => s.id === currentStep);
  const goNext = () => {
    const next = STEPS[Math.min(stepIndex + 1, STEPS.length - 1)];
    setCurrentStep(next.id);
  };
  const goBack = () => {
    const prev = STEPS[Math.max(stepIndex - 1, 0)];
    setCurrentStep(prev.id);
  };

  const withSaving = async (fn: () => Promise<unknown>) => {
    setSaving(true);
    try {
      await fn();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title={projectTypeLabel(track)}
        description={`${term.academicYear} — ${term.name}`}
        breadcrumbItems={[...parentCrumbs, { label: projectTypeLabel(track) }]}
        // The status pill + "DOM locked" note used to live in `actions` only,
        // which PageHeader always stacks below the title on mobile — wrapped
        // under a track title that can itself run to 2 lines, reading as
        // orphaned. `mobileAction` keeps a compact version (icon instead of
        // the "DOM locked" text, same convention as Master Control's search-
        // icon collapse) inline with the title row on mobile; the full
        // version stays in `actions`, hidden below `md:` so it isn't shown
        // twice.
        mobileAction={
          <div className="flex items-center gap-2">
            <Badge variant={track.status === 'finalized' ? 'success' : track.status === 'archived' ? 'secondary' : 'default'}>
              {track.status}
            </Badge>
            {track.domLocked && (
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-surfaceAlt text-textSecondary" aria-label="DOM locked">
                <Lock className="w-3 h-3" />
              </span>
            )}
          </div>
        }
        actions={
          <div className="hidden md:flex items-center gap-2">
            <Badge variant={track.status === 'finalized' ? 'success' : track.status === 'archived' ? 'secondary' : 'default'}>
              {track.status}
            </Badge>
            {track.domLocked && (
              <span className="inline-flex items-center gap-1 text-xs text-textSecondary">
                <Lock className="w-3 h-3" /> DOM locked
              </span>
            )}
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
      <div className="max-w-6xl mx-auto grid md:grid-cols-[220px_1fr] gap-6">
        <WizardNav steps={STEPS} current={currentStep} onSelect={goToStep} />

        {/* Keyed by track._id (P9A.7): the step components below seed their
            local form state from props via a one-time useState initializer,
            not an effect re-sync, so they only pick up fresh data on mount.
            With query caching now in play, switching tracks can render from
            cache with `loading` already false — this key forces a remount
            (and a fresh seed) instead of silently carrying a previous
            track's in-progress local edits into the new track's form. */}
        <div key={track._id}>
          {currentStep === 'dom' && (
            <DomStep
              dom={track.dom}
              readOnly={domReadOnly}
              saving={saving}
              onSave={(dom: Dom) => withSaving(() => updateTrack(track._id, { dom }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'group-rules' && (
            <GroupRulesStep
              groupRules={track.groupRules}
              readOnly={fullyReadOnly}
              saving={saving}
              onSave={(groupRules: GroupRules) => withSaving(() => updateTrack(track._id, { groupRules }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'visibility' && (
            <VisibilityStep
              visibility={track.visibility}
              readOnly={fullyReadOnly}
              saving={saving}
              onSave={(visibility: Visibility) => withSaving(() => updateTrack(track._id, { visibility }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'field-limits' && (
            <FieldLimitsStep
              fieldLimits={track.fieldLimits}
              readOnly={fullyReadOnly}
              saving={saving}
              onSave={(fieldLimits: FieldLimit[]) => withSaving(() => updateTrack(track._id, { fieldLimits }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'panel-config' && (
            <PanelConfigStep
              panelConfig={track.panelConfig}
              readOnly={fullyReadOnly}
              saving={saving}
              onSave={(panelConfig: PanelConfig) => withSaving(() => updateTrack(track._id, { panelConfig }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'project-id' && (
            <ProjectIdPatternStep
              pattern={track.projectIdPattern}
              readOnly={domReadOnly}
              saving={saving}
              onSave={(projectIdPattern: string) => withSaving(() => updateTrack(track._id, { projectIdPattern }))}
              onNext={goNext}
              onBack={goBack}
            />
          )}
          {currentStep === 'review' && (
            <ReviewStep
              track={track}
              readOnly={fullyReadOnly}
              onFinalize={() => finalizeTrack(track._id).then(() => {})}
              onArchiveTrack={() => archiveTrack(track._id).then(() => navigate(`/dashboard/admin/terms/${term._id}`))}
              onBack={goBack}
            />
          )}
        </div>
      </div>
      </div>
    </>
  );
}
