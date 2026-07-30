import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarRange, Plus, Archive, PlayCircle, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { GlassCard } from '../../../../components/ui/GlassCard';
import { Button } from '../../../../components/ui/Button';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { useTerms } from '../hooks/useTerms';
import { TermDTO } from '../types';
import { CreateTermModal } from './CreateTermModal';

const statusVariant: Record<TermDTO['status'], 'default' | 'success' | 'secondary'> = {
  draft: 'default',
  active: 'success',
  archived: 'secondary',
};

export function TermListPage() {
  const navigate = useNavigate();
  const { terms, loading, createTerm, activateTerm, archiveTerm } = useTerms();
  const [createOpen, setCreateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<TermDTO | null>(null);

  const visibleTerms = terms.filter((t) => t.status !== 'archived');

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-primary rounded-2xl shadow-lg shadow-primary/20">
            <CalendarRange className="w-7 h-7 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-3xl font-black text-text tracking-tight font-heading">Term Plan</h1>
            <p className="text-textSecondary font-medium">Create terms, configure tracks, and manage the assessment DOM</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={() => navigate('/dashboard/admin/terms/archive')}>
            <Archive className="w-4 h-4 mr-2" />
            Past terms
          </Button>
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            New term
          </Button>
        </div>
      </header>

      {visibleTerms.length === 0 ? (
        <EmptyState
          variant="empty"
          title="No terms yet"
          description="Create the first term to start configuring tracks."
          action={<Button onClick={() => setCreateOpen(true)}>New term</Button>}
        />
      ) : (
        <div className="grid gap-4">
          {visibleTerms
            .slice()
            .sort((a, b) => (a.academicYear === b.academicYear ? a.sequence - b.sequence : b.academicYear.localeCompare(a.academicYear)))
            .map((term) => (
              <motion.div key={term._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <GlassCard className="p-5 flex items-center justify-between gap-4" onClick={() => navigate(`/dashboard/admin/terms/${term._id}`)}>
                  <div>
                    <div className="flex items-center gap-3">
                      <h2 className="text-lg font-bold text-text">{term.academicYear} — {term.name}</h2>
                      <Badge variant={statusVariant[term.status]}>{term.status}</Badge>
                    </div>
                    <p className="text-sm text-textSecondary mt-1">
                      Sequence {term.sequence} · {new Date(term.startDate).toLocaleDateString()} – {new Date(term.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {term.status === 'draft' && (
                      <Button
                        variant="success"
                        size="sm"
                        onClick={async () => {
                          try {
                            await activateTerm(term._id);
                            toast.success('Term activated');
                          } catch (err: any) {
                            toast.error(err.message || 'Failed to activate term');
                          }
                        }}
                      >
                        <PlayCircle className="w-4 h-4 mr-1" />
                        Activate
                      </Button>
                    )}
                    {term.status === 'active' && (
                      <Button variant="error" size="sm" onClick={() => setArchiveTarget(term)}>
                        <Archive className="w-4 h-4 mr-1" />
                        Archive
                      </Button>
                    )}
                    <ChevronRight className="w-5 h-5 text-textSecondary" />
                  </div>
                </GlassCard>
              </motion.div>
            ))}
        </div>
      )}

      <CreateTermModal isOpen={createOpen} onClose={() => setCreateOpen(false)} onCreate={createTerm} />

      <ConfirmDialog
        open={!!archiveTarget}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          try {
            await archiveTerm(archiveTarget._id);
            toast.success('Term archived');
            setArchiveTarget(null);
          } catch (err: any) {
            toast.error(err.message || 'Failed to archive term');
          }
        }}
        title="Archive this term?"
        destructive
        confirmText="Archive term"
        description={`This permanently moves "${archiveTarget?.academicYear} — ${archiveTarget?.name}" to legacy. All of its tracks will be archived and become read-only forever — this cannot be undone.`}
      />
    </div>
  );
}
