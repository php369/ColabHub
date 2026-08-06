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
import { useInstituteScope } from '../../../../hooks/useInstituteScope';

export function ArchiveBrowserPage() {
  const navigate = useNavigate();
  const { instituteId } = useInstituteScope();
  const { terms, loading } = useTerms(instituteId);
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
                className="p-4 md:p-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 md:gap-4"
                onClick={() => navigate(`/dashboard/admin/terms/archive/${term._id}`)}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 md:gap-3">
                    <h2 className="text-base md:text-lg font-semibold text-text truncate max-w-[220px] sm:max-w-none">{term.academicYear} — {term.name}</h2>
                    <Badge variant="secondary" className="shrink-0">archived</Badge>
                  </div>
                  <p className="text-xs md:text-sm text-textSecondary mt-1">
                    {new Date(term.startDate).toLocaleDateString()} – {new Date(term.endDate).toLocaleDateString()}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-textSecondary shrink-0 ml-auto" />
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
