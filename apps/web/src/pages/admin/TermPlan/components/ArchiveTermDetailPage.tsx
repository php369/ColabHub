import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { SurfaceCard } from '../../../../components/ui/SurfaceCard';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/layout/PageHeader';
import { TERM_PLAN_BASE_PATH } from '../termPlanPaths';
import { useTermDetail } from '../hooks/useTermDetail';
import { projectTypeLabel } from '../types';

export function ArchiveTermDetailPage() {
  const { termId } = useParams<{ termId: string }>();
  const navigate = useNavigate();
  const { term, loading } = useTermDetail(termId);

  const parentCrumbs = [
    { label: 'Dashboard', path: '/dashboard' },
    { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
    { label: 'Past terms', path: `${TERM_PLAN_BASE_PATH}/archive` },
  ];

  if (loading || !term) {
    return (
      <>
        <PageHeader title="Term Detail" breadcrumbItems={[...parentCrumbs, { label: 'Term Detail' }]} />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto space-y-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`${term.academicYear} — ${term.name}`}
        description={`${new Date(term.startDate).toLocaleDateString()} – ${new Date(term.endDate).toLocaleDateString()} · Sequence ${term.sequence}`}
        breadcrumbItems={[...parentCrumbs, { label: `${term.academicYear} — ${term.name}` }]}
        actions={<Badge variant="secondary">archived — read only</Badge>}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
      {term.tracks.length === 0 ? (
        <EmptyState variant="empty" title="No tracks" description="This term had no tracks." />
      ) : (
        <div className="grid gap-4">
          {term.tracks.map((track) => (
            <motion.div key={track._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <SurfaceCard
                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4 sm:flex-nowrap md:gap-4 md:p-5"
                onClick={() => navigate(`/dashboard/admin/terms/archive/${term._id}/tracks/${track._id}`)}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 md:gap-3">
                    <h2 className="text-base md:text-lg font-semibold text-text truncate max-w-[220px] sm:max-w-none">{projectTypeLabel(track)}</h2>
                    <Badge variant="secondary" className="shrink-0">{track.status}</Badge>
                  </div>
                  <p className="text-xs md:text-sm text-textSecondary mt-1">
                    {track.dom.components.length} DOM component{track.dom.components.length === 1 ? '' : 's'} · {track.dom.gradingMode}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-textSecondary shrink-0 ml-auto" />
              </SurfaceCard>
            </motion.div>
          ))}
        </div>
      )}
        </div>
      </div>
    </>
  );
}
