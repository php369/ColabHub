import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Archive, ChevronRight } from 'lucide-react';
import { GlassCard } from '../../../../components/ui/GlassCard';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/layout/PageHeader';
import { TERM_PLAN_BASE_PATH } from '../termPlanPaths';
import { useTerms } from '../hooks/useTerms';

export function ArchiveBrowserPage() {
  const navigate = useNavigate();
  const { terms, loading } = useTerms();
  const archived = terms.filter((t) => t.status === 'archived');

  return (
    <>
      <PageHeader
        title="Past terms"
        description="Read-only archive of legacy terms and their track configuration."
        icon={<Archive className="w-6 h-6" />}
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: 'Term Plan', path: TERM_PLAN_BASE_PATH },
          { label: 'Past terms' },
        ]}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : archived.length === 0 ? (
        <EmptyState variant="empty" title="No archived terms yet" description="Archived terms show up here once a term is moved to legacy." />
      ) : (
        <div className="grid gap-4">
          {archived.map((term) => (
            <motion.div key={term._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <GlassCard
                className="p-5 flex items-center justify-between gap-4"
                onClick={() => navigate(`/dashboard/admin/terms/archive/${term._id}`)}
              >
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-semibold text-text">{term.academicYear} — {term.name}</h2>
                    <Badge variant="secondary">archived</Badge>
                  </div>
                  <p className="text-sm text-textSecondary mt-1">
                    {new Date(term.startDate).toLocaleDateString()} – {new Date(term.endDate).toLocaleDateString()}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-textSecondary" />
              </GlassCard>
            </motion.div>
          ))}
        </div>
      )}
        </div>
      </div>
    </>
  );
}
