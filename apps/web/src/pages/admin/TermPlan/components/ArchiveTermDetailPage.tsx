import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { GlassCard } from '../../../../components/ui/GlassCard';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { useTermDetail } from '../hooks/useTermDetail';
import { TermTrackDTO } from '../types';

function projectTypeLabel(track: TermTrackDTO): string {
  const pt = track.projectTypeId;
  if (typeof pt === 'string') return pt;
  return `${pt.code} — ${pt.label}`;
}

export function ArchiveTermDetailPage() {
  const { termId } = useParams<{ termId: string }>();
  const navigate = useNavigate();
  const { term, loading } = useTermDetail(termId);

  if (loading || !term) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-black text-text">{term.academicYear} — {term.name}</h1>
          <Badge variant="secondary">archived — read only</Badge>
        </div>
        <p className="text-sm text-textSecondary mt-1">
          {new Date(term.startDate).toLocaleDateString()} – {new Date(term.endDate).toLocaleDateString()} · Sequence {term.sequence}
        </p>
      </header>

      {term.tracks.length === 0 ? (
        <EmptyState variant="empty" title="No tracks" description="This term had no tracks." />
      ) : (
        <div className="grid gap-4">
          {term.tracks.map((track) => (
            <motion.div key={track._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <GlassCard
                className="p-5 flex items-center justify-between gap-4"
                onClick={() => navigate(`/dashboard/admin/terms/archive/${term._id}/tracks/${track._id}`)}
              >
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold text-text">{projectTypeLabel(track)}</h2>
                    <Badge variant="secondary">{track.status}</Badge>
                  </div>
                  <p className="text-sm text-textSecondary mt-1">
                    {track.dom.components.length} DOM component{track.dom.components.length === 1 ? '' : 's'} · {track.dom.gradingMode}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-textSecondary" />
              </GlassCard>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
