import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users, User as UserIcon, Search, CheckCircle, XCircle, GraduationCap,
  FileText, CalendarClock, Maximize2, UserPlus, History,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { DashboardPageSkeleton } from '../../../components/common/DashboardSkeletons';
import { cn } from '../../../lib/utils';
import { MeetingInbox } from './MeetingInbox';
import { ExtensionRequestsPanel } from './ExtensionRequestsPanel';
import { CarryForwardPanel } from './CarryForwardPanel';

/**
 * P3 faculty triage (item 5, faculty side): search/sort/filter over incoming
 * applications, applicant profiles + group compositions, accept (with the
 * cascade + D14 ID on the server), reject with reason, cherry-pick students
 * into assigned projects, group-size extension requests and the
 * application-phase meeting-request inbox.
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
    members: Array<{ _id: string; name: string; email: string; studentId?: string }>;
    memberData?: Array<{ userId: string; cgpa?: number; department?: string; specialization?: string; researchAreas?: string[] }>;
  };
  projectId: { _id: string; title: string; brief?: string };
}

interface FacultyProject {
  _id: string;
  projectId: string;
  title: string;
  status: string;
  trackId: string;
}

type Tab = 'applications' | 'meetings' | 'extensions' | 'carry-forward';

const TABS: Tab[] = ['applications', 'meetings', 'extensions', 'carry-forward'];

export function FacultyApplicationsPage() {
  const queryClient = useQueryClient();
  // P9A.5 deep link (e.g. `?status=pending` from the faculty home "pending
  // applications" card): read once on mount to seed the initial filters.
  const [searchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<Tab>(paramTab && TABS.includes(paramTab as Tab) ? (paramTab as Tab) : 'applications');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') || 'pending');
  const [projectFilter, setProjectFilter] = useState('');
  const [decision, setDecision] = useState<{ app: TriageApplication; action: 'accept' | 'reject' } | null>(null);
  const [reason, setReason] = useState('');
  const [pickTarget, setPickTarget] = useState<{ student: { _id: string; name: string }; trackId?: string } | null>(null);

  const { data: applications, isLoading } = useQuery({
    queryKey: ['faculty-applications', status, projectFilter],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (status && status !== 'all') params.status = status;
      if (projectFilter) params.projectId = projectFilter;
      const res = await api.get<TriageApplication[]>('/applications/faculty', params);
      return res.success ? (res.data ?? []) : [];
    },
  });

  const { data: myProjects } = useQuery({
    queryKey: ['faculty-projects-list'],
    queryFn: async () => {
      const res = await api.get<FacultyProject[]>('/projects/faculty');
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
      toast.success(vars.action === 'accept'
        ? 'Application accepted — other applications on this project were released automatically'
        : 'Application rejected');
      queryClient.invalidateQueries({ queryKey: ['faculty-applications'] });
      setDecision(null);
      setReason('');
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

  if (isLoading) return <DashboardPageSkeleton />;

  const tabs: Array<{ key: Tab; label: string; icon: any }> = [
    { key: 'applications', label: 'Applications', icon: FileText },
    { key: 'meetings', label: 'Meeting requests', icon: CalendarClock },
    { key: 'extensions', label: 'Size extensions', icon: Maximize2 },
    { key: 'carry-forward', label: 'Carry-forward', icon: History },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Applications</h1>
        <p className="text-sm text-muted-foreground">Triage applications to your projects.</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition',
              tab === t.key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'meetings' && <MeetingInbox />}
      {tab === 'extensions' && <ExtensionRequestsPanel myProjects={myProjects ?? []} />}
      {tab === 'carry-forward' && <CarryForwardPanel />}

      {tab === 'applications' && (
        <>
          <GlassCard className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder="Search applicants or projects…" value={q} onChange={e => setQ(e.target.value)} />
              </div>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-[140px] h-10 bg-background">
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
              <Select value={projectFilter} onValueChange={(val) => setProjectFilter(val === 'all' ? '' : val)}>
                <SelectTrigger className="w-[200px] h-10 bg-background">
                  <SelectValue placeholder="All my projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All my projects</SelectItem>
                  {myProjects?.map(p => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </GlassCard>

          {filtered.length === 0 && (
            <GlassCard className="p-8 text-center">
              <p className="text-sm text-muted-foreground">No applications match.</p>
            </GlassCard>
          )}

          {filtered.map(app => (
            <ApplicationCard
              key={app._id}
              app={app}
              onAccept={() => setDecision({ app, action: 'accept' })}
              onReject={() => setDecision({ app, action: 'reject' })}
              onPickStudent={student => setPickTarget({ student })}
            />
          ))}
        </>
      )}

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
              disabled={decide.isPending}
              onClick={() => decision && decide.mutate(decision)}
            >
              {decide.isPending ? 'Working…' : decision?.action === 'accept' ? 'Accept application' : 'Reject application'}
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
    </div>
  );
}

function ApplicationCard({ app, onAccept, onReject, onPickStudent }: {
  app: TriageApplication;
  onAccept: () => void;
  onReject: () => void;
  onPickStudent: (student: { _id: string; name: string }) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const isGroup = !!app.groupId;
  const memberData = new Map((app.groupId?.memberData ?? []).map(m => [m.userId, m]));

  return (
    <GlassCard className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {isGroup ? <Users className="h-4 w-4 text-primary" /> : <UserIcon className="h-4 w-4 text-primary" />}
            <h3 className="truncate font-semibold">
              {isGroup
                ? `${app.groupId!.groupName || app.groupId!.groupCode} (${app.groupId!.members.length} members)`
                : app.studentId?.name}
            </h3>
            <StatusBadge status={app.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            → {app.projectId.title}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {app.department}{app.specialization ? ` · ${app.specialization}` : ''} · Semester {app.semester}
            {app.cgpa !== undefined ? ` · CGPA ${app.cgpa}` : ''}
            · Applied {new Date(app.createdAt).toLocaleDateString()}
          </p>
          {app.researchAreas && app.researchAreas.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {app.researchAreas.map(a => <Badge key={a} variant="outline" size="sm">{a}</Badge>)}
            </div>
          )}
        </div>

        {app.status === 'pending' && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="primary" onClick={onAccept}>
              <CheckCircle className="mr-1 h-4 w-4" /> Accept
            </Button>
            <Button size="sm" variant="outline" onClick={onReject}>
              <XCircle className="mr-1 h-4 w-4" /> Reject
            </Button>
          </div>
        )}
      </div>

      {isGroup && (
        <div className="mt-3">
          <button
            type="button"
            className="text-sm text-primary underline-offset-2 hover:underline"
            onClick={() => setExpanded(v => !v)}
          >
            {expanded ? 'Hide' : 'Show'} group composition
          </button>
          {expanded && (
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
              {app.groupId!.members.map(m => {
                const details = memberData.get(m._id);
                return (
                  <li key={m._id} className="flex items-center justify-between p-3">
                    <div>
                      <p className="text-sm font-medium">
                        {m.name}
                        {app.groupId!.leaderId._id === m._id && <Badge variant="outline" size="sm" className="ml-2">Leader</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {m.email}{m.studentId ? ` · ${m.studentId}` : ''}
                        {details?.department ? ` · ${details.department}` : ''}
                        {details?.cgpa !== undefined ? ` · CGPA ${details.cgpa}` : ''}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => onPickStudent(m)}>
                      <UserPlus className="mr-1 h-3.5 w-3.5" /> Pick
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {!isGroup && app.studentId && app.status !== 'approved' && (
        <div className="mt-3">
          <Button size="sm" variant="outline" onClick={() => onPickStudent(app.studentId!)}>
            <UserPlus className="mr-1 h-3.5 w-3.5" /> Pick into one of my projects
          </Button>
        </div>
      )}
    </GlassCard>
  );
}

function StatusBadge({ status }: { status: TriageApplication['status'] }) {
  const variant = status === 'pending' ? 'warning'
    : status === 'approved' ? 'success'
    : status === 'rejected' ? 'error' : 'secondary';
  return <Badge variant={variant} size="sm">{status}</Badge>;
}

/** Item 6 — faculty cherry-pick: invite an individual student into an assigned project. */
function CherryPickDialog({ student, myProjects, onClose }: {
  student: { _id: string; name: string };
  myProjects: FacultyProject[];
  onClose: () => void;
}) {
  const [projectId, setProjectId] = useState('');
  const [message, setMessage] = useState('');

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
    onError: (e: any) => toast.error(e?.message || 'Failed to send invitation'),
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
            <select
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={projectId}
              onChange={e => setProjectId(e.target.value)}
            >
              <option value="">Choose a project…</option>
              {myProjects.map(p => <option key={p._id} value={p._id}>{p.title}</option>)}
            </select>
            {myProjects.length === 0 && (
              <p className="mt-1 text-xs text-amber-600">You have no assigned projects yet — accept a group first.</p>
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
