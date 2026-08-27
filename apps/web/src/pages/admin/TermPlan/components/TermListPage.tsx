import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarRange, Plus, Archive, PlayCircle, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { toastAfterClose } from '../../../../hooks/ui/toastAfterClose';
import { SurfaceCard } from '../../../../components/ui/SurfaceCard';
import { Button } from '../../../../components/ui/Button';
import { Badge } from '../../../../components/ui/Badge';
import { Skeleton } from '../../../../components/ui/skeleton';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { DashedEmptyRegion } from '../../../../components/ui/DashedEmptyRegion';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../../../components/layout/PageEmptyRegion';
import { PageHeader } from '../../../../components/layout/PageHeader';
import { useTerms } from '../hooks/useTerms';
import { TermDTO } from '../types';
import { CreateTermModal } from './CreateTermModal';
import { useInstituteScope } from '../../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../../components/admin/InstituteSelect';
import { useInstituteInfo } from '../../../legal/useInstituteInfo';

const statusVariant: Record<TermDTO['status'], 'default' | 'success' | 'secondary'> = {
  draft: 'default',
  active: 'success',
  archived: 'secondary',
};

export function TermListPage() {
  const navigate = useNavigate();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  const { terms, loading, createTerm, activateTerm, archiveTerm } = useTerms(instituteId);
  // M3: GET /institutes/admin is admin-only — an institute-admin never renders the picker
  // below, so skip the call entirely rather than a wasted 403.
  const { institutes } = useActiveInstitutes(isAdminScope);
  const [createOpen, setCreateOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<TermDTO | null>(null);
  // M3: for a non-admin caller, the header name comes from the authenticated /public/institute-info
  // resolver (works for any role) instead of the admin-only institutes list, which used to fall
  // back to the generic 'this institute' string for institute-admin every time.
  const { instituteName: ownInstituteName } = useInstituteInfo();
  const instituteName = isAdminScope
    ? (institutes.find((i) => i._id === instituteId)?.name ?? 'this institute')
    : ownInstituteName;

  const visibleTerms = terms.filter((t) => t.status !== 'archived');

  if (loading) {
    return (
      <>
        <PageHeader title="Term Plan" icon={<CalendarRange className="w-6 h-6" />} />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </>
    );
  }

  return (
    <PageRoot>
      <PageHeader
        title="Term Plan"
        icon={<CalendarRange className="w-6 h-6" />}
        iconVariant="bare"
        actionsGrow
        mobileAction={
          <Button variant="primary" size="icon" aria-label="New term" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
          </Button>
        }
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isAdminScope && (
              <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} />
            )}
            <Button variant="outline" onClick={() => navigate('/dashboard/admin/terms/archive')}>
              <Archive className="w-4 h-4 mr-2" />
              Past terms
            </Button>
            <Button variant="primary" className="hidden md:inline-flex" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              New term
            </Button>
          </div>
        }
      />

      {visibleTerms.length === 0 ? (
        <PageEmptyRegion variant="belowHeader">
          <DashedEmptyRegion
            title="No terms yet"
            description={`Create the first term for ${instituteName} to start configuring tracks.`}
            action={<Button variant="primary" onClick={() => setCreateOpen(true)}>New term</Button>}
          />
        </PageEmptyRegion>
      ) : (
      <AdminPageBody className="space-y-6">
        <div className="grid gap-4">
          {visibleTerms
            .slice()
            .sort((a, b) => (a.academicYear === b.academicYear ? a.sequence - b.sequence : b.academicYear.localeCompare(a.academicYear)))
            .map((term) => (
              <motion.div key={term._id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <SurfaceCard className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4 sm:flex-nowrap md:gap-4 md:p-5" onClick={() => navigate(`/dashboard/admin/terms/${term._id}`)}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 md:gap-3">
                      <h2 className="text-base md:text-lg font-semibold text-text truncate max-w-[220px] sm:max-w-none">{term.academicYear} — {term.name}</h2>
                      <Badge variant={statusVariant[term.status]} className="shrink-0">{term.status}</Badge>
                    </div>
                    <p className="text-xs md:text-sm text-textSecondary mt-1">
                      Sequence {term.sequence} · {new Date(term.startDate).toLocaleDateString()} – {new Date(term.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-auto" onClick={(e) => e.stopPropagation()}>
                    {term.status === 'draft' && (
                      <Button
                        variant="success"
                        size="sm"
                        onClick={async () => {
                          try {
                            await activateTerm(term._id);
                            toastAfterClose('Term activated');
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
                </SurfaceCard>
              </motion.div>
            ))}
        </div>
      </AdminPageBody>
      )}

      <CreateTermModal isOpen={createOpen} onClose={() => setCreateOpen(false)} onCreate={createTerm} />

      <ConfirmDialog
        open={!!archiveTarget}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          try {
            await archiveTerm(archiveTarget._id);
            setArchiveTarget(null);
            toastAfterClose('Term archived');
          } catch (err: any) {
            toast.error(err.message || 'Failed to archive term');
          }
        }}
        title="Archive this term?"
        destructive
        confirmText="Archive term"
        description={`This permanently moves "${archiveTarget?.academicYear} — ${archiveTarget?.name}" to legacy. All of its tracks will be archived and become read-only forever — this cannot be undone.`}
      />
    </PageRoot>
  );
}
