import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Video, Calendar, Users, Clock, XCircle, FileText, MapPin, AlertCircle, RotateCcw, Eye, Upload, Lock, CalendarPlus, Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from 'sonner';

import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Avatar, AvatarGroup } from '../../components/ui/Avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../../components/ui/dropdown-menu';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { MeetingDateTimePicker } from '../../components/ui/MeetingDateTimePicker';
import { MeetingTypeFilter, MeetingTypeFilterValue } from '../../components/meetings/MeetingTypeFilter';
import { MomPdfViewer } from '../../components/meetings/MomPdfViewer';
import { MeetingsPageSkeleton } from './StudentPageSkeletons';
import { validatePDF, formatFileSize } from '../../utils/fileValidator';
import { formatMeetingTime } from '../../utils/meetingFormat';
import { cn } from '../../utils/cn';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import { DurationInput } from '../../components/ui/DurationInput';
import {
  useStudentMeetings, useScheduleInternalMeeting,
  useCancelMeeting, useRequestReschedule, useSubmitMom, useEndInternalMeeting, MeetingRecord,
} from '../../hooks/api/useMeetings';
import { useFormGuard } from '../../contexts/FormGuardContext';
import { useDraftForm } from '../../hooks/useDraftForm';
import { useMyMeetingRequests } from './application/hooks';
import { MeetingRequestDialog } from './application/MeetingRequests';
import type { MeetingRequestInfo } from './application/types';

const STATUS_LABEL: Record<string, string> = {
  scheduled: 'Scheduled',
  ended: 'Awaiting MoM',
  'mom-submitted': 'Under Faculty Review',
  approved: 'Approved',
  rejected: 'Changes Requested',
  cancelled: 'Cancelled',
};

/**
 * Redesigned around flat single-layer cards (matching the Marketplace
 * redesign) instead of the old fragmented "card inside card" layout. The
 * application-phase meeting-request status (pending/counter-proposed) is
 * folded directly into the Faculty mentor meetings section here — one list,
 * one source of truth — rather than a separate panel that could contradict
 * an "empty" state right below it.
 */
export function MeetingsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = (user as any)?._id || (user as any)?.id;

  const { isGroupMember: inGroup, isLeader, trackId, faculty, initializing: trackInitializing } = useStudentTrackData();
  const meetingsQuery = useStudentMeetings(!!user);
  const meetings = meetingsQuery.data ?? [];

  const { hasOpened, loading: windowsLoading } = useTrackWindows(trackId);
  const applicationWindowOpen = hasOpened('application');
  const meetingsUnlocked = !windowsLoading && applicationWindowOpen;

  const scheduleInternal = useScheduleInternalMeeting();
  const cancelMeeting = useCancelMeeting();
  const endInternalMeeting = useEndInternalMeeting();
  const requestReschedule = useRequestReschedule();
  const meetingRequestsQuery = useMyMeetingRequests(trackId);
  const requests = meetingRequestsQuery.data ?? [];
  const openRequests = requests.filter(r => r.status === 'pending' || r.status === 'counter-proposed');
  const closedRequests = requests.filter(r => r.status === 'declined' || r.status === 'cancelled');

  const [showInternalModal, setShowInternalModal] = useState(false);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [momMeeting, setMomMeeting] = useState<MeetingRecord | null>(null);
  const [momViewer, setMomViewer] = useState<{ meetingId: string; variant: 'draft' | 'signed'; title: string } | null>(null);

  const [rescheduleMeeting, setRescheduleMeeting] = useState<MeetingRecord | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState<Date | undefined>(undefined);

  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming');
  const [typeFilter, setTypeFilter] = useState<MeetingTypeFilterValue>('all');

  const [internalForm, setInternalForm] = useState({
    meetingDate: '',
    meetUrl: '',
    mode: 'online' as 'online' | 'in-person',
    location: '',
    durationMinutes: 30,
  });

  const supervisorMeetings = meetings.filter(m => m.type !== 'internal');
  const internalMeetings = meetings.filter(m => m.type === 'internal');
  const activeSupervisor = supervisorMeetings.filter(m => ['scheduled', 'ended', 'mom-submitted', 'rejected'].includes(m.status));
  const activeInternal = internalMeetings.filter(m => m.status === 'scheduled');
  const pastSupervisor = supervisorMeetings.filter(m => ['approved', 'cancelled'].includes(m.status));
  const pastInternal = internalMeetings.filter(m => m.status === 'cancelled' || m.status === 'ended');

  const showFaculty = typeFilter !== 'internal';
  const showInternal = typeFilter !== 'faculty';
  const canSchedule = !!faculty || !!inGroup;
  const hasUpcomingContent = activeSupervisor.length > 0 || openRequests.length > 0 || activeInternal.length > 0;

  // Gate empties resolve from track + windows alone; only load meetings when scheduling is possible.
  const needsMeetingsData = meetingsUnlocked && canSchedule;
  const initializing = trackInitializing
    || windowsLoading
    || (needsMeetingsData && meetingsQuery.isLoading && !meetingsQuery.data)
    || (needsMeetingsData && meetingRequestsQuery.isLoading && !meetingRequestsQuery.data);

  // --- Schedule internal (group-only) -----------------------------------------

  const handleScheduleInternal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!internalForm.meetingDate) return toast.error('Please select a meeting date and time');

    scheduleInternal.mutate({
      meetingDate: new Date(internalForm.meetingDate).toISOString(),
      meetingLink: internalForm.meetUrl,
      mode: internalForm.mode,
      location: internalForm.location,
      durationMinutes: internalForm.durationMinutes,
    }, {
      onSuccess: () => {
        setShowInternalModal(false);
        setInternalForm({ meetingDate: '', meetUrl: '', mode: 'online', location: '', durationMinutes: 30 });
      },
    });
  };

  const cancelInternalMeeting = (meetingId: string) => {
    cancelMeeting.mutate({ meetingId });
  };

  const endInternal = (meetingId: string) => {
    endInternalMeeting.mutate({ meetingId });
  };

  // --- Reschedule -----------------------------------------------------------

  const submitReschedule = () => {
    if (!rescheduleMeeting || !rescheduleSlot || !rescheduleReason.trim()) {
      return toast.error('Please provide a reason and a proposed time');
    }
    requestReschedule.mutate({
      meetingId: rescheduleMeeting._id,
      reason: rescheduleReason.trim(),
      proposedSlot: { start: rescheduleSlot.toISOString() },
    }, {
      onSuccess: () => {
        setRescheduleMeeting(null);
        setRescheduleReason('');
        setRescheduleSlot(undefined);
      },
    });
  };

  if (initializing) return <MeetingsPageSkeleton />;

  // Full empty cards (no PageHeader / tabs) — same gate pattern as Submission/Assessment.
  if (!meetingsUnlocked) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="not-yet-open"
            theme="indigo"
            size="lg"
            icon={Lock}
            subtitle="Meetings"
            title="Meetings aren't open yet"
            description="You'll be able to schedule meetings with your faculty mentor and your group once the application window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  if (meetingsQuery.isError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load meetings"
            description="Something went wrong while fetching your meetings."
            action={<Button onClick={() => meetingsQuery.refetch()}>Retry</Button>}
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  // Application window has started but student can't schedule yet — page stays
  // active with an in-page empty (not a full chrome-less gate).
  if (meetingsUnlocked && !canSchedule && !hasUpcomingContent) {
    return (
      <StudentPageRoot>
        <PageHeader title="Meetings" />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <DashedEmptyRegion
              size="lg"
              icon={Calendar}
              title="Meetings unlock after project assignment"
              description="Once you're assigned a project (and in a group, for internal meetings), you can schedule faculty syncs and group meets here."
              action={
                <Button variant="primary" onClick={() => navigate('/dashboard/application')}>
                  Go to Application
                </Button>
              }
            />
          </div>
        </div>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
      <PageHeader
        title="Meetings"
        mobileAction={canSchedule ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" className="bg-primary text-primary-foreground shadow-sm hover:bg-primary/90" aria-label="Schedule meeting">
                <Plus className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={!inGroup} onClick={() => setShowInternalModal(true)}>
                <Users className="w-4 h-4 mr-2" /> Internal group meeting
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!faculty} onClick={() => setShowRequestModal(true)}>
                <CalendarPlus className="w-4 h-4 mr-2" /> Request faculty meeting
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : undefined}
        actions={canSchedule ? (
          <div className="hidden md:flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="bg-primary text-primary-foreground shadow-sm hover:bg-primary/90">
                  <Plus className="w-4 h-4 mr-2" /> Schedule Meeting
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!inGroup} onClick={() => setShowInternalModal(true)}>
                  <Users className="w-4 h-4 mr-2" /> Internal group meeting
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!faculty} onClick={() => setShowRequestModal(true)}>
                  <CalendarPlus className="w-4 h-4 mr-2" /> Request faculty meeting
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : undefined}
      />

      <div className="lg:px-6 lg:pb-6">
      <div className="max-w-6xl mx-auto space-y-6">
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'upcoming' | 'past')} className="w-full">
        <TabsList className="grid w-full grid-cols-2 lg:w-[320px] mb-6 p-1 bg-surfaceAlt rounded-xl">
          <TabsTrigger value="upcoming" className="data-[state=active]:bg-surface data-[state=active]:shadow-sm rounded-lg">Active Meetings</TabsTrigger>
          <TabsTrigger value="past" className="data-[state=active]:bg-surface data-[state=active]:shadow-sm rounded-lg">Meeting History</TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming" className="focus-visible:outline-none space-y-8">
          <>
              <MeetingTypeFilter value={typeFilter} onChange={setTypeFilter} />

              {showFaculty && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-text">Faculty mentor meetings</h2>
                  {activeSupervisor.length === 0 && openRequests.length === 0 ? (
                    faculty ? (
                      <DashedEmptyRow
                        text="No faculty meetings scheduled or pending yet."
                        actionLabel="Request meeting"
                        actionIcon={CalendarPlus}
                        onAction={() => setShowRequestModal(true)}
                      />
                    ) : null
                  ) : (
                    <div className="space-y-3">
                      {openRequests.map(r => (
                        <RequestCard key={r._id} request={r} />
                      ))}
                      {activeSupervisor.map(meeting => (
                        <SupervisorMeetingCard
                          key={meeting._id}
                          meeting={meeting}
                          isLeader={isLeader}
                          onReschedule={() => setRescheduleMeeting(meeting)}
                          onFillMom={() => setMomMeeting(meeting)}
                          onViewSignedMom={() => setMomViewer({ meetingId: meeting._id, variant: 'signed', title: 'Signed MoM' })}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {showInternal && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-text">Internal group meetings</h2>
                  {activeInternal.length === 0 ? (
                    inGroup ? (
                      <DashedEmptyRow
                        text="No active internal group meetings scheduled."
                        actionLabel="Schedule group meeting"
                        actionIcon={Users}
                        onAction={() => setShowInternalModal(true)}
                      />
                    ) : null
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {activeInternal.map(meeting => (
                        <InternalMeetingCard
                          key={meeting._id}
                          meeting={meeting}
                          canCancel={meeting.createdBy === userId}
                          onCancel={() => cancelInternalMeeting(meeting._id)}
                          onEnd={() => endInternal(meeting._id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
          </>
        </TabsContent>

        <TabsContent value="past" className="focus-visible:outline-none space-y-4">
          <MeetingTypeFilter value={typeFilter} onChange={setTypeFilter} />
          <HistoryList
            supervisor={showFaculty ? pastSupervisor : []}
            internal={showInternal ? pastInternal : []}
            requests={showFaculty ? closedRequests : []}
            onViewSignedMom={(meeting) => setMomViewer({ meetingId: meeting._id, variant: 'signed', title: 'Signed MoM' })}
          />
        </TabsContent>
      </Tabs>
      </div>
      </div>

      {/* REQUEST MEETING (SUPERVISOR) MODAL */}
      {faculty && trackId && (
        <MeetingRequestDialog
          open={showRequestModal}
          onClose={() => setShowRequestModal(false)}
          trackId={trackId}
          faculty={faculty}
        />
      )}

      {/* SCHEDULE INTERNAL MODAL */}
      <Dialog open={showInternalModal} onOpenChange={setShowInternalModal}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-xl">Schedule Internal Meeting</DialogTitle>
            <DialogDescription>Meet with your group members only — no minutes or attendance required.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleInternal} className="space-y-6 py-2">
            <div className="space-y-2">
              <Label>Date & Time</Label>
              <MeetingDateTimePicker
                value={internalForm.meetingDate ? new Date(internalForm.meetingDate) : undefined}
                onChange={(date) => setInternalForm({ ...internalForm, meetingDate: format(date, "yyyy-MM-dd'T'HH:mm:ss") })}
                placeholder="Pick date & time"
              />
            </div>
            <div className="space-y-2">
              <Label>Duration</Label>
              <DurationInput
                value={internalForm.durationMinutes}
                onChange={(durationMinutes) => setInternalForm({ ...internalForm, durationMinutes })}
              />
            </div>
            <div className="space-y-2">
              <Label>Meeting Link (optional)</Label>
              <Input placeholder="https://meet.google.com/..." value={internalForm.meetUrl} onChange={(e) => setInternalForm({ ...internalForm, meetUrl: e.target.value, mode: 'online' })} />
            </div>
            <div className="space-y-2">
              <Label>Or Location (optional)</Label>
              <Input placeholder="e.g. Library, Common Room..." value={internalForm.location} onChange={(e) => setInternalForm({ ...internalForm, location: e.target.value, mode: 'in-person' })} />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowInternalModal(false)}>Cancel</Button>
              <Button type="submit" className="bg-primary hover:bg-primary/90 text-primary-foreground min-w-[150px]" disabled={scheduleInternal.isPending}>
                {scheduleInternal.isPending ? 'Scheduling...' : 'Schedule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* RESCHEDULE MODAL */}
      <Dialog open={!!rescheduleMeeting} onOpenChange={(open) => !open && setRescheduleMeeting(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Request Reschedule</DialogTitle>
            <DialogDescription>The meeting stays at its original time unless your faculty approves this request.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Reason</Label>
              <Textarea value={rescheduleReason} onChange={(e) => setRescheduleReason(e.target.value)} placeholder="Why do you need to reschedule?" maxLength={500} />
            </div>
            <div className="space-y-2">
              <Label>Proposed Date & Time</Label>
              <MeetingDateTimePicker value={rescheduleSlot} onChange={setRescheduleSlot} placeholder="Pick a new date & time" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRescheduleMeeting(null)}>Cancel</Button>
            <Button className="bg-info hover:bg-info/90 text-white" onClick={submitReschedule} disabled={requestReschedule.isPending}>
              {requestReschedule.isPending ? 'Sending...' : 'Send Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MOM UPLOAD MODAL */}
      <Dialog open={!!momMeeting} onOpenChange={(open) => !open && setMomMeeting(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Minutes of Meeting</DialogTitle>
            <DialogDescription>
              Attendance was recorded by your faculty. Upload the MoM as a PDF — your faculty will review and digitally sign it.
            </DialogDescription>
          </DialogHeader>
          {momMeeting && (
            <MomUploadForm key={momMeeting._id} meeting={momMeeting} onClose={() => setMomMeeting(null)} />
          )}
        </DialogContent>
      </Dialog>

      {momViewer && (
        <MomPdfViewer
          meetingId={momViewer.meetingId}
          variant={momViewer.variant}
          title={momViewer.title}
          onClose={() => setMomViewer(null)}
        />
      )}
    </StudentPageRoot>
  );
}

/** Flat single-layer card shell shared by every meeting/request row on this page. */
function MeetingCardShell({ statusDot, statusLabel, statusTone, children }: {
  statusDot?: boolean;
  statusLabel: string;
  statusTone: 'emerald' | 'amber' | 'cyan' | 'red' | 'slate' | 'orange';
  children: React.ReactNode;
}) {
  const toneClasses: Record<string, string> = {
    emerald: 'bg-success/10 text-success border-success/20',
    amber: 'bg-warning/10 text-warning border-warning/20',
    cyan: 'bg-info/10 text-info border-info/20',
    red: 'bg-error/10 text-error border-error/20',
    slate: 'bg-surfaceAlt text-muted-foreground border-border',
    orange: 'bg-secondary/10 text-secondary border-secondary/20',
  };
  const dotClasses: Record<string, string> = {
    emerald: 'bg-success', amber: 'bg-warning', cyan: 'bg-info',
    red: 'bg-error', slate: 'bg-muted-foreground', orange: 'bg-secondary',
  };
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        <Badge variant="outline" className={cn('shrink-0 gap-1.5', toneClasses[statusTone])}>
          {statusDot !== false && <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[statusTone])} />}
          {statusLabel}
        </Badge>
      </div>
    </div>
  );
}

function PurposeQuote({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p className="mt-2 rounded-md bg-surfaceAlt px-3 py-2 text-xs italic text-textSecondary">
      “{text}”
    </p>
  );
}

/** A pending or counter-proposed application-phase request — folded into the Faculty section so it never contradicts an "empty" state below it. */
function RequestCard({ request }: { request: MeetingRequestInfo }) {
  const facultyName = typeof request.facultyId === 'object' ? request.facultyId.name : 'Faculty';
  return (
    <MeetingCardShell
      statusLabel={request.status === 'counter-proposed' ? 'Faculty proposed a new time' : 'Awaiting faculty response'}
      statusTone={request.status === 'counter-proposed' ? 'cyan' : 'amber'}
    >
      <div className="flex items-center gap-3">
        <Avatar name={facultyName} />
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-text">{facultyName}</h3>
          <p className="text-xs text-textSecondary">
            {request.proposedSlots.length} slot{request.proposedSlots.length === 1 ? '' : 's'} proposed
          </p>
        </div>
      </div>
      <PurposeQuote text={request.purpose} />
      {request.status === 'counter-proposed' && request.counterSlot && (
        <p className="mt-2 text-xs font-semibold text-info">
          New time: {formatMeetingTime(request.counterSlot.start)} — respond from this page to accept or propose another slot.
        </p>
      )}
    </MeetingCardShell>
  );
}

function SupervisorMeetingCard({ meeting, isLeader, onReschedule, onFillMom, onViewSignedMom }: {
  meeting: MeetingRecord;
  isLeader: boolean;
  onReschedule: () => void;
  onFillMom: () => void;
  onViewSignedMom: () => void;
}) {
  const canFillMom = isLeader && (meeting.status === 'ended' || meeting.status === 'rejected');
  const canReschedule = meeting.status === 'scheduled' && new Date(meeting.meetingDate) > new Date();
  const statusTone = (meeting.status === 'rejected' ? 'red'
    : meeting.status === 'mom-submitted' ? 'orange'
      : meeting.status === 'approved' ? 'emerald'
        : meeting.status === 'cancelled' ? 'slate' : 'cyan') as 'red' | 'orange' | 'emerald' | 'slate' | 'cyan';

  return (
    <MeetingCardShell statusLabel={STATUS_LABEL[meeting.status] || meeting.status} statusTone={statusTone}>
      <div className="flex items-center gap-3">
        <Avatar name={meeting.facultyId?.name} />
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-text">{meeting.facultyId?.name || 'Faculty mentor'}</h3>
          <p className="truncate text-xs text-textSecondary">{meeting.projectId?.title || 'Project meeting'}</p>
        </div>
      </div>
      <PurposeQuote text={meeting.purpose} />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-textSecondary">
        <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />{formatMeetingTime(meeting.meetingDate)}</span>
        {meeting.mode === 'online' ? (
          <span className="inline-flex items-center gap-1.5"><Video className="h-3.5 w-3.5" />Online</span>
        ) : (
          <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{meeting.location || 'In-person'}</span>
        )}
      </div>

      {meeting.status === 'rejected' && meeting.rejectionReason && (
        <div className="mt-2 rounded-md border border-error/20 bg-error/10 p-2.5 text-xs text-error">
          <div className="mb-1 flex items-center gap-1 font-semibold"><AlertCircle className="h-3 w-3" /> Faculty feedback</div>
          {meeting.rejectionReason}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {meeting.meetUrl && meeting.status === 'scheduled' && (
          <Button size="sm" variant="outline" className="border-info/30 text-info hover:bg-info/10" asChild>
            <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer">
              <Video className="w-3.5 h-3.5 mr-1.5" /> Join
            </a>
          </Button>
        )}
        {canReschedule && (
          <Button size="sm" variant="ghost" onClick={onReschedule}>
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Reschedule
          </Button>
        )}
        {canFillMom && (
          <Button size="sm" className="bg-success hover:bg-success/90 text-white" onClick={onFillMom}>
            <FileText className="w-3.5 h-3.5 mr-1.5" /> {meeting.status === 'rejected' ? 'Resubmit MoM' : 'Fill MoM'}
          </Button>
        )}
        {!isLeader && meeting.status === 'ended' && (
          <span className="py-1.5 text-xs text-textSecondary">Only the group leader can submit the MoM</span>
        )}
        {meeting.status === 'mom-submitted' && (
          <span className="py-1.5 text-xs font-medium text-secondary">MoM submitted — awaiting faculty review</span>
        )}
        {meeting.status === 'approved' && meeting.hasMomSignedPdf && (
          <Button size="sm" variant="outline" onClick={onViewSignedMom}>
            <Eye className="w-3.5 h-3.5 mr-1.5" /> View signed MoM
          </Button>
        )}
      </div>
    </MeetingCardShell>
  );
}

function InternalMeetingCard({ meeting, canCancel, onCancel, onEnd }: {
  meeting: MeetingRecord;
  canCancel: boolean;
  onCancel: () => void;
  onEnd: () => void;
}) {
  const names = (meeting.attendees ?? []).map(a => (typeof a.studentId === 'string' ? undefined : a.studentId?.name)).filter((n): n is string => !!n);
  const hasStarted = new Date(meeting.startedAt ?? meeting.meetingDate).getTime() <= Date.now();
  return (
    <MeetingCardShell
      statusLabel={meeting.mode === 'online' ? 'Online' : 'In-person'}
      statusTone={meeting.mode === 'online' ? 'cyan' : 'slate'}
    >
      <div className="flex items-center gap-3">
        {names.length > 0 ? <AvatarGroup names={names} /> : <Avatar name="Group" />}
        <div className="min-w-0">
          <h3 className="font-semibold text-text">Internal group meeting</h3>
          <p className="text-xs text-textSecondary">{formatMeetingTime(meeting.meetingDate)}</p>
        </div>
      </div>
      {meeting.location && <p className="mt-2 text-xs text-textSecondary">{meeting.location}</p>}
      <div className="mt-3 flex gap-2">
        {meeting.meetUrl && (
          <Button size="sm" variant="outline" asChild>
            <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer"><Video className="w-3.5 h-3.5 mr-1.5" />Join</a>
          </Button>
        )}
        {hasStarted && (
          <Button size="sm" variant="outline" onClick={onEnd}><Clock className="w-3.5 h-3.5 mr-1.5" />End meeting</Button>
        )}
        {canCancel && !hasStarted && (
          <Button size="sm" variant="ghost" onClick={onCancel}><XCircle className="w-3.5 h-3.5 mr-1.5" />Cancel</Button>
        )}
      </div>
    </MeetingCardShell>
  );
}

function DashedEmptyRow({ text, actionLabel, actionIcon: ActionIcon, onAction, disabled }: {
  text: string; actionLabel: string; actionIcon?: React.ComponentType<{ className?: string }>; onAction: () => void; disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border px-4 py-4 text-sm text-textSecondary">
      <span>{text}</span>
      <Button type="button" size="sm" variant="outline" onClick={onAction} disabled={disabled} className="shrink-0">
        {ActionIcon && <ActionIcon className="w-3.5 h-3.5 mr-1.5" />} {actionLabel}
      </Button>
    </div>
  );
}

/** Flat, divider-separated rows — finished/cancelled items don't need full cards. */
function HistoryList({ supervisor, internal, requests, onViewSignedMom }: {
  supervisor: MeetingRecord[];
  internal: MeetingRecord[];
  requests: MeetingRequestInfo[];
  onViewSignedMom: (meeting: MeetingRecord) => void;
}) {
  type Row = { key: string; date: string; primary: string; secondary: string; status: string; tone: string; action?: React.ReactNode };

  const rows: Row[] = [
    ...supervisor.map(m => ({
      key: m._id,
      date: m.meetingDate,
      primary: m.facultyId?.name || 'Faculty mentor',
      secondary: m.projectId?.title || 'Project meeting',
      status: STATUS_LABEL[m.status] || m.status,
      tone: m.status === 'approved' ? 'emerald' : 'slate',
      action: m.status === 'approved' && m.hasMomSignedPdf
        ? <Button size="sm" variant="outline" onClick={() => onViewSignedMom(m)}><Eye className="w-3.5 h-3.5 mr-1.5" />MoM</Button>
        : undefined,
    })),
    ...internal.map(m => ({
      key: m._id,
      date: m.meetingDate,
      primary: 'Internal group meeting',
      secondary: m.location || (m.mode === 'online' ? 'Online' : 'In-person'),
      status: m.status === 'ended' ? 'Ended' : 'Cancelled',
      tone: 'slate',
    })),
    ...requests.map(r => ({
      key: r._id,
      date: r.createdAt,
      primary: typeof r.facultyId === 'object' ? r.facultyId.name : 'Faculty',
      secondary: 'Meeting request',
      status: r.status === 'declined' ? 'Declined' : 'Cancelled',
      tone: 'slate',
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  if (rows.length === 0) {
    return (
      <EmptyState
        variant="empty"
        theme="slate"
        icon={Clock}
        title="No meeting history yet"
        description="Approved, cancelled, and declined meetings will appear here."
      />
    );
  }

  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      {rows.map(row => (
        <div key={row.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className={cn('h-2 w-2 shrink-0 rounded-full', row.tone === 'emerald' ? 'bg-success' : 'bg-muted-foreground')} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text">{row.primary}</p>
              <p className="truncate text-xs text-textSecondary">{row.secondary}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="text-xs text-textSecondary">{formatMeetingTime(row.date)}</span>
            <Badge variant="outline" size="sm">{row.status}</Badge>
            {row.action}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * P9A.2 carry-forward: the MoM summary field is one of the explicitly-named
 * "long free-text forms" for draft persistence + the dirty-form guard, keyed
 * per meeting so drafts never bleed between meetings; cleared on submit.
 * Rendered only while its meeting is set, so the draft hook re-reads
 * sessionStorage fresh per meeting via the `key` on the parent Dialog content.
 */
function MomUploadForm({ meeting, onClose }: { meeting: MeetingRecord; onClose: () => void }) {
  const [momFile, setMomFile] = useState<File | null>(null);
  const submitMom = useSubmitMom();
  const draftId = `mom-summary-${meeting._id}`;
  const { value: momSummary, setValue: setMomSummary, restored, clear: clearDraft } = useDraftForm<string>(draftId, '');
  useFormGuard(draftId, momSummary.trim().length > 0);

  const handleSubmit = () => {
    if (!momFile) return toast.error('Please attach the MoM as a PDF');
    const validation = validatePDF(momFile);
    if (!validation.valid) return toast.error(validation.error || 'Invalid PDF file');

    const fd = new FormData();
    fd.append('file', momFile);
    if (momSummary.trim()) fd.append('summary', momSummary.trim());
    submitMom.mutate({ meetingId: meeting._id, formData: fd }, {
      onSuccess: () => {
        clearDraft();
        onClose();
      },
    });
  };

  return (
    <div className="space-y-6 py-4">
      {restored && momSummary.trim() && (
        <p className="text-xs text-info bg-info/10 border border-info/20 rounded-lg px-3 py-1.5">
          Draft summary restored from your last visit.
        </p>
      )}
      {meeting.attendees && meeting.attendees.length > 0 && (
        <div className="p-3 bg-surfaceAlt rounded-lg border border-border text-sm">
          <div className="font-semibold text-text mb-1">Attendance (recorded by faculty)</div>
          {meeting.attendees.map((a) => {
            const student = typeof a.studentId === 'string' ? undefined : a.studentId;
            const id = typeof a.studentId === 'string' ? a.studentId : a.studentId._id;
            return (
              <div key={id} className="flex justify-between text-textSecondary">
                <span>{student?.name || 'Student'}</span>
                <span className={a.present ? 'text-success' : 'text-error'}>{a.present ? 'Present' : 'Absent'}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="space-y-1.5">
        <Label>MoM PDF *</Label>
        <label className={cn(
          'flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-6 cursor-pointer transition-colors',
          momFile ? 'border-success/50 bg-success/10' : 'border-border hover:border-success/40 hover:bg-surfaceAlt'
        )}>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => setMomFile(e.target.files?.[0] || null)}
          />
          <Upload className={cn('w-6 h-6', momFile ? 'text-success' : 'text-muted-foreground')} />
          {momFile ? (
            <span className="text-sm font-medium text-text">{momFile.name} ({formatFileSize(momFile.size)})</span>
          ) : (
            <span className="text-sm text-textSecondary">Click to upload PDF (max 10MB)</span>
          )}
        </label>
      </div>
      <div className="space-y-1.5">
        <Label>Summary (optional)</Label>
        <Textarea
          value={momSummary}
          onChange={(e) => setMomSummary(e.target.value)}
          maxLength={2000}
          placeholder="A short summary of what was discussed..."
          className="min-h-[100px]"
        />
      </div>
      <DialogFooter className="pt-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button className="bg-success hover:bg-success/90 text-white" onClick={handleSubmit} disabled={submitMom.isPending}>
          {submitMom.isPending ? 'Submitting...' : 'Submit for Review'}
        </Button>
      </DialogFooter>
    </div>
  );
}
