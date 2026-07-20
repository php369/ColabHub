import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { Calendar, Video, CheckCircle, XCircle, Clock, Plus, AlertCircle, MapPin, Users, FileText, ChevronRight, Link, Pencil, Ban, RotateCcw, Eye } from 'lucide-react';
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
import { EmptyState } from '../../components/ui/EmptyState';
import { toast } from 'sonner';
import { userService } from '../../services/userService';
import { MeetingDateTimePicker } from '../../components/ui/MeetingDateTimePicker';
import { CalendarConnectCard } from '../../components/meetings/CalendarConnectCard';
import { MomPdfViewer } from '../../components/meetings/MomPdfViewer';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { cn } from '../../utils/cn';
import {
  useFacultyMeetings, useFacultyRescheduleRequests, useFacultyProjects, useFacultyApplicationsSummary,
  useScheduleMeeting, useEditMeeting, useCancelMeeting, useEndMeeting, useDecideReschedule, useApproveMom,
  MeetingRecord,
} from '../../hooks/api/useMeetings';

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

  const meetings = meetingsQuery.data ?? [];
  const rescheduleRequests = rescheduleQuery.data ?? [];
  const projects = assignedProjectsQuery.data ?? [];
  const hasAssignments =
    (allProjectsQuery.data?.some((p) => p.status === 'assigned') ?? false) ||
    (applicationsQuery.data?.some((a) => a.status === 'approved') ?? false);

  const initialLoading =
    (meetingsQuery.isLoading && !meetingsQuery.data) ||
    (allProjectsQuery.isLoading && !allProjectsQuery.data) ||
    (applicationsQuery.isLoading && !applicationsQuery.data);

  const scheduleMeeting = useScheduleMeeting();
  const editMeetingMutation = useEditMeeting();
  const cancelMeeting = useCancelMeeting();
  const endMeeting = useEndMeeting();
  const decideReschedule = useDecideReschedule();
  const approveMom = useApproveMom();

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editMeeting, setEditMeeting] = useState<MeetingRecord | null>(null);
  const [attendanceMeeting, setAttendanceMeeting] = useState<MeetingRecord | null>(null);
  const [attendance, setAttendance] = useState<Record<string, boolean>>({});
  const [selectedLog, setSelectedLog] = useState<MeetingRecord | null>(null);
  const [activeTab, setActiveTab] = useState<'meetings' | 'logs' | 'settings'>(searchParams.get('tab') === 'logs' ? 'logs' : searchParams.get('tab') === 'settings' ? 'settings' : 'meetings');
  const [meetingsSubTab, setMeetingsSubTab] = useState<'upcoming' | 'past'>(searchParams.get('sub') === 'past' ? 'past' : 'upcoming');
  const [logsSubTab, setLogsSubTab] = useState<'pending' | 'approved'>(searchParams.get('sub') === 'approved' ? 'approved' : 'pending');
  const [cabinLocation, setCabinLocation] = useState(user?.cabinLocation || '');
  const [savingCabin, setSavingCabin] = useState(false);
  const [editingCabin, setEditingCabin] = useState(false);

  const [scheduleData, setScheduleData] = useState({
    projectId: '', meetingDate: '', meetUrl: '', mode: 'online' as 'online' | 'in-person', location: '',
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
    }, {
      onSuccess: () => {
        setShowScheduleModal(false);
        setScheduleData({ projectId: '', meetingDate: '', meetUrl: '', mode: 'online', location: '' });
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
    }, { onSuccess: () => setEditMeeting(null) });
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
    endMeeting.mutate({ meetingId: attendanceMeeting._id, attendees }, { onSuccess: () => setAttendanceMeeting(null) });
  };

  // --- Reschedule requests (item 10) -----------------------------------------

  const decideRescheduleHandler = (id: string, action: 'approve' | 'decline') => {
    decideReschedule.mutate({ id, action });
  };

  // --- MoM approval (item 28) --------------------------------------------

  const approveMomHandler = (approved: boolean, facultyNotes?: string) => {
    if (!selectedLog) return;
    approveMom.mutate({ meetingId: selectedLog._id, approved, facultyNotes }, {
      onSuccess: () => {
        setSelectedLog(null);
        setShowRejectModal(false);
        setRejectNotes('');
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
        toast.success('Cabin location updated');
        setEditingCabin(false);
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

  const loading = scheduleMeeting.isPending || editMeetingMutation.isPending || endMeeting.isPending || approveMom.isPending;

  if (initialLoading) return <DashboardPageSkeleton />;

  return (
    <div className="min-h-screen p-6 max-w-7xl mx-auto space-y-8">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-600 to-blue-600 dark:from-cyan-400 dark:to-blue-400">
            Meetings & Logs
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Manage your schedule and review student MoM submissions</p>
        </div>
        {hasAssignments && (
          <Button onClick={() => setShowScheduleModal(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white shadow-lg shadow-cyan-600/20">
            <Plus className="w-4 h-4 mr-2" /> Schedule Meeting
          </Button>
        )}
      </motion.div>

      {/* Reschedule requests inbox (item 10) */}
      {rescheduleRequests.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-amber-800 flex items-center gap-2"><RotateCcw className="w-4 h-4" /> Pending Reschedule Requests</h3>
            {rescheduleRequests.map((r) => (
              <div key={r._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-white rounded-lg border border-amber-100">
                <div className="text-sm">
                  <span className="font-medium">{r.requestedBy?.name}</span> proposed <span className="font-medium">{new Date(r.proposedSlot.start).toLocaleString()}</span>
                  <p className="text-slate-500 text-xs mt-0.5">{r.reason}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => decideRescheduleHandler(r._id, 'decline')}>Decline</Button>
                  <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white" onClick={() => decideRescheduleHandler(r._id, 'approve')}>Approve</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'meetings' | 'logs' | 'settings')} className="w-full">
        <TabsList className="grid w-full grid-cols-3 lg:w-[520px] mb-8 p-1 bg-slate-100 dark:bg-slate-800/50 rounded-xl">
          <TabsTrigger value="meetings" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">Schedule</TabsTrigger>
          <TabsTrigger value="logs" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">
            Review MoM
            {pendingLogs.length > 0 && <Badge className="ml-2 bg-orange-100 text-orange-700 hover:bg-orange-100 border-none px-1.5 py-0 h-5 text-[10px]">{pendingLogs.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="settings" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">Settings</TabsTrigger>
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent value="meetings" className="space-y-6 focus-visible:outline-none">
            {!hasAssignments ? (
              <EmptyState
                variant="empty"
                theme="slate"
                icon={Users}
                title="No Students Assigned"
                description="You haven't been assigned any students or groups yet. Meetings will be available once students are assigned to your projects."
              />
            ) : (
              <>
            <div className="flex items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-4 overflow-x-auto">
              <div className="flex gap-2">
                {(['upcoming', 'past'] as const).map((tab) => (
                  <button key={tab} onClick={() => setMeetingsSubTab(tab)} className={cn(
                    "px-4 py-2 text-sm font-medium rounded-full transition-all border",
                    meetingsSubTab === tab ? "bg-cyan-50 border-cyan-200 text-cyan-700" : "bg-transparent border-transparent text-slate-500 hover:text-slate-700"
                  )}>
                    {tab.charAt(0).toUpperCase() + tab.slice(1)} ({tab === 'upcoming' ? upcoming.length : past.length})
                  </button>
                ))}
              </div>
            </div>

            {meetingsSubTab === 'upcoming' ? (
              upcoming.length === 0 ? (
                <EmptyState variant="empty" theme="cyan" icon={Calendar} title="No Scheduled Meetings" description="Schedule one to touch base with your students."
                  action={<Button onClick={() => setShowScheduleModal(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white"><Plus className="w-4 h-4 mr-2" />Schedule Meeting</Button>} />
              ) : (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {upcoming.map((meeting) => (
                    <motion.div layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} key={meeting._id}>
                      <Card className="h-full border-l-4 border-l-cyan-500 hover:shadow-md transition-shadow">
                        <CardContent className="p-6 space-y-4">
                          <div className="flex justify-between items-start">
                            <Badge variant="outline" className={cn("px-2.5 py-0.5 rounded-full text-xs font-semibold", meeting.mode === 'online' ? "bg-blue-50 text-blue-600 border-blue-200" : "bg-purple-50 text-purple-600 border-purple-200")}>
                              {meeting.mode === 'online' ? 'Online' : 'In-Person'}
                            </Badge>
                            <Badge className={cn(meeting.status === 'ended' ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-cyan-50 text-cyan-700 border-cyan-200")}>
                              {STATUS_LABEL[meeting.status]}
                            </Badge>
                          </div>
                          <div>
                            <h3 className="font-bold text-lg text-slate-900 dark:text-slate-100 line-clamp-1">
                              {meeting.groupId ? `Group ${meeting.groupId.groupCode}` : meeting.studentId?.name}
                            </h3>
                            <div className="flex items-center gap-2 text-sm text-slate-500 mt-1">
                              <Users className="w-3.5 h-3.5" />
                              <span>{meeting.attendees ? meeting.attendees.length : 1} Participants</span>
                            </div>
                          </div>
                          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-3 text-sm">
                              <Calendar className="w-4 h-4 text-slate-500" />
                              <span className="font-medium text-slate-700 dark:text-slate-300">{new Date(meeting.meetingDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                            </div>
                            <div className="flex items-center gap-3 text-sm">
                              <Clock className="w-4 h-4 text-slate-500" />
                              <span className="font-medium text-slate-700 dark:text-slate-300">{new Date(meeting.meetingDate).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                            {meeting.location && meeting.mode === 'in-person' && (
                              <div className="flex items-center gap-3 text-sm">
                                <MapPin className="w-4 h-4 text-slate-500" />
                                <span className="text-slate-600 dark:text-slate-400 truncate">{meeting.location}</span>
                              </div>
                            )}
                          </div>
                          <div className="pt-2 flex flex-col gap-2">
                            {meeting.status === 'scheduled' ? (
                              <>
                                <div className="flex gap-2">
                                  {meeting.meetUrl && (
                                    <Button variant="outline" size="sm" className="flex-1" asChild>
                                      <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer"><Video className="w-3.5 h-3.5 mr-2" />Join</a>
                                    </Button>
                                  )}
                                  <Button onClick={() => openAttendance(meeting)} size="sm" className="flex-1 bg-cyan-600 hover:bg-cyan-700 text-white">End Meeting</Button>
                                </div>
                                <div className="flex gap-2">
                                  <Button variant="ghost" size="sm" className="flex-1" onClick={() => setEditMeeting({ ...meeting })}><Pencil className="w-3.5 h-3.5 mr-1.5" />Edit</Button>
                                  <Button variant="ghost" size="sm" className="flex-1 text-red-600 hover:bg-red-50" onClick={() => cancelMeetingHandler(meeting._id)}><Ban className="w-3.5 h-3.5 mr-1.5" />Cancel</Button>
                                </div>
                              </>
                            ) : (
                              <Button variant="ghost" className="w-full text-slate-400 cursor-default hover:bg-transparent">
                                <AlertCircle className="w-4 h-4 mr-2" /> Waiting on group leader's MoM
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
                </div>
              )
            ) : (
              past.length === 0 ? (
                <EmptyState variant="empty" theme="slate" icon={Clock} title="No Past Meetings" description="Approved and cancelled meetings will appear here." />
              ) : (
                <div className="space-y-4">
                  {past.map((meeting) => (
                    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} key={meeting._id}>
                      <Card className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        <CardContent className="p-4 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <div className={cn("h-12 w-12 rounded-full flex items-center justify-center border shrink-0",
                              meeting.status === 'approved' ? "bg-green-100/50 text-green-600 border-green-100" : "bg-slate-100 text-slate-500 border-slate-200")}>
                              {meeting.status === 'approved' ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                            </div>
                            <div>
                              <h4 className="font-semibold text-slate-900 dark:text-slate-100">{meeting.groupId ? `Group ${meeting.groupId.groupCode}` : meeting.studentId?.name}</h4>
                              <div className="flex items-center gap-3 text-sm text-slate-500 mt-0.5">
                                <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{new Date(meeting.meetingDate).toLocaleDateString()}</span>
                              </div>
                            </div>
                          </div>
                          <Badge variant="outline" className={meeting.status === 'approved' ? "border-green-200 bg-green-50 text-green-700" : "border-slate-200 bg-slate-50 text-slate-500"}>
                            {STATUS_LABEL[meeting.status]}
                          </Badge>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
                </div>
              )
            )}
              </>
            )}
          </TabsContent>

          <TabsContent value="logs" className="space-y-6 focus-visible:outline-none">
            <div className="flex items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex gap-2">
                <button onClick={() => setLogsSubTab('pending')} className={cn("px-4 py-2 text-sm font-medium rounded-full transition-all border",
                  logsSubTab === 'pending' ? "bg-orange-50 border-orange-200 text-orange-700" : "bg-transparent border-transparent text-slate-500 hover:text-slate-700")}>
                  Pending Review ({pendingLogs.length})
                </button>
                <button onClick={() => setLogsSubTab('approved')} className={cn("px-4 py-2 text-sm font-medium rounded-full transition-all border",
                  logsSubTab === 'approved' ? "bg-green-50 border-green-200 text-green-700" : "bg-transparent border-transparent text-slate-500 hover:text-slate-700")}>
                  Approved History ({approvedLogs.length})
                </button>
              </div>
            </div>

            {logsSubTab === 'pending' ? (
              pendingLogs.length === 0 ? (
                <EmptyState variant="empty" theme="emerald" icon={CheckCircle} title="All caught up!" description="No MoM submissions pending review." />
              ) : (
                <div className="grid gap-4">
                  {pendingLogs.map((log) => (
                    <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} key={log._id}>
                      <Card className="border-l-4 border-l-orange-400 hover:shadow-md transition-all cursor-pointer group" onClick={() => setSelectedLog(log)}>
                        <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                          <div className="flex items-start gap-4">
                            <div className="p-3 bg-orange-50 text-orange-600 rounded-xl border border-orange-100 group-hover:bg-orange-100 transition-colors">
                              <FileText className="w-6 h-6" />
                            </div>
                            <div>
                              <h4 className="font-bold text-slate-900 dark:text-slate-100">{log.groupId ? `Group ${log.groupId.groupCode}` : log.studentId?.name}</h4>
                              <div className="flex items-center gap-4 mt-2 text-xs text-slate-400">
                                <span>{new Date(log.meetingDate).toLocaleDateString()}</span>
                              </div>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm" className="text-slate-400 group-hover:text-cyan-600">Review <ChevronRight className="w-4 h-4 ml-1" /></Button>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
                </div>
              )
            ) : (
              approvedLogs.length === 0 ? (
                <EmptyState variant="empty" theme="emerald" icon={CheckCircle} title="No approved logs" description="Approved MoM submissions will appear here." />
              ) : (
                <div className="grid gap-4">
                  {approvedLogs.map((log) => (
                    <Card key={log._id} className="opacity-90 hover:opacity-100 transition-opacity">
                      <CardContent className="p-5 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="p-2 bg-slate-100 rounded-lg text-slate-500"><CheckCircle className="w-5 h-5" /></div>
                          <div>
                            <h4 className="font-medium text-slate-900">{log.groupId ? `Group ${log.groupId.groupCode}` : log.studentId?.name}</h4>
                            <p className="text-sm text-slate-500">{new Date(log.meetingDate).toLocaleDateString()}</p>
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

          <TabsContent value="settings" className="space-y-4 max-w-2xl focus-visible:outline-none">
            {/* Cabin location (item 18) — set during onboarding; shown read-only here with an edit option */}
            <Card>
              <CardContent className="p-6 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="p-3 bg-slate-50 text-slate-600 rounded-xl border border-slate-100 shrink-0">
                    <MapPin className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 dark:text-slate-100">Cabin / Office Location</h3>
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
                      <p className="text-sm text-slate-500 truncate">
                        {user?.cabinLocation || 'Not set yet — add it so students know where to find you.'}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {editingCabin ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={cancelEditCabin} disabled={savingCabin}>Cancel</Button>
                      <Button size="sm" variant="outline" onClick={saveCabinLocation} disabled={savingCabin || !cabinLocation.trim()}>
                        {savingCabin ? 'Saving...' : 'Save'}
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
              <Label>Meeting Mode</Label>
              <div className="grid grid-cols-2 gap-4">
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleData.mode === 'online' ? "border-cyan-500 bg-cyan-50/50 text-cyan-700" : "border-slate-200 text-slate-600")} onClick={() => setScheduleData({ ...scheduleData, mode: 'online' })}>
                  <Video className="w-6 h-6" /><span className="font-medium text-sm">Online Meeting</span>
                </div>
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleData.mode === 'in-person' ? "border-cyan-500 bg-cyan-50/50 text-cyan-700" : "border-slate-200 text-slate-600")} onClick={() => setScheduleData({ ...scheduleData, mode: 'in-person' })}>
                  <MapPin className="w-6 h-6" /><span className="font-medium text-sm">In-Person</span>
                </div>
              </div>
            </div>
            {scheduleData.mode === 'online' ? (
              <div className="space-y-2">
                <Label>Meeting Link</Label>
                <div className="relative">
                  <Link className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <Input placeholder="https://meet.google.com/..." value={scheduleData.meetUrl} onChange={(e) => setScheduleData({ ...scheduleData, meetUrl: e.target.value })} className="pl-9" />
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Location</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <Input placeholder="e.g. Faculty Cabin, Lab 3..." value={scheduleData.location} onChange={(e) => setScheduleData({ ...scheduleData, location: e.target.value })} required className="pl-9" />
                </div>
              </div>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowScheduleModal(false)}>Cancel</Button>
              <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white min-w-[150px]" disabled={scheduleMeeting.isPending}>
                {scheduleMeeting.isPending ? <><Clock className="w-4 h-4 mr-2 animate-spin" />Scheduling...</> : <><Plus className="w-4 h-4 mr-2" />Schedule Meeting</>}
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
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white" onClick={submitEdit} disabled={loading}>Save Changes</Button>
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
                    <input type="checkbox" checked={attendance[id] ?? true} onChange={(e) => setAttendance({ ...attendance, [id]: e.target.checked })} className="rounded border-gray-300 text-cyan-600" />
                  </label>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAttendanceMeeting(null)}>Cancel</Button>
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white" onClick={submitAttendance} disabled={loading}>
              {loading ? 'Saving...' : 'End Meeting'}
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
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Meeting Date</p>
                  <p className="font-medium text-slate-900">{new Date(selectedLog.meetingDate).toLocaleString()}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Attendance</p>
                  <p className="font-medium text-slate-900">{selectedLog.attendees?.filter((a) => a.present).length || 0} / {selectedLog.attendees?.length || 0} Present</p>
                </div>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2"><FileText className="w-4 h-4 text-slate-500" />Draft MoM (unsigned)</h4>
                {selectedLog.hasMomPdf ? (
                  <Button
                    variant="outline"
                    onClick={() => setMomViewer({ meetingId: selectedLog._id, variant: 'draft', title: 'Draft MoM (unsigned)' })}
                  >
                    <Eye className="w-4 h-4 mr-2" />Open Draft PDF
                  </Button>
                ) : (
                  <p className="text-sm text-slate-500 whitespace-pre-wrap">{selectedLog.minutesOfMeeting || 'No content.'}</p>
                )}
              </div>
              <div className="flex gap-3 pt-4 border-t border-slate-100">
                <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white" onClick={() => approveMomHandler(true)} disabled={loading}>
                  <CheckCircle className="w-4 h-4 mr-2" /> {loading ? 'Signing...' : 'Approve & Sign'}
                </Button>
                <Button variant="outline" className="flex-1 border-red-200 text-red-600 hover:bg-red-50" onClick={() => setShowRejectModal(true)}>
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
            <DialogTitle className="text-red-600">Send MoM Back</DialogTitle>
            <DialogDescription>Feedback is required so the leader knows what to fix.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <Textarea value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} placeholder="e.g., Please include the decision about..." className="resize-none h-32" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowRejectModal(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => approveMomHandler(false, rejectNotes)} disabled={loading || !rejectNotes.trim()}>Submit</Button>
          </DialogFooter>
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
    </div>
  );
}
