import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users, User as UserIcon, Search, CheckCircle, XCircle, GraduationCap,
  FileText, Maximize2, UserPlus, History, Eye, Filter, UserCheck, RotateCw, Inbox, Lock,
  CalendarClock,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { Modal } from '../../../components/ui/Modal';
import { MobileDetailSheet } from '../../../components/ui/MobileDetailSheet';
import { MobileFilterSheet } from '../../../components/ui/MobileFilterSheet';
import { EmptyState } from '../../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { TOUCH_TARGET_CLASS } from '../../../components/ui/responsive';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { toastAfterClose } from '../../../hooks/ui/toastAfterClose';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../../components/layout/PageEmptyRegion';
import { FacultyApplicationsPageSkeleton } from '../FacultyPageSkeletons';
import { FrozenRegion } from '../../../components/ui/FrozenRegion';
import { cn } from '../../../lib/utils';
import { useTracksWindowPhase } from '../../../hooks/useTracksWindowPhase';
import { ExtensionRequestsPanel } from './ExtensionRequestsPanel';
import { CarryForwardPanel } from './CarryForwardPanel';
import { FacultyJoinRequestsPanel } from './JoinRequestsPanel';

/**
 * P3 faculty triage (item 5, faculty side): search/sort/filter over incoming
 * applications, applicant profiles + group compositions, accept (with the
 * cascade + D14 ID on the server), reject with reason, cherry-pick students
 * into assigned projects, and group-size extension requests. The
 * application-phase meeting-request inbox lives on the standalone Meetings
 * page (sidebar) now, not as a sub-tab here.
 */

interface TriageApplication {
  _id: string;
  status: 'pending' | 'approved' | 'rejected' | 'released';
  semester: number;
  cgpa?: number;
  department: string;
  specialization?: string;
  researchAreas?: string[];
  createdAt: string;
  studentId?: { _id: string; name: string; email: string; studentId?: string; department?: string };
  groupId?: {
    _id: string;
    groupCode: string;
    groupName?: string;
    leaderId: { _id: string; name: string; email: string; studentId?: string };
    members: Array<{ _id: string; name: string; email: string; studentId?: string; cgpa?: number; department?: string; specialisation?: string }>;
  };
  projectId: { _id: string; title: string; brief?: string };
  /** Authoritative "already assigned to a project" — true regardless of THIS
   * application's own status, since the group/student can be assigned via a
   * different application entirely (a stale rejected/released card). */
  alreadyAssigned: boolean;
}

interface FacultyProject {
  _id: string;
  projectId: string;
  title: string;
  status: string;
  trackId: string;
}

type Tab = 'applications' | 'join-requests' | 'extensions' | 'carry-forward';

const TABS: Tab[] = ['applications', 'join-requests', 'extensions', 'carry-forward'];

const APPLICATION_STATUS_LABEL: Record<TriageApplication['status'], string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  released: 'Released',
};

export function FacultyApplicationsPage() {
  const queryClient = useQueryClient();
  // P9A.5 deep link (e.g. `?status=pending` from the faculty home "pending
  // applications" card): read once on mount to seed the initial filters.
  const [searchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<Tab>(paramTab && TABS.includes(paramTab as Tab) ? (paramTab as Tab) : 'applications');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [projectFilter, setProjectFilter] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [decision, setDecision] = useState<{ app: TriageApplication; action: 'accept' | 'reject' } | null>(null);
  const [reason, setReason] = useState('');
  const [pickTarget, setPickTarget] = useState<{ student: { _id: string; name: string }; trackId?: string } | null>(null);

  const { data: applications, isLoading, isError, refetch } = useQuery({
    queryKey: ['faculty-applications', status, projectFilter],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (status && status !== 'all') params.status = status;
      if (projectFilter) params.projectId = projectFilter;
      const res = await api.get<TriageApplication[]>('/applications/faculty', params);
      if (!res.success) throw new Error(res.error?.message || 'Failed to load applications');
      return res.data ?? [];
    },
  });

  const { data: myProjects } = useQuery({
    queryKey: ['faculty-projects-list'],
    queryFn: async () => {
      const res = await api.get<FacultyProject[]>('/projects/faculty');
      return res.success ? (res.data ?? []) : [];
    },
  });

  // Same queryKey FacultyJoinRequestsPanel uses — react-query dedupes/shares
  // the cache, so this just reads the count for the tab badge without a
  // second network round-trip once that panel has also fetched.
  const { data: joinRequests, isLoading: joinRequestsLoading } = useQuery({
    queryKey: ['faculty-join-requests'],
    queryFn: async () => {
      const res = await api.get<unknown[]>('/application-phase/join-requests/incoming');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const { data: extensionRequests, isLoading: extensionsLoading } = useQuery({
    queryKey: ['faculty-extension-requests'],
    queryFn: async () => {
      const res = await api.get<unknown[]>('/application-phase/extension-requests');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const { data: carryForwardRequests, isLoading: carryForwardLoading } = useQuery({
    queryKey: ['faculty-carry-forward-requests'],
    queryFn: async () => {
      const res = await api.get<unknown[]>('/application-phase/carry-forward/incoming');
      return res.success ? (res.data ?? []) : [];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ app, action }: { app: TriageApplication; action: 'accept' | 'reject' }) => {
      const res = action === 'accept'
        ? await api.post(`/applications/${app._id}/accept`, { projectId: app.projectId._id })
        : await api.post(`/applications/${app._id}/reject`, { reason: reason || undefined });
      if (!res.success) throw new Error(res.error?.message || `Failed to ${action}`);
      return res.data;
    },
    onSuccess: (_data, vars) => {
      toast.dismiss();
      setDecision(null);
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['faculty-applications'] });
      toastAfterClose(vars.action === 'accept'
        ? 'Application accepted — other applications on this project were released automatically'
        : 'Application rejected');
    },
    onError: (e: any) => toast.error(e?.message || 'Action failed'),
  });

  // Client-side free-text filter across names, emails and reg numbers.
  const filtered = useMemo(() => {
    if (!applications) return [];
    if (!q.trim()) return applications;
    const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const match = (u?: { name: string; email: string; studentId?: string }) =>
      !!u && (rx.test(u.name) || rx.test(u.email) || rx.test(u.studentId ?? ''));
    return applications.filter(a =>
      match(a.studentId) || match(a.groupId?.leaderId)
      || a.groupId?.members.some(match) || rx.test(a.projectId.title));
  }, [applications, q]);

  const {
    hasOpened: applicationPhaseStarted,
    isOpen: applicationWindowOpen,
    loading: applicationPhaseLoading,
  } = useTracksWindowPhase('application');

  const activeFilterCount = (status !== 'all' ? 1 : 0) + (projectFilter ? 1 : 0);
  const hasFilters = activeFilterCount > 0 || !!q.trim();
  // Window ran and every track's application window has since closed with no
  // applications received at all (not merely filtered to empty) — freeze the
  // Applications tab; the other tabs stay live.
  const applicationsFrozen =
    applicationPhaseStarted && !applicationWindowOpen
    && !hasFilters && (applications?.length ?? 0) === 0;
  const isApplicationsEmpty = (applications?.length ?? 0) === 0;
  const showApplicationsFilters = tab === 'applications' && (isApplicationsEmpty ? hasFilters : true);
  const initialLoading =
    (isLoading && applications === undefined)
    || (joinRequestsLoading && joinRequests === undefined)
    || (extensionsLoading && extensionRequests === undefined)
    || (carryForwardLoading && carryForwardRequests === undefined)
    || applicationPhaseLoading;

  const tabs: Array<{ key: Tab; label: string; icon: any; count?: number }> = [
    { key: 'applications', label: 'Applications', icon: FileText },
    { key: 'join-requests', label: 'Join requests', icon: UserCheck, count: joinRequests?.length },
    { key: 'extensions', label: 'Size extensions', icon: Maximize2 },
    { key: 'carry-forward', label: 'Carry-forward', icon: History },
  ];

  // Edge-fade scroll hint for the tab row (same convention as the student
  // ApplicationWorkspace tab bar) — the row no longer wraps to a second
  // line, it scrolls, with a gradient hint on whichever edge(s) still have
  // more tabs to reveal.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const updateScrollHints = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollHints();
    el.addEventListener('scroll', updateScrollHints, { passive: true });
    window.addEventListener('resize', updateScrollHints);
    return () => {
      el.removeEventListener('scroll', updateScrollHints);
      window.removeEventListener('resize', updateScrollHints);
    };
    // initialLoading: the tab row (and scrollRef's DOM node) doesn't exist yet
    // while FacultyApplicationsPageSkeleton is rendered — this effect must
    // re-run once loading finishes and the real element actually mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateScrollHints, initialLoading]);
  const tabButtonRefs = useRef<Partial<Record<Tab, HTMLButtonElement>>>({});
  useEffect(() => {
    tabButtonRefs.current[tab]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [tab]);

  if (initialLoading) return <FacultyApplicationsPageSkeleton />;

  if (isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load applications"
            description="Something went wrong while fetching your applications."
            action={
              <Button onClick={() => refetch()} className="gap-2">
                <RotateCw className="h-4 w-4" /> Retry
              </Button>
            }
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (!applicationPhaseStarted) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={Lock}
            subtitle="Applications"
            title="Applications aren't open yet"
            description="You'll be able to review student applications once the application window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
      <PageHeader title="Applications" />

      <div className="flex min-h-0 flex-1 flex-col lg:px-6 lg:pb-6">
        <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col space-y-6">
          <div className="relative border-b border-border">
            <div ref={scrollRef} className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-2">
              {tabs.map(t => (
                <button
                  key={t.key}
                  ref={el => { if (el) tabButtonRefs.current[t.key] = el; }}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150',
                    tab === t.key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  <t.icon className="h-4 w-4" /> {t.label}
                  {typeof t.count === 'number' && t.count > 0 && <Badge variant="secondary" size="sm">{t.count}</Badge>}
                </button>
              ))}
            </div>
            {canScrollLeft && (
              <div className="pointer-events-none absolute top-0 bottom-2 left-0 w-8 bg-gradient-to-r from-surface to-transparent" />
            )}
            {canScrollRight && (
              <div className="pointer-events-none absolute top-0 bottom-2 right-0 w-8 bg-gradient-to-l from-surface to-transparent" />
            )}
          </div>

          {tab === 'join-requests' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <FacultyJoinRequestsPanel />
            </div>
          )}
          {tab === 'extensions' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <ExtensionRequestsPanel myProjects={myProjects ?? []} />
            </div>
          )}
          {tab === 'carry-forward' && (
            <div className="flex min-h-0 flex-1 flex-col">
              <CarryForwardPanel />
            </div>
          )}

          {tab === 'applications' && (
            <FrozenRegion
              active={applicationsFrozen}
              overlay={
                <EmptyState
                  variant="empty"
                  theme="amber"
                  size="lg"
                  icon={CalendarClock}
                  subtitle="Applications"
                  title="Application window ended"
                  description="The application window has closed and you didn't receive any applications this term."
                  subDescription="Please contact your coordinator or the administrator for assistance."
                  className="bg-surface shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]"
                />
              }
            >
            <div className="flex min-h-0 flex-1 flex-col space-y-6">
              {showApplicationsFilters && (
                <SurfaceCard static className="border-border/80 bg-surfaceAlt/40 p-4">
                <div className="flex items-center gap-3">
                  <div className="relative min-w-0 flex-1 xl:flex-initial">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="w-full border-border bg-surface pl-9 xl:w-64" placeholder="Search applicants or projects…" value={q} onChange={e => setQ(e.target.value)} />
                  </div>

                  <div className="hidden items-center gap-3 xl:flex">
                    <Select value={status} onValueChange={setStatus}>
                      <SelectTrigger className="h-10 w-[140px] border-border bg-surface">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="rejected">Rejected</SelectItem>
                        <SelectItem value="released">Released</SelectItem>
                        <SelectItem value="all">All statuses</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={projectFilter || 'all'} onValueChange={(val) => setProjectFilter(val === 'all' ? '' : val)}>
                      <SelectTrigger className="h-10 w-[200px] border-border bg-surface">
                        <SelectValue placeholder="All my projects" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All my projects</SelectItem>
                        {myProjects?.map(p => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    className="xl:hidden h-10 px-3 flex-shrink-0 relative"
                    onClick={() => setMobileFiltersOpen(true)}
                    aria-label="Open filters"
                  >
                    <Filter className="h-4 w-4" />
                    {activeFilterCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                </div>
              </SurfaceCard>
              )}

              {showApplicationsFilters && (
              <MobileFilterSheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
                title="Filter applications"
                onApply={() => setMobileFiltersOpen(false)}
                onClear={() => { setStatus('all'); setProjectFilter(''); }}
                categories={[
                  {
                    id: 'status',
                    label: 'Status',
                    type: 'radio',
                    value: status,
                    onChange: setStatus,
                    options: [
                      { value: 'pending', label: 'Pending' },
                      { value: 'approved', label: 'Approved' },
                      { value: 'rejected', label: 'Rejected' },
                      { value: 'released', label: 'Released' },
                      { value: 'all', label: 'All statuses' },
                    ],
                  },
                  {
                    id: 'project',
                    label: 'Project',
                    type: 'radio',
                    value: projectFilter || 'all',
                    onChange: (v) => setProjectFilter(v === 'all' ? '' : v),
                    options: [
                      { value: 'all', label: 'All my projects' },
                      ...(myProjects ?? []).map(p => ({ value: p._id, label: p.title })),
                    ],
                  },
                ]}
              />
              )}

              {filtered.length === 0 && (
                <PageEmptyRegion variant="belowHeader" className="flex-1">
                  <DashedEmptyRegion
                    size="lg"
                    variant={hasFilters ? 'filtered-out' : 'empty'}
                    icon={hasFilters ? undefined : Inbox}
                    title={hasFilters ? 'No applications match your filters' : 'No applications yet'}
                    description={hasFilters
                      ? 'Try adjusting your search or filters, or clear them to see all applications.'
                      : 'When students apply to your projects, they will appear here for you to review.'}
                    action={hasFilters ? (
                      <Button variant="outline" onClick={() => { setQ(''); setStatus('all'); setProjectFilter(''); }}>
                        Clear filters
                      </Button>
                    ) : undefined}
                  />
                </PageEmptyRegion>
              )}

              <div className="space-y-3">
                {filtered.map(app => (
                  <ApplicationCard
                    key={app._id}
                    app={app}
                    onAccept={() => setDecision({ app, action: 'accept' })}
                    onReject={() => setDecision({ app, action: 'reject' })}
                    onPickStudent={student => setPickTarget({ student })}
                  />
                ))}
              </div>
            </div>
            </FrozenRegion>
          )}
        </div>
      </div>

      <Dialog open={decision !== null} onOpenChange={v => !v && setDecision(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {decision?.action === 'accept' ? 'Accept this application?' : 'Reject this application?'}
            </DialogTitle>
            <DialogDescription>
              {decision?.action === 'accept'
                ? 'Accepting assigns the official project ID, locks the project, and automatically releases every other pending application on it (applicants are notified and regain their quota).'
                : 'The applicant(s) will be notified and can re-apply elsewhere within their quota.'}
            </DialogDescription>
          </DialogHeader>
          {decision?.action === 'reject' && (
            <div>
              <Label htmlFor="reject-reason">Reason (optional, shared with the applicant)</Label>
              <Textarea id="reject-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={3} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDecision(null)}>Cancel</Button>
            <Button
              variant={decision?.action === 'accept' ? 'primary' : 'destructive'}
              loading={decide.isPending}
              onClick={() => decision && decide.mutate(decision)}
            >
              {decision?.action === 'accept' ? 'Accept application' : 'Reject application'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pickTarget && (
        <CherryPickDialog
          student={pickTarget.student}
          myProjects={(myProjects ?? []).filter(p => p.status === 'assigned')}
          onClose={() => setPickTarget(null)}
        />
      )}
    </StudentPageRoot>
  );
}

function applicantLabel(app: TriageApplication): string {
  return app.groupId ? (app.groupId.groupName || app.groupId.groupCode) : (app.studentId?.name ?? 'Unknown applicant');
}

function compactMeta(app: TriageApplication): string {
  return app.specialization ? `${app.department} (${app.specialization})` : app.department;
}

/** Institution-agnostic shortening: reuse an existing trailing "(ACRONYM)" if
 * the text already has one (e.g. "Internet of things (IoT)" -> "IoT"),
 * otherwise fall back to initials of the significant words (e.g. "Computer
 * Science and Engineering" -> "CSE") — never a hardcoded department/track
 * lookup table, since those aren't allowed to be institution-specific. */
function abbreviate(text: string): string {
  const paren = text.match(/\(([^()]{2,12})\)\s*$/);
  if (paren) return paren[1];
  const skip = new Set(['and', 'of', 'the', 'in', 'for', 'to', '&']);
  const initials = text
    .split(/\s+/)
    .filter(w => w && !skip.has(w.toLowerCase()))
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('');
  return initials || text;
}

function compactMetaMobile(app: TriageApplication): string {
  const deptShort = abbreviate(app.department);
  const specShort = app.specialization ? abbreviate(app.specialization) : undefined;
  return specShort ? `${deptShort} (${specShort})` : deptShort;
}

/**
 * D9.3 redesign — the resting-state card only shows identity + status +
 * actions, project + compact meta, and up to 2 tags ("+N more" opens the
 * details modal instead of growing the card). Group composition, full
 * member profiles/CGPA/IDs and per-member "Pick" actions live entirely in
 * the details modal now — no more inline "Show/Hide group composition"
 * accordion pushing every other card down the page.
 */
function ApplicationCard({ app, onAccept, onReject, onPickStudent }: {
  app: TriageApplication;
  onAccept: () => void;
  onReject: () => void;
  onPickStudent: (student: { _id: string; name: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile(1024);
  const isGroup = !!app.groupId;
  const tags = app.researchAreas ?? [];
  const visibleTags = tags.slice(0, 2);
  const hiddenTagCount = tags.length - visibleTags.length;
  const canPickSolo = !isGroup && !!app.studentId;
  const pickDisabled = app.status === 'approved' || app.alreadyAssigned;
  const pickDisabledReason = 'Already assigned to a project';

  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };

  const detailContent = (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-text">{app.projectId.title}</p>
          <p className="mt-0.5 text-xs text-textSecondary">
            Applied {new Date(app.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </p>
        </div>
        <StatusBadge status={app.status} />
      </div>

      {isGroup ? (
        <div>
          <p className="mb-2 text-xs font-medium text-textSecondary">
            Group roster · {app.groupId!.members.length} members
          </p>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {app.groupId!.members.map(m => (
              <li key={m._id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                    <span className="truncate">{m.name}</span>
                    {app.groupId!.leaderId._id === m._id && <Badge variant="outline" size="sm" className="shrink-0">Leader</Badge>}
                  </p>
                  <p className="mt-0.5 break-words text-xs text-textSecondary">
                    {m.email}{m.studentId ? ` · ${m.studentId}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-textSecondary">
                    {m.department ?? '—'}{m.cgpa !== undefined ? ` · CGPA ${m.cgpa}` : ''}
                  </p>
                </div>
                <span className="shrink-0" title={pickDisabled ? pickDisabledReason : undefined}>
                  <Button size="sm" variant="outline" disabled={pickDisabled} onClick={() => onPickStudent(m)}>
                    <UserPlus className="mr-1 h-3.5 w-3.5" /> Pick
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-xl border border-border p-3">
          <p className="text-sm font-medium text-text">{app.studentId?.name}</p>
          <p className="mt-1 break-all text-xs text-textSecondary">{app.studentId?.email}</p>
          <p className="mt-1 text-xs text-textSecondary">
            {app.studentId?.studentId ? `${app.studentId.studentId} · ` : ''}
            {app.department}{app.specialization ? ` (${app.specialization})` : ''}
          </p>
          <p className="mt-1 text-xs text-textSecondary">
            Semester {app.semester}{app.cgpa !== undefined ? ` · CGPA ${app.cgpa}` : ''}
          </p>
        </div>
      )}

      {tags.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-textSecondary">Interests</p>
          <div className="flex flex-wrap gap-1.5">
            {tags.map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
          </div>
        </div>
      )}
    </div>
  );

  const footerActions = (app.status === 'pending' || canPickSolo) && (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      {canPickSolo && (
        <span className="sm:mr-auto" title={pickDisabled ? pickDisabledReason : undefined}>
          <Button variant="outline" disabled={pickDisabled} onClick={() => onPickStudent(app.studentId!)}>
            <UserPlus className="mr-1 h-4 w-4" /> Pick into one of my projects
          </Button>
        </span>
      )}
      {app.status === 'pending' && (
        <>
          <Button variant="outline" onClick={() => { setOpen(false); onReject(); }}>
            <XCircle className="mr-1 h-4 w-4" /> Reject
          </Button>
          <Button variant="primary" onClick={() => { setOpen(false); onAccept(); }}>
            <CheckCircle className="mr-1 h-4 w-4" /> Accept
          </Button>
        </>
      )}
    </div>
  );

  return (
    <>
      <SurfaceCard className="p-5">
        <div
          className="cursor-pointer"
          onClick={() => setOpen(true)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setOpen(true);
            }
          }}
          role="button"
          tabIndex={0}
        >
        {/* Identity row: name/group (+ member count) on the left, status pill
            + Eye pinned far right — both always share this row at every
            viewport width. Accept/Reject join them here at `lg:`+; below
            that they move to the card's own footer action bar instead. */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              {isGroup ? <Users className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
            </div>
            <h3 className="max-w-full truncate text-base font-semibold text-text">{applicantLabel(app)}</h3>
            {isGroup && <Badge variant="secondary" size="sm" className="shrink-0">{app.groupId!.members.length} members</Badge>}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge status={app.status} />
            {app.status === 'pending' && (
              <div className="hidden shrink-0 items-center gap-2 lg:flex">
                <Button size="sm" variant="primary" onClick={stop(onAccept)}>
                  <CheckCircle className="mr-1 h-4 w-4" /> Accept
                </Button>
                <Button size="sm" variant="outline" onClick={stop(onReject)}>
                  <XCircle className="mr-1 h-4 w-4" /> Reject
                </Button>
              </div>
            )}
            <Button
              size="icon"
              variant="outline"
              className={cn(TOUCH_TARGET_CLASS, 'rounded-full')}
              onClick={stop(() => setOpen(true))}
              aria-label="View details"
              title="View details"
            >
              <Eye className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-1.5 space-y-1.5">
          <p className="truncate text-sm font-medium text-text">{app.projectId.title}</p>
          <p className="truncate text-xs text-textSecondary">
            <span className="lg:hidden">{compactMetaMobile(app)}</span>
            <span className="hidden lg:inline">{compactMeta(app)}</span>
          </p>
          {tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleTags.map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
              {hiddenTagCount > 0 && (
                <button
                  type="button"
                  onClick={stop(() => setOpen(true))}
                  className="rounded-full bg-surfaceAlt px-2.5 py-1 text-xs font-medium text-textSecondary transition-colors hover:bg-border/60"
                >
                  +{hiddenTagCount} more
                </button>
              )}
            </div>
          )}
        </div>

        {/* Mobile/tablet footer action bar (<lg:) — Eye already lives in the
            header row above at every width, so this is Accept/Reject only. */}
        {app.status === 'pending' && (
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-border pt-3 lg:hidden">
            <Button variant="outline" className="min-h-[40px] px-4" onClick={stop(onReject)}>
              <XCircle className="mr-1 h-4 w-4" /> Reject
            </Button>
            <Button variant="primary" className="min-h-[40px] px-4" onClick={stop(onAccept)}>
              <CheckCircle className="mr-1 h-4 w-4" /> Accept
            </Button>
          </div>
        )}
        </div>
      </SurfaceCard>

      {isMobile ? (
        <MobileDetailSheet open={open} onOpenChange={setOpen} title={applicantLabel(app)} footer={footerActions || undefined}>
          {detailContent}
        </MobileDetailSheet>
      ) : (
        <Modal isOpen={open} onClose={() => setOpen(false)} title={applicantLabel(app)} size="lg">
          {detailContent}
          {footerActions && <div className="mt-6 border-t border-border pt-4">{footerActions}</div>}
        </Modal>
      )}
    </>
  );
}

function StatusBadge({ status }: { status: TriageApplication['status'] }) {
  const variant = status === 'pending' ? 'warning'
    : status === 'approved' ? 'success'
    : status === 'rejected' ? 'error' : 'secondary';
  return <Badge variant={variant} size="sm" className="shrink-0">{APPLICATION_STATUS_LABEL[status]}</Badge>;
}

/** Item 6 — faculty cherry-pick: invite an individual student into an assigned project. */
function CherryPickDialog({ student, myProjects, onClose }: {
  student: { _id: string; name: string };
  myProjects: FacultyProject[];
  onClose: () => void;
}) {
  const [projectId, setProjectId] = useState('');
  const [message, setMessage] = useState('');
  const queryClient = useQueryClient();

  const send = useMutation({
    mutationFn: async () => {
      const project = myProjects.find(p => p._id === projectId);
      if (!project) throw new Error('Pick a project');
      const res = await api.post('/application-phase/join-requests', {
        kind: 'faculty-pick',
        trackId: project.trackId,
        targetUserId: student._id,
        targetProjectId: project._id,
        message: message || undefined,
      });
      if (!res.success) throw new Error(res.error?.message || 'Failed to send invitation');
      return res.data;
    },
    onSuccess: () => {
      toast.success(`Invitation sent to ${student.name} — they and the current team must accept`);
      onClose();
    },
    onError: (e: any) => {
      toast.error(e?.message || 'Failed to send invitation');
      // The most common failure here is the student having been accepted
      // elsewhere since this list was fetched (TARGET_ASSIGNED/STATE_CHANGED)
      // — refresh so the card reflects that instead of inviting a retry.
      queryClient.invalidateQueries({ queryKey: ['faculty-applications'] });
    },
  });

  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <GraduationCap className="mr-2 inline h-5 w-5" />
            Pick {student.name} into a project
          </DialogTitle>
          <DialogDescription>
            The student (and the project's current team) must consent. Group size limits still apply.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label>Assigned project</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="mt-1 w-full"><SelectValue placeholder="Choose a project…" /></SelectTrigger>
              <SelectContent>
                {myProjects.map(p => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}
              </SelectContent>
            </Select>
            {myProjects.length === 0 && (
              <p className="mt-1 text-xs text-warning">You have no assigned projects yet — accept a group first.</p>
            )}
          </div>
          <div>
            <Label htmlFor="pick-msg">Message (optional)</Label>
            <Textarea id="pick-msg" value={message} onChange={e => setMessage(e.target.value)} maxLength={500} rows={2} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!projectId || send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? 'Sending…' : 'Send invitation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
