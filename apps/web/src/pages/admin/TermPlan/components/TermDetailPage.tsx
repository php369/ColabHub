import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Lock, FileEdit, Archive as ArchiveIcon, ChevronRight, PlayCircle } from 'lucide-react';
import { toast } from 'sonner';
import { SurfaceCard } from '../../../../components/ui/SurfaceCard';
import { Button } from '../../../../components/ui/Button';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/layout/PageHeader';
import { useTermDetail } from '../hooks/useTermDetail';
import { useTerms } from '../hooks/useTerms';
import { TermTrackDTO, projectTypeLabel } from '../types';
import { AddTrackModal } from './AddTrackModal';
import { TERM_PLAN_BASE_PATH } from '../termPlanPaths';

const trackStatusVariant: Record<TermTrackDTO['status'], 'default' | 'success' | 'secondary'> = {
  draft: 'default',
  finalized: 'success',
  archived: 'secondary',
};

export function TermDetailPage() {
  const { termId } = useParams<{ termId: string }>();
  const navigate = useNavigate();
  const { term, loading, addTrack, refresh } = useTermDetail(termId);
  const { activateTerm, archiveTerm } = useTerms();
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [confirmArchiveTerm, setConfirmArchiveTerm] = useState(false);

  if (loading || !term) {
    return (
      <>
        <PageHeader title="Term Detail" breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
          { label: 'Term Detail' },
        ]} />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto space-y-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </>
    );
  }

  const existingProjectTypeIds = term.tracks
    .map((t) => (typeof t.projectTypeId === 'string' ? t.projectTypeId : t.projectTypeId._id));

  return (
    <>
      <PageHeader
        title={`${term.academicYear} — ${term.name}`}
        description={`${new Date(term.startDate).toLocaleDateString()} – ${new Date(term.endDate).toLocaleDateString()} · Sequence ${term.sequence}`}
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
          { label: `${term.academicYear} — ${term.name}` },
        ]}
        // Badge + Activate/Archive + Add track used to live in `actions`
        // only, which stacks below the title on mobile/portrait-tablet —
        // three elements wrapping under the title read as a cluttered second
        // row. `mobileAction` carries icon-only versions inline with the
        // title on mobile (same convention as the track wizard's status
        // pill); the full labeled versions stay in `actions`, hidden below
        // `md:` so nothing renders twice.
        mobileAction={
          <div className="flex items-center gap-1.5">
            <Badge variant={term.status === 'active' ? 'success' : term.status === 'archived' ? 'secondary' : 'default'}>
              {term.status}
            </Badge>
            {term.status === 'draft' && (
              <Button
                variant="success"
                size="icon"
                aria-label="Activate term"
                onClick={async () => {
                  try {
                    await activateTerm(term._id);
                    toast.success('Term activated');
                    await refresh();
                  } catch (err: any) {
                    toast.error(err.message || 'Failed to activate term');
                  }
                }}
              >
                <PlayCircle className="w-4 h-4" />
              </Button>
            )}
            {term.status === 'active' && (
              <Button variant="error" size="icon" aria-label="Archive term" onClick={() => setConfirmArchiveTerm(true)}>
                <ArchiveIcon className="w-4 h-4" />
              </Button>
            )}
            {term.status !== 'archived' && (
              <Button variant="primary" size="icon" aria-label="Add track" onClick={() => setAddTrackOpen(true)}>
                <Plus className="w-4 h-4" />
              </Button>
            )}
          </div>
        }
        actions={
          <div className="hidden md:flex items-center gap-2">
            <Badge variant={term.status === 'active' ? 'success' : term.status === 'archived' ? 'secondary' : 'default'}>
              {term.status}
            </Badge>
            {term.status === 'draft' && (
              <Button
                variant="success"
                onClick={async () => {
                  try {
                    await activateTerm(term._id);
                    toast.success('Term activated');
                    await refresh();
                  } catch (err: any) {
                    toast.error(err.message || 'Failed to activate term');
                  }
                }}
              >
                <PlayCircle className="w-4 h-4 mr-2" />
                Activate term
              </Button>
            )}
            {term.status === 'active' && (
              <Button variant="error" onClick={() => setConfirmArchiveTerm(true)}>
                <ArchiveIcon className="w-4 h-4 mr-2" />
                Archive term
              </Button>
            )}
            {term.status !== 'archived' && (
              <Button variant="primary" onClick={() => setAddTrackOpen(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Add track
              </Button>
            )}
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
      {term.tracks.length === 0 ? (
        <EmptyState
          variant="empty"
          title="No tracks yet"
          description="Add a track to start configuring its assessment DOM."
          action={term.status !== 'archived' ? <Button onClick={() => setAddTrackOpen(true)}>Add track</Button> : undefined}
        />
      ) : (
        <div className="grid gap-4">
          {term.tracks.map((track) => (
            <motion.div key={track._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <SurfaceCard
                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4 sm:flex-nowrap md:gap-4 md:p-5"
                onClick={() => navigate(`/dashboard/admin/terms/${term._id}/tracks/${track._id}`)}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 md:gap-3">
                    <h2 className="text-base md:text-lg font-semibold text-text truncate max-w-[220px] sm:max-w-none">{projectTypeLabel(track)}</h2>
                    <Badge variant={trackStatusVariant[track.status]} className="shrink-0">{track.status}</Badge>
                    {track.domLocked && (
                      <span className="inline-flex items-center gap-1 text-xs text-textSecondary shrink-0">
                        <Lock className="w-3 h-3" /> DOM locked
                      </span>
                    )}
                  </div>
                  <p className="text-xs md:text-sm text-textSecondary mt-1">
                    {track.dom.components.length} DOM component{track.dom.components.length === 1 ? '' : 's'} · {track.dom.gradingMode}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <FileEdit className="w-4 h-4 text-textSecondary" />
                  <ChevronRight className="w-5 h-5 text-textSecondary" />
                </div>
              </SurfaceCard>
            </motion.div>
          ))}
        </div>
      )}
        </div>
      </div>

      <AddTrackModal
        isOpen={addTrackOpen}
        onClose={() => setAddTrackOpen(false)}
        existingProjectTypeIds={existingProjectTypeIds}
        onAdd={addTrack}
        instituteId={term.instituteId}
      />

      <ConfirmDialog
        open={confirmArchiveTerm}
        onOpenChange={setConfirmArchiveTerm}
        onConfirm={async () => {
          try {
            await archiveTerm(term._id);
            toast.success('Term archived');
            navigate('/dashboard/admin/terms');
          } catch (err: any) {
            toast.error(err.message || 'Failed to archive term');
          }
        }}
        title="Archive this term?"
        destructive
        confirmText="Archive term"
        description={`This permanently moves "${term.academicYear} — ${term.name}" to legacy. All ${term.tracks.length} of its tracks will be archived and become read-only forever — this cannot be undone.`}
      />
    </>
  );
}
