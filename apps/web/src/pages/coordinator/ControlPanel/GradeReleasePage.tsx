import { useState } from 'react';
import { Award, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { useControlPanelBase } from './useControlPanelBase';
import { useTermTracks } from './hooks/useTermTracks';
import { useGradeRelease, ComponentEligibility, WindowStatus } from './hooks/useGradeRelease';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { PageHeader } from '../../../components/layout/PageHeader';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { SkeletonList } from '../../../components/ui/skeletons';
import { TrackOption } from './types';
import { toast } from 'sonner';

const STATUS_LABEL: Record<WindowStatus, string> = {
  closed: 'Closed',
  open: 'Open now',
  upcoming: 'Not started',
  missing: 'Not scheduled',
};

function StatusBadge({ status }: { status: WindowStatus }) {
  if (status === 'closed') {
    return (
      <Badge variant="success" size="sm" className="gap-1">
        <CheckCircle2 className="w-3 h-3" /> {STATUS_LABEL[status]}
      </Badge>
    );
  }
  if (status === 'open') {
    return (
      <Badge variant="warning" size="sm" className="gap-1">
        <Clock className="w-3 h-3" /> {STATUS_LABEL[status]}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" size="sm" className="gap-1">
      <AlertCircle className="w-3 h-3" /> {STATUS_LABEL[status]}
    </Badge>
  );
}

function ComponentRow({ component }: { component: ComponentEligibility }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-border last:border-b-0">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-text">{component.name}</span>
        <Badge variant="outline" size="sm">{component.kind}</Badge>
      </div>
      <div className="flex items-center gap-3 text-xs">
        <span className="text-textSecondary">Submission</span>
        <StatusBadge status={component.submissionWindowStatus} />
        <span className="text-textSecondary">Assessment</span>
        <StatusBadge status={component.assessmentWindowStatus} />
      </div>
    </div>
  );
}

/**
 * Dedicated Grade Release sub-page (was previously an always-visible card at
 * the top of Control Panel home). Release is only offered once the entire
 * assessment cycle for the track is done — every DOM component's submission
 * and assessment windows closed, internal and external alike — not just
 * "the DOM is finalized." The backend (`POST /control/grades/release-final`)
 * enforces the same rule; this UI only decides what to show, not what's allowed.
 */
export function GradeReleasePage() {
  const { basePath, rootLabel } = useControlPanelBase();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  // Admin-only fetch (GET /institutes/admin) — same guard as every other
  // gated Control Panel surface.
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
    <>
      <PageHeader
        title="Grade Release"
        description="Release final grades once a track's entire assessment cycle is complete."
        icon={<Award className="w-6 h-6" />}
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Grade Release' },
        ]}
        actions={isAdminScope ? (
          <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} />
        ) : undefined}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-4">
          {(tracksLoading || eligibilityLoading) && <SkeletonList count={2} />}

          {!tracksLoading && !eligibilityLoading && trackOptions.length === 0 && (
            <EmptyState
              variant="empty"
              title="No finalized tracks"
              description="There are no finalized tracks in the active term to release grades for."
            />
          )}

          {!tracksLoading && !eligibilityLoading && trackOptions.map((option) => {
            const trackId = option.track._id;
            const isReleased = releasedGrades[trackId];
            const trackEligibility = eligibility[trackId];
            const isEligible = !!trackEligibility?.eligible;

            return (
              <GlassCard key={trackId} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="font-semibold text-text">{option.label}</h3>
                    <p className="text-xs text-textSecondary mt-0.5">
                      {isReleased
                        ? 'Final grades have been released to students.'
                        : isEligible
                          ? 'Every component\'s windows are closed — ready to release.'
                          : 'Waiting on the components below to close before release is allowed.'}
                    </p>
                  </div>
                  {isReleased ? (
                    <Badge variant="success">Released</Badge>
                  ) : isEligible ? (
                    <Badge variant="warning">Ready to release</Badge>
                  ) : (
                    <Badge variant="secondary">Cycle in progress</Badge>
                  )}
                </div>

                <div className="rounded-lg border border-border px-3">
                  {trackEligibility?.components.map((c) => (
                    <ComponentRow key={c.key} component={c} />
                  ))}
                </div>

                <div className="mt-4 flex justify-end">
                  <Button
                    variant="primary"
                    disabled={isReleased || !isEligible}
                    onClick={() => handleRelease(option)}
                  >
                    {isReleased ? 'Grades Released' : 'Release Final Grades'}
                  </Button>
                </div>
              </GlassCard>
            );
          })}
        </div>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => { if (!open) setConfirming(null); }}
        onConfirm={confirmRelease}
        title="Release Final Grades"
        description={
          <>
            Are you sure you want to release FINAL grades for {confirming?.label ?? ''}?
            {' '}This will make all completed evaluations (
            {confirming?.track.dom.components.map(c => c.name).join(', ') || 'all assessment components'}
            ) visible to students. This action cannot be undone.
          </>
        }
        confirmText="Yes, Release Grades"
        cancelText="Cancel"
        destructive
      />
    </>
  );
}
