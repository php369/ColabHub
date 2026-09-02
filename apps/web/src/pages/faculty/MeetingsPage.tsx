import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { Calendar, Video, CheckCircle, XCircle, Clock, Plus, AlertCircle, MapPin, Users, FileText, ChevronRight, Link, Pencil, Ban, RotateCcw, Eye, RotateCw, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { Card, CardContent } from '../../components/ui/Card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { toast } from 'sonner';
import { toastAfterClose } from '../../hooks/ui/toastAfterClose';
import { userService } from '../../services/userService';
import { MeetingDateTimePicker } from '../../components/ui/MeetingDateTimePicker';
import { DurationInput } from '../../components/ui/DurationInput';
import { CalendarConnectCard } from '../../components/meetings/CalendarConnectCard';
import { MomPdfViewer } from '../../components/meetings/MomPdfViewer';
import { PageHeader } from '../../components/layout/PageHeader';
import { PageEmptyRegion, StudentPageRoot } from '../../components/layout/PageEmptyRegion';
import { FacultyMeetingsPageSkeleton } from './FacultyPageSkeletons';
import { formatMeetingTime } from '../../utils/meetingFormat';
import { cn } from '../../utils/cn';
import {
  useFacultyMeetings, useFacultyRescheduleRequests, useFacultyProjects, useFacultyApplicationsSummary,
  useScheduleMeeting, useEditMeeting, useCancelMeeting, useEndMeeting, useDecideReschedule, useApproveMom,
  MeetingRecord,
} from '../../hooks/api/useMeetings';
import {
  useFacultyMeetingRequests, useRespondMeetingRequest, useDeclineMeetingRequest, FacultyMeetingRequest,
} from '../../hooks/api/useFacultyMeetingRequests';
import { useTracksWindowPhase } from '../../hooks/useTracksWindowPhase';

const STATUS_LABEL: Record<string, string> = {
  scheduled: 'Scheduled',
  ended: 'Awaiting MoM',
  'mom-submitted': 'Needs Review',
  approved: 'Approved',
  rejected: 'Sent Back',
  cancelled: 'Cancelled',
};

/** P9A.6 data-layer migration: replaces raw useEffect+api.* with useMeetings (TanStack). */
export function FacultyMeetingsPage() {
  const { user, updateUser } = useAuth();
  const [momViewer, setMomViewer] = useState<{ meetingId: string; variant: 'draft' | 'signed'; title: string } | null>(null);
  // P9A.5 deep link (e.g. `?tab=logs&sub=pending` from the faculty home
  // "pending MoM approvals" card, `?tab=meetings&sub=upcoming` from "upcoming
  // meetings"): read once on mount to seed the initial tab/sub-tab.
  const [searchParams] = useSearchParams();

  const meetingsQuery = useFacultyMeetings(true);
  const rescheduleQuery = useFacultyRescheduleRequests('pending', true);
  const allProjectsQuery = useFacultyProjects(undefined, true);
  const assignedProjectsQuery = useFacultyProjects({ status: 'assigned' }, true);
  const applicationsQuery = useFacultyApplicationsSummary(true);
  const pendingRequestsQuery = useFacultyMeetingRequests('pending', true);

  const meetings = meetingsQuery.data ?? [];
  const rescheduleRequests = rescheduleQuery.data ?? [];
  const projects = assignedProjectsQuery.data ?? [];
  const pendingRequests = pendingRequestsQuery.data ?? [];
  const { hasOpened: applicationPhaseStarted, loading: applicationPhaseLoading } = useTracksWindowPhase('application');

  const initialLoading =
    (meetingsQuery.isLoading && !meetingsQuery.data) ||
    (allProjectsQuery.isLoading && !allProjectsQuery.data) ||
    (applicationsQuery.isLoading && !applicationsQuery.data) ||
    applicationPhaseLoading;

  const scheduleMeeting = useScheduleMeeting();
  const editMeetingMutation = useEditMeeting();
  const cancelMeeting = useCancelMeeting();
  const endMeeting = useEndMeeting();
  const decideReschedule = useDecideReschedule();
  const approveMom = useApproveMom();
  const respondRequest = useRespondMeetingRequest();
  const declineRequest = useDeclineMeetingRequest();

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editMeeting, setEditMeeting] = useState<MeetingRecord | null>(null);
  const [attendanceMeeting, setAttendanceMeeting] = useState<MeetingRecord | null>(null);
  const [attendance, setAttendance] = useState<Record<string, boolean>>({});
  const [selectedLog, setSelectedLog] = useState<MeetingRecord | null>(null);
  const [respondingTo, setRespondingTo] = useState<FacultyMeetingRequest | null>(null);
  const [decliningRequest, setDecliningRequest] = useState<FacultyMeetingRequest | null>(null);
  const [activeTab, setActiveTab] = useState<'meetings' | 'logs' | 'settings'>(searchParams.get('tab') === 'logs' ? 'logs' : searchParams.get('tab') === 'settings' ? 'settings' : 'meetings');
  const [meetingsSubTab, setMeetingsSubTab] = useState<'upcoming' | 'past'>(searchParams.get('sub') === 'past' ? 'past' : 'upcoming');
  const [logsSubTab, setLogsSubTab] = useState<'pending' | 'approved'>(searchParams.get('sub') === 'approved' ? 'approved' : 'pending');
  const [cabinLocation, setCabinLocation] = useState(user?.cabinLocation || '');
  const [savingCabin, setSavingCabin] = useState(false);
  const [editingCabin, setEditingCabin] = useState(false);

  const [scheduleData, setScheduleData] = useState({
    projectId: '', meetingDate: '', meetUrl: '', mode: 'online' as 'online' | 'in-person', location: '', durationMinutes: 30,
  });
  const [rejectNotes, setRejectNotes] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);

  // --- Schedule / edit / cancel (item 27) -------------------------------

  const handleScheduleMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleData.projectId || !scheduleData.meetingDate) return toast.error('Please fill in all required fields');
    if (scheduleData.mode === 'in-person' && !scheduleData.location.trim()) return toast.error('Please provide a location');

    scheduleMeeting.mutate({
      projectId: scheduleData.projectId,
      meetingDate: new Date(scheduleData.meetingDate).toISOString(),
      meetingLink: scheduleData.meetUrl,
      mode: scheduleData.mode,
      location: scheduleData.location,
      durationMinutes: scheduleData.durationMinutes,
    }, {
      onSuccess: () => {
        toast.dismiss();
        setShowScheduleModal(false);
        setScheduleData({ projectId: '', meetingDate: '', meetUrl: '', mode: 'online', location: '', durationMinutes: 30 });
        toastAfterClose('Meeting scheduled successfully');
      },
    });
  };

  const submitEdit = () => {
    if (!editMeeting) return;
    editMeetingMutation.mutate({
      meetingId: editMeeting._id,
      meetingDate: new Date(editMeeting.meetingDate).toISOString(),
      mode: editMeeting.mode,
      location: editMeeting.location,
      meetingLink: editMeeting.meetUrl,
      durationMinutes: editMeeting.durationMinutes,
    }, {
      onSuccess: () => {
        toast.dismiss();
        setEditMeeting(null);
        toastAfterClose('Meeting updated');
      },
    });
  };

  const cancelMeetingHandler = (meetingId: string) => {
    cancelMeeting.mutate({ meetingId, reason: 'Cancelled by faculty' });
  };

  // --- End meeting + mandatory attendance (item 12) --------------------------

  const openAttendance = (meeting: MeetingRecord) => {
    const initial: Record<string, boolean> = {};
    (meeting.attendees || []).forEach((a) => {
      const id = typeof a.studentId === 'string' ? a.studentId : a.studentId._id;
      initial[id] = true;
    });
    setAttendanceMeeting(meeting);
    setAttendance(initial);
  };

  const submitAttendance = () => {
    if (!attendanceMeeting) return;
    const attendees = Object.entries(attendance).map(([studentId, present]) => ({ studentId, present }));
    endMeeting.mutate({ meetingId: attendanceMeeting._id, attendees }, {
      onSuccess: () => {
        toast.dismiss();
        setAttendanceMeeting(null);
        toastAfterClose('Meeting ended and attendance recorded');
      },
    });
  };

  // --- Reschedule requests (item 10) -----------------------------------------

  const decideRescheduleHandler = (id: string, action: 'approve' | 'decline') => {
    decideReschedule.mutate({ id, action });
  };

  // --- MoM approval (item 28) --------------------------------------------

  const approveMomHandler = (approved: boolean, facultyNotes?: string) => {
    if (!selectedLog) return;
    approveMom.mutate({ meetingId: selectedLog._id, approved, facultyNotes }, {
      onSuccess: (_data, vars) => {
        toast.dismiss();
        setSelectedLog(null);
        setShowRejectModal(false);
        setRejectNotes('');
        toastAfterClose(vars.approved ? 'MoM approved and signed' : 'MoM sent back for changes');
      },
    });
  };

  // --- Cabin location (item 18) ----------------------------------------------

  const saveCabinLocation = async () => {
    setSavingCabin(true);
    try {
      const updated = await userService.updateProfile({ cabinLocation });
      if (updated) {
        updateUser(updated);
        setEditingCabin(false);
        toastAfterClose('Cabin location updated');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update cabin location');
    } finally {
      setSavingCabin(false);
    }
  };

  const cancelEditCabin = () => {
    setCabinLocation(user?.cabinLocation || '');
    setEditingCabin(false);
  };

  const supervisorMeetings = meetings.filter(m => m.type !== 'internal');
  const upcoming = supervisorMeetings.filter(m => m.status === 'scheduled' || m.status === 'ended');
  const past = supervisorMeetings.filter(m => ['approved', 'cancelled'].includes(m.status));
  const pendingLogs = supervisorMeetings.filter(m => m.status === 'mom-submitted');
  const approvedLogs = supervisorMeetings.filter(m => m.status === 'approved');

  if (initialLoading) return <FacultyMeetingsPageSkeleton />;

  const queryError = meetingsQuery.isError || allProjectsQuery.isError || applicationsQuery.isError;
  const refetchAll = () => {
    void meetingsQuery.refetch();
    void allProjectsQuery.refetch();
    void applicationsQuery.refetch();
  };

  if (queryError) {
    return (
      <StudentPageRoot>
        <PageEmptyRegion>
          <EmptyState
            variant="error"
            title="Couldn't load meetings"
            description="Something went wrong while fetching your meetings."
            action={
              <Button onClick={refetchAll} className="gap-2">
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
            subtitle="Meetings"
            title="Meetings aren't open yet"
            description="You'll be able to schedule and review meetings once the application window opens for this term."
          />
        </PageEmptyRegion>
      </StudentPageRoot>
    );
  }

  return (
    <StudentPageRoot>
      <PageHeader
        title="Meetings & Logs"
        description="Manage your schedule and review student MoM submissions"
        actions={
          <Button variant="primary" onClick={() => setShowScheduleModal(true)}>
            <Plus className="w-4 h-4 mr-2" /> Schedule meeting
          </Button>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col lg:px-6 lg:pb-6">
        <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col space-y-6">
      {/* Incoming meeting requests — absorbed from the retired application-phase "Meeting requests" tab */}
      {pendingRequests.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-text">Incoming meeting requests</h2>
          <div className="space-y-3">
            {pendingRequests.map(r => (
              <RequestInboxCard
                key={r._id}
                request={r}
                onRespond={() => setRespondingTo(r)}
                onDecline={() => setDecliningRequest(r)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Reschedule requests inbox (item 10) */}
      {rescheduleRequests.length > 0 && (
        <Card className="border-warning/30 bg-warning/10">
          <CardContent className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-warning flex items-center gap-2"><RotateCcw className="w-4 h-4" /> Pending reschedule requests</h3>
            {rescheduleRequests.map((r) => (
              <div key={r._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-surface rounded-lg border border-warning/20">
                <div className="text-sm text-text">
                  <span className="font-medium">{r.requestedBy?.name}</span> proposed <span className="font-medium">{formatMeetingTime(r.proposedSlot.start)}</span>
                  <p className="text-textSecondary text-xs mt-0.5">{r.reason}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => decideRescheduleHandler(r._id, 'decline')}>Decline</Button>
                  <Button size="sm" variant="warning" onClick={() => decideRescheduleHandler(r._id, 'approve')}>Approve</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'meetings' | 'logs' | 'settings')} className="flex min-h-0 w-full flex-1 flex-col">
        <TabsList className="grid w-full grid-cols-3 lg:w-[520px] mb-8 p-1 bg-surfaceAlt rounded-xl">
          <TabsTrigger value="meetings" className="data-[state=active]:bg-surface data-[state=active]:shadow-sm rounded-lg">Schedule</TabsTrigger>
          <TabsTrigger value="logs" className="data-[state=active]:bg-surface data-[state=active]:shadow-sm rounded-lg">
            Review MoM
            {pendingLogs.length > 0 && <Badge className="ml-2 bg-warning/10 text-warning hover:bg-warning/10 border-none px-1.5 py-0 h-5 text-[10px]">{pendingLogs.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="settings" className="data-[state=active]:bg-surface data-[state=active]:shadow-sm rounded-lg">Settings</TabsTrigger>
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent key="meetings" value="meetings" className="flex min-h-0 flex-1 flex-col space-y-6 focus-visible:outline-none">
            <div className="flex items-center gap-4 border-b border-border pb-4 overflow-x-auto">
              <div className="flex gap-2">
                {(['upcoming', 'past'] as const).map((tab) => (
                  <button key={tab} onClick={() => setMeetingsSubTab(tab)} className={cn(
                    "px-4 py-2 text-sm font-medium rounded-full transition-all border",
                    meetingsSubTab === tab ? "bg-primary/10 border-primary/20 text-primary" : "bg-transparent border-transparent text-textSecondary hover:text-text"
                  )}>
                    {tab.charAt(0).toUpperCase() + tab.slice(1)} ({tab === 'upcoming' ? upcoming.length : past.length})
                  </button>
                ))}
              </div>
            </div>

            {meetingsSubTab === 'upcoming' ? (
              upcoming.length === 0 ? (
                <PageEmptyRegion variant="belowHeader" className="flex-1">
                  <EmptyState variant="empty" theme="cyan" icon={Calendar} title="No scheduled meetings" description="Schedule a meeting to check in with your students."
                    action={<Button variant="primary" onClick={() => setShowScheduleModal(true)}><Plus className="w-4 h-4 mr-2" />Schedule meeting</Button>} />
                </PageEmptyRegion>
              ) : (
                <div className="space-y-3">
                  {upcoming.map((meeting) => (
                    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} key={meeting._id}>
                      <div className="rounded-lg border border-border bg-surface p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <Avatar name={meeting.groupId ? meeting.groupId.groupCode : meeting.studentId?.name} />
                            <div className="min-w-0">
                              <h3 className="truncate font-semibold text-text">
                                {meeting.groupId ? `Group ${meeting.groupId.groupCode}` : meeting.studentId?.name}
                              </h3>
                              {meeting.purpose && (
                                <p className="mt-1 rounded-md bg-surfaceAlt px-2.5 py-1.5 text-xs italic text-textSecondary">"{meeting.purpose}"</p>
                              )}
                              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-textSecondary">
                                <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />{formatMeetingTime(meeting.meetingDate)}</span>
                                {meeting.mode === 'online' ? (
                                  <span className="inline-flex items-center gap-1.5"><Video className="h-3.5 w-3.5" />Online</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{meeting.location || 'In-person'}</span>
                                )}
                                <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{meeting.attendees ? meeting.attendees.length : 1} participants</span>
                              </div>
                            </div>
                          </div>
                          <Badge variant="outline" className={cn(meeting.status === 'ended' ? "bg-warning/10 text-warning border-warning/20" : "bg-primary/10 text-primary border-primary/20")}>
                            {STATUS_LABEL[meeting.status]}
                          </Badge>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                          {meeting.status === 'scheduled' ? (
                            <>
                              {meeting.meetUrl && (
                                <Button variant="outline" size="sm" asChild>
                                  <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer"><Video className="w-3.5 h-3.5 mr-1.5" />Join</a>
                                </Button>
                              )}
                              <Button onClick={() => openAttendance(meeting)} size="sm" variant="primary">End Meeting</Button>
                              <Button variant="ghost" size="sm" onClick={() => setEditMeeting({ ...meeting })}><Pencil className="w-3.5 h-3.5 mr-1.5" />Edit</Button>
                              <Button variant="ghost" size="sm" className="text-error hover:bg-error/10" onClick={() => cancelMeetingHandler(meeting._id)}><Ban className="w-3.5 h-3.5 mr-1.5" />Cancel</Button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 py-1.5 text-xs text-textSecondary">
                              <AlertCircle className="w-3.5 h-3.5" /> Waiting for the group leader's MoM
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )
            ) : (
              past.length === 0 ? (
                <PageEmptyRegion variant="belowHeader" className="flex-1">
                  <EmptyState variant="empty" theme="slate" icon={Clock} title="No past meetings" description="Approved and cancelled meetings will appear here." />
                </PageEmptyRegion>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {past.map((meeting) => (
                    <div key={meeting._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', meeting.status === 'approved' ? 'bg-success' : 'bg-textSecondary')} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text">
                            {meeting.groupId ? `Group ${meeting.groupId.groupCode}` : meeting.studentId?.name}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-xs text-textSecondary">{formatMeetingTime(meeting.meetingDate)}</span>
                        <Badge variant="outline" size="sm" className={meeting.status === 'approved' ? "border-success/20 bg-success/10 text-success" : "border-border bg-surfaceAlt text-textSecondary"}>
                          {STATUS_LABEL[meeting.status]}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </TabsContent>

          <TabsContent key="logs" value="logs" className="flex min-h-0 flex-1 flex-col space-y-6 focus-visible:outline-none">
            <div className="flex items-center gap-4 border-b border-border pb-4 overflow-x-auto">
              <div className="flex shrink-0 gap-2">
                <button onClick={() => setLogsSubTab('pending')} className={cn("px-4 py-2 text-sm font-medium rounded-full transition-all border whitespace-nowrap",
                  logsSubTab === 'pending' ? "bg-warning/10 border-warning/20 text-warning" : "bg-transparent border-transparent text-textSecondary hover:text-text")}>
                  Pending Review ({pendingLogs.length})
                </button>
                <button onClick={() => setLogsSubTab('approved')} className={cn("px-4 py-2 text-sm font-medium rounded-full transition-all border whitespace-nowrap",
                  logsSubTab === 'approved' ? "bg-success/10 border-success/20 text-success" : "bg-transparent border-transparent text-textSecondary hover:text-text")}>
                  Approved History ({approvedLogs.length})
                </button>
              </div>
            </div>

            {logsSubTab === 'pending' ? (
              pendingLogs.length === 0 ? (
                <PageEmptyRegion variant="belowHeader" className="flex-1">
                  <EmptyState variant="empty" theme="emerald" icon={CheckCircle} title="All caught up" description="No MoM submissions are pending review." />
                </PageEmptyRegion>
              ) : (
                <div className="grid gap-4">
                  {pendingLogs.map((log) => (
                    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} key={log._id}>
                      <Card className="border-l-4 border-l-warning hover:shadow-md transition-all cursor-pointer group" onClick={() => setSelectedLog(log)}>
                        <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="flex items-start gap-4">
                            <div className="p-3 bg-warning/10 text-warning rounded-xl border border-warning/20 group-hover:bg-warning/20 transition-colors">
                              <FileText className="w-6 h-6" />
                            </div>
                            <div>
                              <h4 className="text-sm font-semibold text-text">{log.groupId ? `Group ${log.groupId.groupCode}` : log.studentId?.name}</h4>
                              <div className="flex items-center gap-4 mt-2 text-xs text-textSecondary">
                                <span>{formatMeetingTime(log.meetingDate)}</span>
                              </div>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm" className="text-textSecondary group-hover:text-primary">Review <ChevronRight className="w-4 h-4 ml-1" /></Button>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
                </div>
              )
            ) : (
              approvedLogs.length === 0 ? (
                <PageEmptyRegion variant="belowHeader" className="flex-1">
                  <EmptyState variant="empty" theme="emerald" icon={CheckCircle} title="No approved logs" description="Approved MoM submissions will appear here." />
                </PageEmptyRegion>
              ) : (
                <div className="grid gap-4">
                  {approvedLogs.map((log) => (
                    <Card key={log._id} className="opacity-90 hover:opacity-100 transition-opacity">
                      <CardContent className="p-5 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="p-2 bg-surfaceAlt rounded-lg text-textSecondary"><CheckCircle className="w-5 h-5" /></div>
                          <div>
                            <h4 className="font-medium text-text">{log.groupId ? `Group ${log.groupId.groupCode}` : log.studentId?.name}</h4>
                            <p className="text-sm text-textSecondary">{formatMeetingTime(log.meetingDate)}</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!log.hasMomSignedPdf}
                            onClick={() => setMomViewer({ meetingId: log._id, variant: 'signed', title: 'Signed MoM' })}
                          >
                            <Eye className="w-3.5 h-3.5 mr-1.5" />Signed PDF
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )
            )}
          </TabsContent>

          <TabsContent key="settings" value="settings" className="space-y-4 max-w-2xl focus-visible:outline-none">
            {/* Cabin location (item 18) — set during onboarding; shown read-only here with an edit option */}
            <Card>
              <CardContent className="p-6 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="p-3 bg-surfaceAlt text-textSecondary rounded-xl border border-border shrink-0">
                    <MapPin className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-text">Cabin / Office Location</h3>
                    {editingCabin ? (
                      <Input
                        value={cabinLocation}
                        onChange={(e) => setCabinLocation(e.target.value)}
                        placeholder="e.g. Block C, Room 204"
                        className="max-w-xs mt-1.5"
                        maxLength={200}
                        autoFocus
                      />
                    ) : (
                      <p className="text-sm text-textSecondary truncate">
                        {user?.cabinLocation || 'Not set — add your location so students know where to find you.'}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {editingCabin ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={cancelEditCabin} disabled={savingCabin}>Cancel</Button>
                      <Button size="sm" variant="outline" onClick={saveCabinLocation} disabled={!cabinLocation.trim()} loading={savingCabin}>
                        Save
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setEditingCabin(true)}>
                      <Pencil className="w-3.5 h-3.5 mr-1.5" /> {user?.cabinLocation ? 'Edit' : 'Set'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
            <CalendarConnectCard />
          </TabsContent>
        </AnimatePresence>
      </Tabs>
        </div>
      </div>

      {/* SCHEDULE MODAL */}
      <Dialog open={showScheduleModal} onOpenChange={setShowScheduleModal}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-xl">Schedule New Meeting</DialogTitle>
            <DialogDescription>Set up a meeting with your assigned students.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleMeeting} className="space-y-6 py-2">
            <div className="space-y-2">
              <Label>Select Project</Label>
              <Select value={scheduleData.projectId} onValueChange={(val) => setScheduleData({ ...scheduleData, projectId: val })} required>
                <SelectTrigger><SelectValue placeholder="Select a project..." /></SelectTrigger>
                <SelectContent>{projects.map((p) => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Date & Time</Label>
              <MeetingDateTimePicker value={scheduleData.meetingDate ? new Date(scheduleData.meetingDate) : undefined} onChange={(date) => setScheduleData({ ...scheduleData, meetingDate: format(date, "yyyy-MM-dd'T'HH:mm:ss") })} placeholder="Pick date & time" />
            </div>
            <div className="space-y-2">
              <Label>Duration</Label>
              <DurationInput value={scheduleData.durationMinutes} onChange={(durationMinutes) => setScheduleData({ ...scheduleData, durationMinutes })} />
            </div>
            <div className="space-y-2">
              <Label>Meeting Mode</Label>
              <div className="grid grid-cols-2 gap-4">
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleData.mode === 'online' ? "border-primary bg-primary/5 text-primary" : "border-border text-textSecondary")} onClick={() => setScheduleData({ ...scheduleData, mode: 'online' })}>
                  <Video className="w-6 h-6" /><span className="font-medium text-sm">Online Meeting</span>
                </div>
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleData.mode === 'in-person' ? "border-primary bg-primary/5 text-primary" : "border-border text-textSecondary")} onClick={() => setScheduleData({ ...scheduleData, mode: 'in-person' })}>
                  <MapPin className="w-6 h-6" /><span className="font-medium text-sm">In-Person</span>
                </div>
              </div>
            </div>
            {scheduleData.mode === 'online' ? (
              <div className="space-y-2">
                <Label>Meeting Link</Label>
                <div className="relative">
                  <Link className="absolute left-3 top-2.5 h-4 w-4 text-textSecondary" />
                  <Input placeholder="https://meet.google.com/..." value={scheduleData.meetUrl} onChange={(e) => setScheduleData({ ...scheduleData, meetUrl: e.target.value })} className="pl-9" />
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Location</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-textSecondary" />
                  <Input placeholder="e.g. Faculty Cabin, Lab 3..." value={scheduleData.location} onChange={(e) => setScheduleData({ ...scheduleData, location: e.target.value })} required className="pl-9" />
                </div>
              </div>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowScheduleModal(false)}>Cancel</Button>
              <Button type="submit" variant="primary" className="min-w-[150px]" loading={scheduleMeeting.isPending}>
                <Plus className="w-4 h-4 mr-2" />Schedule meeting
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EDIT MODAL */}
      <Dialog open={!!editMeeting} onOpenChange={(open) => !open && setEditMeeting(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader><DialogTitle>Edit Meeting</DialogTitle></DialogHeader>
          {editMeeting && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Date & Time</Label>
                <MeetingDateTimePicker value={new Date(editMeeting.meetingDate)} onChange={(date) => setEditMeeting({ ...editMeeting, meetingDate: date.toISOString() })} />
              </div>
              <div className="space-y-2">
                <Label>Duration</Label>
                <DurationInput value={editMeeting.durationMinutes ?? 30} onChange={(durationMinutes) => setEditMeeting({ ...editMeeting, durationMinutes })} />
              </div>
              {editMeeting.mode === 'online' ? (
                <div className="space-y-2">
                  <Label>Meeting Link</Label>
                  <Input value={editMeeting.meetUrl || ''} onChange={(e) => setEditMeeting({ ...editMeeting, meetUrl: e.target.value })} />
                </div>
              ) : (
                <div className="space-y-2">
                  <Label>Location</Label>
                  <Input value={editMeeting.location || ''} onChange={(e) => setEditMeeting({ ...editMeeting, location: e.target.value })} />
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditMeeting(null)}>Cancel</Button>
            <Button variant="primary" onClick={submitEdit} loading={editMeetingMutation.isPending}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ATTENDANCE MODAL (item 12) */}
      <Dialog open={!!attendanceMeeting} onOpenChange={(open) => !open && setAttendanceMeeting(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>End Meeting — Mark Attendance</DialogTitle>
            <DialogDescription>Attendance is required before the meeting can be ended. The group leader submits the MoM afterward.</DialogDescription>
          </DialogHeader>
          {attendanceMeeting && (
            <div className="space-y-2 py-2">
              {(attendanceMeeting.attendees || []).map((a) => {
                const student = typeof a.studentId === 'string' ? undefined : a.studentId;
                const id = typeof a.studentId === 'string' ? a.studentId : a.studentId._id;
                return (
                  <label key={id} className="flex items-center justify-between p-3 border rounded-lg cursor-pointer">
                    <span className="font-medium text-sm">{student?.name || 'Student'}</span>
                    <input type="checkbox" checked={attendance[id] ?? true} onChange={(e) => setAttendance({ ...attendance, [id]: e.target.checked })} className="rounded border-border text-primary" />
                  </label>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAttendanceMeeting(null)}>Cancel</Button>
            <Button variant="primary" onClick={submitAttendance} loading={endMeeting.isPending}>
              End meeting
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* LOG REVIEW MODAL */}
      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Review Minutes of Meeting</DialogTitle>
            <DialogDescription>
              Submitted by {selectedLog?.groupId ? `Group ${selectedLog.groupId.groupCode}` : selectedLog?.studentId?.name}
            </DialogDescription>
          </DialogHeader>
          {selectedLog && (
            <div className="max-h-[60vh] overflow-y-auto pr-4 space-y-6 pt-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-surfaceAlt space-y-1">
                  <p className="text-xs font-semibold text-textSecondary">Meeting date</p>
                  <p className="font-medium text-text">{formatMeetingTime(selectedLog.meetingDate)}</p>
                </div>
                <div className="p-4 rounded-xl bg-surfaceAlt space-y-1">
                  <p className="text-xs font-semibold text-textSecondary">Attendance</p>
                  <p className="font-medium text-text">{selectedLog.attendees?.filter((a) => a.present).length || 0} / {selectedLog.attendees?.length || 0} Present</p>
                </div>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-text mb-3 flex items-center gap-2"><FileText className="w-4 h-4 text-textSecondary" />Draft MoM (unsigned)</h4>
                {selectedLog.hasMomPdf ? (
                  <Button
                    variant="outline"
                    onClick={() => setMomViewer({ meetingId: selectedLog._id, variant: 'draft', title: 'Draft MoM (unsigned)' })}
                  >
                    <Eye className="w-4 h-4 mr-2" />Open Draft PDF
                  </Button>
                ) : (
                  <p className="text-sm text-textSecondary whitespace-pre-wrap">{selectedLog.minutesOfMeeting || 'No content.'}</p>
                )}
              </div>
              <div className="flex gap-3 pt-4 border-t border-border">
                <Button variant="success" className="flex-1" onClick={() => approveMomHandler(true)} loading={approveMom.isPending}>
                  <CheckCircle className="w-4 h-4 mr-2" /> Approve and sign
                </Button>
                <Button variant="outline" className="flex-1 border-error/30 text-error hover:bg-error/10" onClick={() => setShowRejectModal(true)}>
                  <XCircle className="w-4 h-4 mr-2" /> Send Back
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* REJECTION MODAL */}
      <Dialog open={showRejectModal} onOpenChange={setShowRejectModal}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="text-error">Send MoM Back</DialogTitle>
            <DialogDescription>Feedback is required so the leader knows what to fix.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <Textarea value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} placeholder="e.g., Please include the decision about..." className="resize-none h-32" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowRejectModal(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => approveMomHandler(false, rejectNotes)} disabled={!rejectNotes.trim()} loading={approveMom.isPending}>Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* RESPOND TO MEETING REQUEST MODAL */}
      <RespondRequestDialog
        request={respondingTo}
        onClose={() => setRespondingTo(null)}
        onSubmit={(vars) => respondRequest.mutate(vars, {
          onSuccess: (_data, submitted) => {
            toast.dismiss();
            setRespondingTo(null);
            toastAfterClose(
              submitted.counterSlot && submitted.requiresApproval ? 'New time proposed' : 'Meeting confirmed',
            );
          },
        })}
        isPending={respondRequest.isPending}
      />

      {/* DECLINE REQUEST MODAL */}
      <Dialog open={!!decliningRequest} onOpenChange={(open) => !open && setDecliningRequest(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Decline this request?</DialogTitle>
            <DialogDescription>The student(s) will be notified. You can add a note.</DialogDescription>
          </DialogHeader>
          <DeclineRequestForm
            onSubmit={(note) => decliningRequest && declineRequest.mutate({ id: decliningRequest._id, note }, {
              onSuccess: () => {
                toast.dismiss();
                setDecliningRequest(null);
                toastAfterClose('Request declined');
              },
            })}
            isPending={declineRequest.isPending}
            onCancel={() => setDecliningRequest(null)}
          />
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

function RequestInboxCard({ request, onRespond, onDecline }: {
  request: FacultyMeetingRequest;
  onRespond: () => void;
  onDecline: () => void;
}) {
  const name = request.requesterId?.name ?? 'Student';
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Avatar name={name} />
          <div className="min-w-0">
            <h3 className="truncate font-semibold text-text">
              {name}
              {request.groupId && <span className="font-normal text-textSecondary"> · group {request.groupId.groupName || request.groupId.groupCode}</span>}
            </h3>
            {request.projectId && <p className="text-xs text-textSecondary">re: {request.projectId.title}</p>}
            {request.purpose && (
              <p className="mt-1 rounded-md bg-surfaceAlt px-2.5 py-1.5 text-xs italic text-textSecondary">"{request.purpose}"</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {request.proposedSlots.map((slot, i) => (
                <Badge key={i} variant="outline" size="sm">{formatMeetingTime(slot.start)}</Badge>
              ))}
            </div>
            {request.mode && (
              <p className="mt-1 text-xs text-textSecondary">
                Preference: {request.mode === 'online' ? `Online${request.meetUrl ? ` — ${request.meetUrl}` : ''}` : `In-person${request.location ? ` — ${request.location}` : ''}`}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="primary" onClick={onRespond}>Respond</Button>
          <Button size="sm" variant="outline" onClick={onDecline}>Decline</Button>
        </div>
      </div>
    </div>
  );
}

function DeclineRequestForm({ onSubmit, isPending, onCancel }: { onSubmit: (note?: string) => void; isPending: boolean; onCancel: () => void }) {
  const [note, setNote] = useState('');
  return (
    <>
      <div className="py-2">
        <Label htmlFor="decline-note">Note (optional)</Label>
        <Textarea id="decline-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button variant="destructive" loading={isPending} onClick={() => onSubmit(note || undefined)}>
          Decline request
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Faculty response to a pending meeting request: accept one of the proposed
 * slots as-is (optionally overriding mode/link/location), or counter-propose
 * a different time — either scheduling it immediately or sending it back to
 * the student for approval first.
 */
function RespondRequestDialog({ request, onClose, onSubmit, isPending }: {
  request: FacultyMeetingRequest | null;
  onClose: () => void;
  onSubmit: (vars: {
    id: string; slotIndex?: number; note?: string; mode?: 'online' | 'in-person'; meetUrl?: string; location?: string;
    counterSlot?: { start: string; durationMinutes?: number }; requiresApproval?: boolean;
  }) => void;
  isPending: boolean;
}) {
  const [mode, setMode] = useState<'accept' | 'counter'>('accept');
  const [slotIndex, setSlotIndex] = useState(0);
  const [counterDate, setCounterDate] = useState<Date | undefined>(undefined);
  const [counterDuration, setCounterDuration] = useState(30);
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [meetingMode, setMeetingMode] = useState<'online' | 'in-person' | ''>('');
  const [meetUrl, setMeetUrl] = useState('');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');

  if (!request) return null;

  const reset = () => {
    setMode('accept'); setSlotIndex(0); setCounterDate(undefined); setCounterDuration(30); setRequiresApproval(true);
    setMeetingMode(''); setMeetUrl(''); setLocation(''); setNote('');
  };

  const submit = () => {
    if (mode === 'counter' && !counterDate) return toast.error('Pick a proposed date & time');
    onSubmit({
      id: request._id,
      slotIndex: mode === 'accept' ? slotIndex : undefined,
      counterSlot: mode === 'counter' && counterDate ? { start: counterDate.toISOString(), durationMinutes: counterDuration } : undefined,
      requiresApproval: mode === 'counter' ? requiresApproval : undefined,
      mode: meetingMode || undefined,
      meetUrl: meetingMode === 'online' ? (meetUrl || undefined) : undefined,
      location: meetingMode === 'in-person' ? (location || undefined) : undefined,
      note: note || undefined,
    });
    reset();
  };

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && (onClose(), reset())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Respond to {request.requesterId?.name ?? 'this student'}</DialogTitle>
          <DialogDescription>Accept a proposed slot, or propose a different time — with or without needing their sign-off.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('accept')}
              className={cn('rounded-lg border-2 px-3 py-2.5 text-sm font-medium', mode === 'accept' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground')}
            >
              Accept a proposed slot
            </button>
            <button
              type="button"
              onClick={() => setMode('counter')}
              className={cn('rounded-lg border-2 px-3 py-2.5 text-sm font-medium', mode === 'counter' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground')}
            >
              Propose a different time
            </button>
          </div>

          {mode === 'accept' ? (
            <div className="space-y-2">
              {request.proposedSlots.map((slot, i) => (
                <label key={i} className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 text-sm">
                  <input type="radio" name="slot" checked={slotIndex === i} onChange={() => setSlotIndex(i)} />
                  {formatMeetingTime(slot.start)}
                  {slot.note && <span className="text-xs text-muted-foreground">({slot.note})</span>}
                </label>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Proposed date &amp; time</Label>
              <MeetingDateTimePicker value={counterDate} onChange={setCounterDate} />
              <Label>Duration</Label>
              <DurationInput value={counterDuration} onChange={setCounterDuration} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={requiresApproval} onChange={e => setRequiresApproval(e.target.checked)} />
                Require the student to accept this time before it's scheduled
              </label>
            </div>
          )}

          <div className="space-y-2">
            <Label>Mode {mode === 'accept' ? '(override, optional)' : '(optional)'}</Label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setMeetingMode('online')} className={cn('rounded-lg border-2 px-3 py-2 text-xs font-medium', meetingMode === 'online' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground')}>Online</button>
              <button type="button" onClick={() => setMeetingMode('in-person')} className={cn('rounded-lg border-2 px-3 py-2 text-xs font-medium', meetingMode === 'in-person' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground')}>In-person</button>
            </div>
            {meetingMode === 'online' && (
              <Input placeholder="https://meet.google.com/..." value={meetUrl} onChange={e => setMeetUrl(e.target.value)} />
            )}
            {meetingMode === 'in-person' && (
              <Input placeholder="Location" value={location} onChange={e => setLocation(e.target.value)} />
            )}
          </div>

          <div>
            <Label htmlFor="respond-note">Note (optional)</Label>
            <Textarea id="respond-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { onClose(); reset(); }}>Cancel</Button>
          <Button variant="primary" loading={isPending} onClick={submit}>
            {mode === 'counter' && requiresApproval ? 'Send proposed time' : 'Confirm meeting'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
