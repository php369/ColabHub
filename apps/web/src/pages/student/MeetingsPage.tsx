import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { Video, Calendar, Users, Clock, XCircle, FileText, MapPin, Plus, AlertCircle, Link, RotateCcw, Eye, Upload, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from 'sonner';

import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/Textarea';
import { EmptyState } from '../../components/ui/EmptyState';
import { MeetingDateTimePicker } from '../../components/ui/MeetingDateTimePicker';
import { CalendarConnectCard } from '../../components/meetings/CalendarConnectCard';
import { MomPdfViewer } from '../../components/meetings/MomPdfViewer';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { validatePDF, formatFileSize } from '../../utils/fileValidator';
import { cn } from '../../utils/cn';
import { useStudentTrackData } from './hooks/useStudentTrackData';
import { useTrackWindows } from '../../hooks/useTrackWindows';
import {
  useStudentMeetings, useScheduleMeeting, useScheduleInternalMeeting,
  useCancelMeeting, useRequestReschedule, useSubmitMom, MeetingRecord,
} from '../../hooks/api/useMeetings';
import { useFormGuard } from '../../contexts/FormGuardContext';
import { useDraftForm } from '../../hooks/useDraftForm';

const STATUS_LABEL: Record<string, string> = {
  scheduled: 'Scheduled',
  ended: 'Awaiting MoM',
  'mom-submitted': 'Under Faculty Review',
  approved: 'Approved',
  rejected: 'Changes Requested',
  cancelled: 'Cancelled',
};

/**
 * P9A.6 data-layer migration: replaces raw useEffect+api.* with useMeetings
 * (TanStack) and reuses useStudentTrackData (already cached by 9A.4/DashboardPage)
 * for group/leader status instead of two extra fetches (/groups/my-group,
 * /applications/my-application) the old version made on every mount.
 */
export function MeetingsPage() {
  const { user } = useAuth();
  const userId = (user as any)?._id || (user as any)?.id;

  const { isGroupMember: inGroup, isLeader, trackId, initializing: trackInitializing } = useStudentTrackData();
  const meetingsQuery = useStudentMeetings(!!user);
  const meetings = meetingsQuery.data ?? [];
  const initializing = trackInitializing || (meetingsQuery.isLoading && !meetingsQuery.data);

  const { hasOpened, loading: windowsLoading } = useTrackWindows(trackId);
  const applicationWindowOpen = hasOpened('application');
  const meetingsUnlocked = !windowsLoading && applicationWindowOpen;

  const scheduleMeeting = useScheduleMeeting();
  const scheduleInternal = useScheduleInternalMeeting();
  const cancelMeeting = useCancelMeeting();
  const requestReschedule = useRequestReschedule();

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showInternalModal, setShowInternalModal] = useState(false);
  const [momMeeting, setMomMeeting] = useState<MeetingRecord | null>(null);
  const [momViewer, setMomViewer] = useState<{ meetingId: string; variant: 'draft' | 'signed'; title: string } | null>(null);

  const [rescheduleMeeting, setRescheduleMeeting] = useState<MeetingRecord | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState<Date | undefined>(undefined);

  const [activeTab, setActiveTab] = useState<'upcoming' | 'past' | 'settings'>('upcoming');

  const [scheduleForm, setScheduleForm] = useState({
    meetingDate: '',
    meetUrl: '',
    mode: 'online' as 'online' | 'in-person',
    location: '',
  });
  const [internalForm, setInternalForm] = useState({
    meetingDate: '',
    meetUrl: '',
    mode: 'online' as 'online' | 'in-person',
    location: '',
  });

  const supervisorMeetings = meetings.filter(m => m.type !== 'internal');
  const internalMeetings = meetings.filter(m => m.type === 'internal');
  const upcoming = supervisorMeetings.filter(m => ['scheduled', 'ended', 'mom-submitted', 'rejected'].includes(m.status));
  const past = supervisorMeetings.filter(m => ['approved', 'cancelled'].includes(m.status));

  // --- Schedule (supervisor) -------------------------------------------------

  const handleScheduleMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleForm.meetingDate) return toast.error('Please select a meeting date and time');
    if (scheduleForm.mode === 'online' && !scheduleForm.meetUrl) return toast.error('Please provide a Google Meet URL');
    if (scheduleForm.mode === 'in-person' && !scheduleForm.location) return toast.error('Please provide a location');

    scheduleMeeting.mutate({
      meetingDate: new Date(scheduleForm.meetingDate).toISOString(),
      meetingLink: scheduleForm.meetUrl,
      mode: scheduleForm.mode,
      location: scheduleForm.location,
    }, {
      onSuccess: () => {
        setShowScheduleModal(false);
        setScheduleForm({ meetingDate: '', meetUrl: '', mode: 'online', location: '' });
      },
    });
  };

  const handleScheduleInternal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!internalForm.meetingDate) return toast.error('Please select a meeting date and time');

    scheduleInternal.mutate({
      meetingDate: new Date(internalForm.meetingDate).toISOString(),
      meetingLink: internalForm.meetUrl,
      mode: internalForm.mode,
      location: internalForm.location,
    }, {
      onSuccess: () => {
        setShowInternalModal(false);
        setInternalForm({ meetingDate: '', meetUrl: '', mode: 'online', location: '' });
      },
    });
  };

  const cancelInternalMeeting = (meetingId: string) => {
    cancelMeeting.mutate({ meetingId });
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

  if (initializing) return <DashboardPageSkeleton />;

  const renderMeetingCard = (meeting: MeetingRecord) => {
    const canFillMom = isLeader && (meeting.status === 'ended' || meeting.status === 'rejected');
    const canReschedule = meeting.status === 'scheduled' && new Date(meeting.meetingDate) > new Date();

    return (
      <motion.div layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} key={meeting._id}>
        <Card className={cn(
          "h-full border-l-4 transition-all hover:shadow-lg",
          meeting.status === 'rejected' ? "border-l-red-500" :
            meeting.status === 'mom-submitted' ? "border-l-orange-500" :
              meeting.status === 'approved' ? "border-l-emerald-500" :
                meeting.status === 'cancelled' ? "border-l-slate-400" : "border-l-cyan-500"
        )}>
          <CardContent className="p-6 flex flex-col h-full">
            <div className="flex justify-between items-start mb-4">
              <Badge variant="outline" className={cn(
                "px-2.5 py-0.5 rounded-full text-xs font-semibold",
                meeting.mode === 'online' ? "bg-blue-50 text-blue-600 border-blue-200" : "bg-purple-50 text-purple-600 border-purple-200"
              )}>
                {meeting.mode === 'online' ? 'Online' : 'In-Person'}
              </Badge>
              <Badge variant="outline" className={cn(
                meeting.status === 'rejected' && "bg-red-50 text-red-600 border-red-200",
                meeting.status === 'mom-submitted' && "bg-orange-50 text-orange-600 border-orange-200",
                meeting.status === 'approved' && "bg-emerald-50 text-emerald-600 border-emerald-200",
                meeting.status === 'cancelled' && "bg-slate-100 text-slate-500 border-slate-200",
              )}>
                {STATUS_LABEL[meeting.status] || meeting.status}
              </Badge>
            </div>

            <div className="space-y-3 mb-6 flex-1">
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {meeting.projectId?.title || 'Project Meeting'}
              </h3>
              <div className="space-y-2">
                <div className="flex items-center gap-3 text-sm">
                  <Calendar className="w-4 h-4 text-cyan-600" />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {new Date(meeting.meetingDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <Clock className="w-4 h-4 text-cyan-600" />
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {new Date(meeting.meetingDate).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {meeting.location && (
                  <div className="flex items-center gap-3 text-sm">
                    <MapPin className="w-4 h-4 text-cyan-600" />
                    <span className="text-slate-600 dark:text-slate-400">{meeting.location}</span>
                  </div>
                )}
                {meeting.facultyId?.cabinLocation && (
                  <div className="flex items-center gap-3 text-sm text-slate-500">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Faculty cabin: {meeting.facultyId.cabinLocation}</span>
                  </div>
                )}
              </div>

              {meeting.status === 'rejected' && meeting.rejectionReason && (
                <div className="mt-2 p-3 bg-red-50 border border-red-100 rounded-lg text-sm text-red-700">
                  <div className="font-semibold flex items-center gap-1 mb-1"><AlertCircle className="w-3 h-3" /> Faculty Feedback</div>
                  {meeting.rejectionReason}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
              {meeting.meetUrl && meeting.status === 'scheduled' && (
                <Button variant="outline" className="w-full border-cyan-200 text-cyan-700 hover:bg-cyan-50" asChild>
                  <a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer">
                    <Video className="w-4 h-4 mr-2" /> Join Meeting
                  </a>
                </Button>
              )}
              {canReschedule && (
                <Button variant="ghost" className="w-full" onClick={() => setRescheduleMeeting(meeting)}>
                  <RotateCcw className="w-4 h-4 mr-2" /> Request Reschedule
                </Button>
              )}
              {canFillMom && (
                <Button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => setMomMeeting(meeting)}>
                  <FileText className="w-4 h-4 mr-2" /> {meeting.status === 'rejected' ? 'Resubmit MoM' : 'Fill MoM'}
                </Button>
              )}
              {!isLeader && meeting.status === 'ended' && (
                <div className="text-center w-full py-2 text-sm text-slate-500 bg-slate-50 rounded-lg">
                  Only the group leader can submit the MoM
                </div>
              )}
              {meeting.status === 'mom-submitted' && (
                <div className="text-center w-full py-2 text-sm text-orange-600 bg-orange-50 rounded-lg font-medium">
                  MoM submitted — awaiting faculty review
                </div>
              )}
              {meeting.status === 'approved' && meeting.hasMomSignedPdf && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => setMomViewer({ meetingId: meeting._id, variant: 'signed', title: 'Signed MoM' })}
                >
                  <Eye className="w-3.5 h-3.5 mr-1.5" />View Signed MoM
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    );
  };

  return (
    <div className="min-h-screen p-6 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-600 to-blue-600 dark:from-cyan-400 dark:to-blue-400">
            Meetings
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Schedule meetings with your faculty mentor, meet with your group, and manage your meeting preferences.
          </p>
        </div>
        {meetingsUnlocked && (
          <div className="flex gap-2">
            {inGroup && (
              <Button variant="outline" onClick={() => setShowInternalModal(true)}>
                <Users className="w-4 h-4 mr-2" /> Internal Meeting
              </Button>
            )}
            <Button onClick={() => setShowScheduleModal(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white shadow-lg shadow-cyan-600/20">
              <Plus className="w-4 h-4 mr-2" /> Schedule Meeting
            </Button>
          </div>
        )}
      </div>

      {meetingsUnlocked && internalMeetings.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">Internal group meetings</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {internalMeetings.map((meeting) => (
              <Card key={meeting._id} className="border-dashed">
                <CardContent className="p-4 flex flex-col gap-2">
                  <div className="flex justify-between items-center">
                    <Badge variant="outline">{meeting.status === 'cancelled' ? 'Cancelled' : 'Scheduled'}</Badge>
                    <span className="text-xs text-slate-500">{meeting.mode === 'online' ? 'Online' : 'In-Person'}</span>
                  </div>
                  <div className="text-sm font-medium">{new Date(meeting.meetingDate).toLocaleString()}</div>
                  {meeting.location && <div className="text-xs text-slate-500">{meeting.location}</div>}
                  <div className="flex gap-2 pt-1">
                    {meeting.meetUrl && meeting.status === 'scheduled' && (
                      <Button size="sm" variant="outline" asChild><a href={meeting.meetUrl} target="_blank" rel="noopener noreferrer"><Video className="w-3.5 h-3.5 mr-1" />Join</a></Button>
                    )}
                    {meeting.status === 'scheduled' && meeting.createdBy === userId && (
                      <Button size="sm" variant="ghost" onClick={() => cancelInternalMeeting(meeting._id)}><XCircle className="w-3.5 h-3.5 mr-1" />Cancel</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'upcoming' | 'past' | 'settings')} className="w-full">
        <TabsList className="grid w-full grid-cols-3 lg:w-[480px] mb-8 p-1 bg-slate-100 dark:bg-slate-800/50 rounded-xl">
          <TabsTrigger value="upcoming" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">Active</TabsTrigger>
          <TabsTrigger value="past" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">History</TabsTrigger>
          <TabsTrigger value="settings" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-lg">Settings</TabsTrigger>
        </TabsList>

        <AnimatePresence mode="wait">
          <TabsContent value="upcoming" className="focus-visible:outline-none">
            {!meetingsUnlocked ? (
              <EmptyState
                variant="empty"
                theme="slate"
                icon={Lock}
                subtitle="MEETINGS"
                title="Meetings aren't open yet"
                description="You'll be able to schedule meetings with your faculty mentor and your group once the application window opens for this term."
              />
            ) : meetingsQuery.isError ? (
              <EmptyState
                variant="error"
                theme="cyan"
                title="Couldn't load meetings"
                description="Something went wrong while fetching your meetings."
                action={<Button onClick={() => meetingsQuery.refetch()}>Retry</Button>}
              />
            ) : upcoming.length === 0 ? (
              <EmptyState
                variant="empty"
                theme="cyan"
                icon={Calendar}
                subtitle="MEETINGS"
                title="No Active Meetings"
                description="You don't have any meetings in progress with your faculty mentor."
              />
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {upcoming.map(renderMeetingCard)}
              </div>
            )}
          </TabsContent>

          <TabsContent value="past" className="focus-visible:outline-none">
            {past.length === 0 ? (
              <EmptyState
                variant="empty"
                theme="slate"
                icon={Clock}
                title="No Past Meetings"
                description="Approved and cancelled meetings will appear here."
              />
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {past.map(renderMeetingCard)}
              </div>
            )}
          </TabsContent>

          <TabsContent value="settings" className="focus-visible:outline-none space-y-4 max-w-2xl">
            <CalendarConnectCard />
          </TabsContent>
        </AnimatePresence>
      </Tabs>

      {/* SCHEDULE (SUPERVISOR) MODAL */}
      <Dialog open={showScheduleModal} onOpenChange={setShowScheduleModal}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-xl">Schedule Meeting</DialogTitle>
            <DialogDescription>Schedule a meeting with your faculty mentor.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleMeeting} className="space-y-6 py-2">
            <div className="space-y-2">
              <Label>Date & Time</Label>
              <MeetingDateTimePicker
                value={scheduleForm.meetingDate ? new Date(scheduleForm.meetingDate) : undefined}
                onChange={(date) => setScheduleForm({ ...scheduleForm, meetingDate: format(date, "yyyy-MM-dd'T'HH:mm:ss") })}
                placeholder="Pick date & time"
              />
            </div>
            <div className="space-y-2">
              <Label>Meeting Mode</Label>
              <div className="grid grid-cols-2 gap-4">
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleForm.mode === 'online' ? "border-cyan-500 bg-cyan-50/50 text-cyan-700" : "border-slate-200 text-slate-600")} onClick={() => setScheduleForm({ ...scheduleForm, mode: 'online' })}>
                  <Video className="w-6 h-6" /><span className="font-medium text-sm">Online Meeting</span>
                </div>
                <div className={cn("cursor-pointer border-2 rounded-xl p-4 flex flex-col items-center gap-2", scheduleForm.mode === 'in-person' ? "border-cyan-500 bg-cyan-50/50 text-cyan-700" : "border-slate-200 text-slate-600")} onClick={() => setScheduleForm({ ...scheduleForm, mode: 'in-person' })}>
                  <MapPin className="w-6 h-6" /><span className="font-medium text-sm">In-Person</span>
                </div>
              </div>
            </div>
            {scheduleForm.mode === 'online' ? (
              <div className="space-y-2">
                <Label>Meeting Link</Label>
                <div className="relative">
                  <Link className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <Input placeholder="https://meet.google.com/..." value={scheduleForm.meetUrl} onChange={(e) => setScheduleForm({ ...scheduleForm, meetUrl: e.target.value })} className="pl-9" />
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Location</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <Input placeholder="e.g. Faculty Cabin, Lab..." value={scheduleForm.location} onChange={(e) => setScheduleForm({ ...scheduleForm, location: e.target.value })} required className="pl-9" />
                </div>
              </div>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowScheduleModal(false)}>Cancel</Button>
              <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white min-w-[150px]" disabled={scheduleMeeting.isPending}>
                {scheduleMeeting.isPending ? <><Clock className="w-4 h-4 mr-2 animate-spin" />Scheduling...</> : <><Plus className="w-4 h-4 mr-2" />Schedule</>}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
              <Label>Meeting Link (optional)</Label>
              <Input placeholder="https://meet.google.com/..." value={internalForm.meetUrl} onChange={(e) => setInternalForm({ ...internalForm, meetUrl: e.target.value, mode: 'online' })} />
            </div>
            <div className="space-y-2">
              <Label>Or Location (optional)</Label>
              <Input placeholder="e.g. Library, Common Room..." value={internalForm.location} onChange={(e) => setInternalForm({ ...internalForm, location: e.target.value, mode: 'in-person' })} />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowInternalModal(false)}>Cancel</Button>
              <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white min-w-[150px]" disabled={scheduleInternal.isPending}>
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
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white" onClick={submitReschedule} disabled={requestReschedule.isPending}>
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
        <p className="text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5">
          Draft summary restored from your last visit.
        </p>
      )}
      {meeting.attendees && meeting.attendees.length > 0 && (
        <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-sm">
          <div className="font-semibold text-slate-700 mb-1">Attendance (recorded by faculty)</div>
          {meeting.attendees.map((a) => {
            const student = typeof a.studentId === 'string' ? undefined : a.studentId;
            const id = typeof a.studentId === 'string' ? a.studentId : a.studentId._id;
            return (
              <div key={id} className="flex justify-between text-slate-600">
                <span>{student?.name || 'Student'}</span>
                <span className={a.present ? 'text-emerald-600' : 'text-red-500'}>{a.present ? 'Present' : 'Absent'}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="space-y-1.5">
        <Label>MoM PDF *</Label>
        <label className={cn(
          'flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-6 cursor-pointer transition-colors',
          momFile ? 'border-emerald-400 bg-emerald-50/50' : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
        )}>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => setMomFile(e.target.files?.[0] || null)}
          />
          <Upload className={cn('w-6 h-6', momFile ? 'text-emerald-600' : 'text-slate-400')} />
          {momFile ? (
            <span className="text-sm font-medium text-slate-700">{momFile.name} ({formatFileSize(momFile.size)})</span>
          ) : (
            <span className="text-sm text-slate-500">Click to upload PDF (max 10MB)</span>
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
        <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleSubmit} disabled={submitMom.isPending}>
          {submitMom.isPending ? 'Submitting...' : 'Submit for Review'}
        </Button>
      </DialogFooter>
    </div>
  );
}
