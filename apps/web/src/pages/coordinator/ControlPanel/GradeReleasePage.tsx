import { useState } from 'react';
import { Award, CheckCircle2, Clock, AlertCircle, Minus } from 'lucide-react';
import { useControlPanelBase } from './useControlPanelBase';
import { useTermTracks } from './hooks/useTermTracks';
import { useGradeRelease, ComponentEligibility, WindowStatus } from './hooks/useGradeRelease';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { PageHeader } from '../../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../../components/layout/PageEmptyRegion';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { GradeReleaseSkeleton } from './components/LoadingSkeletons';
import { TrackOption } from './types';
import { toast } from 'sonner';
import { cn } from '../../../utils/cn';

const STATUS_CONFIG: Record<WindowStatus, { label: string; icon: typeof CheckCircle2; className: string }> = {
  closed: { label: 'Closed', icon: CheckCircle2, className: 'text-success' },
  open: { label: 'Open now', icon: Clock, className: 'text-warning' },
  upcoming: { label: 'Not started', icon: Clock, className: 'text-textSecondary' },
  missing: { label: 'Not scheduled', icon: Minus, className: 'text-textSecondary' },
};

function WindowStatusCell({ label, status }: { label: string; status: WindowStatus }) {
  const config = STATUS_CONFIG[status];
  const Icon = config.icon;

  return (
    <div className="min-w-[7.5rem] text-right">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-textSecondary">{label}</p>
      <p className={cn('inline-flex items-center justify-end gap-1.5 text-sm font-medium', config.className)}>
        <Icon className="h-3.5 w-3.5 shrink-0" />
        {config.label}
      </p>
    </div>
  );
}

function ComponentRow({ component }: { component: ComponentEligibility }) {
  return (
    <div className="grid grid-cols-1 gap-3 border-b border-border py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-6">
      <div className="min-w-0">
        <p className="text-sm font-medium text-text">{component.name}</p>
        <p className="mt-0.5 text-xs capitalize text-textSecondary">{component.kind}</p>
      </div>
      <WindowStatusCell label="Submission" status={component.submissionWindowStatus} />
      <WindowStatusCell label="Assessment" status={component.assessmentWindowStatus} />
    </div>
  );
}

/**
 * Dedicated Grade Release sub-page. Release is only offered once the entire
 * assessment cycle for the track is done — every DOM component's submission
 * and assessment windows closed. The backend enforces the same rule.
 */
export function GradeReleasePage() {
  const { basePath, rootLabel } = useControlPanelBase();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  const { institutes } = useActiveInstitutes(isAdminScope);
  const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);
  const { releasedGrades, eligibility, eligibilityLoading, releaseGrades } = useGradeRelease(trackOptions);

  const [confirming, setConfirming] = useState<TrackOption | null>(null);

  const handleRelease = (option: TrackOption) => {
    if (releasedGrades[option.track._id]) {
      toast.error(`Final grades for ${option.label} have already been released.`);
      return;
    }
    if (!eligibility[option.track._id]?.eligible) {
      toast.error('This track\'s assessment cycle isn\'t complete yet — every component\'s windows must close first.');
      return;
    }
    setConfirming(option);
  };

  const confirmRelease = async () => {
    if (!confirming) return;
    await releaseGrades(confirming.track._id);
    setConfirming(null);
  };

  return (
    <PageRoot>
      <PageHeader
        title="Grade release"
        icon={<Award className="w-6 h-6" />}
        iconVariant="bare"
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Grade release' },
        ]}
        actions={isAdminScope ? (
          <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} />
        ) : undefined}
      />

      <AdminPageBody fill className="space-y-4">
          {(tracksLoading || eligibilityLoading) && <GradeReleaseSkeleton />}

          {!tracksLoading && !eligibilityLoading && trackOptions.length === 0 && (
            <PageEmptyRegion variant="belowHeader" className="flex-1">
              <DashedEmptyRegion
                icon={Award}
                title="No finalized tracks"
                description="There are no finalized tracks in the active term to release grades for."
              />
            </PageEmptyRegion>
          )}

          {!tracksLoading && !eligibilityLoading && trackOptions.map((option) => {
            const trackId = option.track._id;
            const isReleased = releasedGrades[trackId];
            const trackEligibility = eligibility[trackId];
            const isEligible = !!trackEligibility?.eligible;

            return (
              <SurfaceCard key={trackId} static className="p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-heading text-lg font-bold tracking-tight text-text">{option.label}</h3>
                    {isReleased && (
                      <p className="mt-1 text-sm text-textSecondary">
                        Final grades are visible to students.
                      </p>
                    )}
                    {isEligible && !isReleased && (
                      <p className="mt-1 text-sm text-textSecondary">
                        All assessment windows are closed — ready to release.
                      </p>
                    )}
                  </div>
                  {isReleased ? (
                    <Badge variant="success">Released</Badge>
                  ) : isEligible ? (
                    <Badge variant="warning">Ready to release</Badge>
                  ) : (
                    <Badge variant="secondary">Cycle in progress</Badge>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-surfaceAlt/20 px-4">
                  {trackEligibility?.components.map((c) => (
                    <ComponentRow key={c.key} component={c} />
                  ))}
                </div>

                <div className="mt-5 flex justify-end">
                  <Button
                    variant="primary"
                    disabled={isReleased || !isEligible}
                    onClick={() => handleRelease(option)}
                  >
                    {isReleased ? 'Grades released' : 'Release final grades'}
                  </Button>
                </div>
              </SurfaceCard>
            );
          })}
      </AdminPageBody>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => { if (!open) setConfirming(null); }}
        onConfirm={confirmRelease}
        title="Release final grades"
        description={
          <>
            Release final grades for {confirming?.label ?? ''}? Students will see completed evaluations for{' '}
            {confirming?.track.dom.components.map(c => c.name).join(', ') || 'all assessment components'}.
            This cannot be undone.
          </>
        }
        confirmText="Release grades"
        cancelText="Cancel"
        destructive
      />
    </PageRoot>
  );
}
