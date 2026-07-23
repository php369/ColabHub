import { format } from 'date-fns';
import { CalendarClock, Plus, Video, MapPin, X } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { Label } from '../../../components/ui/label';
import { Textarea } from '../../../components/ui/Textarea';
import { Input } from '../../../components/ui/Input';
import { EmptyState } from '../../../components/ui/EmptyState';
import { MeetingDateTimePicker } from '../../../components/ui/MeetingDateTimePicker';
import { DurationInput } from '../../../components/ui/DurationInput';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { useMyMeetingRequests, useCreateMeetingRequest, useCancelMeetingRequest, useRespondCounterProposal } from './hooks';
import { useFormGuard } from '../../../contexts/FormGuardContext';
import { useDraftForm } from '../../../hooks/useDraftForm';
import { cn } from '../../../utils/cn';
import { formatMeetingTime } from '../../../utils/meetingFormat';
import type { MeetingRequestInfo } from './types';

const STATUS_VARIANT: Record<MeetingRequestInfo['status'], 'warning' | 'success' | 'error' | 'secondary' | 'info'> = {
  pending: 'warning',
  confirmed: 'success',
  declined: 'error',
  cancelled: 'secondary',
  'counter-proposed': 'info',
};

const STATUS_LABEL: Record<MeetingRequestInfo['status'], string> = {
  pending: 'Awaiting faculty',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  'counter-proposed': 'Faculty proposed a new time',
};

/** Application-phase meeting requests: list + status for the student side. */
export function MeetingRequests({ trackId }: { trackId: string }) {
  const { data: requests } = useMyMeetingRequests(trackId);
  const cancel = useCancelMeetingRequest();
  const respondCounter = useRespondCounterProposal();

  return (
    <GlassCard className="p-6">
      <div className="mb-4 flex items-center gap-2">
        <CalendarClock className="h-5 w-5 text-primary" />
        <h3 className="font-semibold">Meeting requests</h3>
      </div>

      {!requests?.length && (
        <EmptyState
          variant="empty"
          size="sm"
          icon={CalendarClock}
          title="No meeting requests yet"
          description="Use “Request meeting” on a faculty card in the marketplace to propose slots."
        />
      )}

      <ul className="space-y-3">
        {requests?.map(r => {
          const facultyName = typeof r.facultyId === 'object' ? r.facultyId.name : 'Faculty';
          const confirmedSlot = r.counterSlot?.start
            ? r.counterSlot
            : r.confirmedSlotIndex !== undefined ? r.proposedSlots[r.confirmedSlotIndex] : undefined;
          return (
            <li key={r._id} className="rounded-lg border border-border p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{facultyName}</p>
                  {r.purpose && <p className="text-xs text-muted-foreground">{r.purpose}</p>}
                  {r.status === 'pending' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.proposedSlots.map((slot, i) => (
                        <Badge key={i} variant="outline" size="sm">{formatMeetingTime(slot.start)}</Badge>
                      ))}
                    </div>
                  )}
                  {r.status === 'counter-proposed' && r.counterSlot && (
                    <div className="mt-2 rounded-lg border border-cyan-200 bg-cyan-50 p-2.5">
                      <p className="text-xs font-semibold text-cyan-800">
                        New time proposed: {formatMeetingTime(r.counterSlot.start)}
                      </p>
                      {r.counterMode && (
                        <p className="mt-0.5 text-xs text-cyan-700">
                          {r.counterMode === 'online' ? `Online${r.counterMeetUrl ? ` — ${r.counterMeetUrl}` : ''}` : `In-person${r.counterLocation ? ` — ${r.counterLocation}` : ''}`}
                        </p>
                      )}
                      {r.counterNote && <p className="mt-1 text-xs text-cyan-700">“{r.counterNote}”</p>}
                      <div className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={respondCounter.isPending}
                          onClick={() => respondCounter.mutate({ id: r._id, action: 'accept' })}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={respondCounter.isPending}
                          onClick={() => respondCounter.mutate({ id: r._id, action: 'decline' })}
                        >
                          Decline
                        </Button>
                      </div>
                    </div>
                  )}
                  {r.status === 'confirmed' && confirmedSlot && (
                    <p className="mt-2 text-xs text-emerald-600">
                      Confirmed for {formatMeetingTime(confirmedSlot.start)}
                      {r.facultyNote ? ` — ${r.facultyNote}` : ''}
                    </p>
                  )}
                  {r.status === 'declined' && r.facultyNote && (
                    <p className="mt-2 text-xs text-muted-foreground">Note: {r.facultyNote}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={STATUS_VARIANT[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                  {r.status === 'pending' && (
                    <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate(r._id)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}

/** Slot-proposal dialog, opened from a marketplace faculty card or the Meetings page. */
export function MeetingRequestDialog({ open, onClose, trackId, faculty, projectId }: {
  open: boolean;
  onClose: () => void;
  trackId: string;
  faculty: { _id: string; name: string };
  projectId?: string;
}) {
  const create = useCreateMeetingRequest();
  // P9A.2 carry-forward: this is one of the explicitly-named "long free-text
  // forms" for draft persistence + the dirty-form guard, keyed per (track,
  // faculty) so a proposal for one faculty never bleeds into another's dialog.
  const draftId = `meeting-request-${trackId}-${faculty._id}`;
  const { value: draft, setValue: setDraft, restored, clear: clearDraft } = useDraftForm(draftId, {
    purpose: '',
    slots: [''] as string[],
    mode: '' as '' | 'online' | 'in-person',
    meetUrl: '',
    location: '',
    durationMinutes: 30,
  });
  const { purpose, slots, mode, meetUrl, location, durationMinutes } = draft;
  const setPurpose = (value: string) => setDraft(d => ({ ...d, purpose: value }));
  const setSlots = (updater: (slots: string[]) => string[]) => setDraft(d => ({ ...d, slots: updater(d.slots) }));
  const setMode = (value: '' | 'online' | 'in-person') => setDraft(d => ({ ...d, mode: value }));
  const isDirty = purpose.trim() !== '' || slots.some(s => s.trim() !== '') || !!mode;
  useFormGuard(draftId, isDirty && open);

  const validSlots = slots.filter(s => s && new Date(s).getTime() > Date.now());
  const valid = validSlots.length >= 1;

  const submit = () => {
    create.mutate({
      trackId,
      facultyId: faculty._id,
      projectId,
      purpose: purpose || undefined,
      proposedSlots: validSlots.map(s => ({ start: new Date(s).toISOString(), durationMinutes })),
      mode: mode || undefined,
      meetUrl: mode === 'online' ? (meetUrl || undefined) : undefined,
      location: mode === 'in-person' ? (location || undefined) : undefined,
    }, { onSuccess: () => { clearDraft(); onClose(); } });
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Request a meeting with {faculty.name}</DialogTitle>
          <DialogDescription>Propose up to 3 slots and, if you have one, a mode preference — the faculty confirms one of them, or proposes another time.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {restored && isDirty && (
            <p className="text-xs text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-1.5">
              Draft restored from your last visit.
            </p>
          )}
          <div>
            <Label htmlFor="mr-purpose">Purpose (optional)</Label>
            <Textarea
              id="mr-purpose"
              value={purpose}
              onChange={e => setPurpose(e.target.value)}
              maxLength={500}
              placeholder="What would you like to discuss?"
              rows={2}
            />
          </div>

          <div className="space-y-2">
            <Label>Proposed slots (future date &amp; time)</Label>
            {slots.map((slot, i) => (
              <div key={i} className="flex gap-2">
                <MeetingDateTimePicker
                  className="flex-1"
                  value={slot ? new Date(slot) : undefined}
                  onChange={date => setSlots(prev => prev.map((s, j) => (j === i ? format(date, "yyyy-MM-dd'T'HH:mm:ss") : s)))}
                />
                {slots.length > 1 && (
                  <Button variant="outline" size="sm" onClick={() => setSlots(prev => prev.filter((_, j) => j !== i))}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
            {slots.length < 3 && (
              <Button variant="outline" size="sm" onClick={() => setSlots(prev => [...prev, ''])}>
                <Plus className="mr-1 h-4 w-4" /> Add another slot
              </Button>
            )}
          </div>

          <div className="space-y-2">
            <Label>Duration</Label>
            <DurationInput value={durationMinutes} onChange={(v) => setDraft(d => ({ ...d, durationMinutes: v }))} />
          </div>

          <div className="space-y-2">
            <Label>Mode preference (optional)</Label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { key: '' as const, label: 'No preference' },
                { key: 'online' as const, label: 'Online', icon: Video },
                { key: 'in-person' as const, label: 'In-person', icon: MapPin },
              ]).map(o => (
                <button
                  key={o.key || 'none'}
                  type="button"
                  onClick={() => setMode(o.key)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-lg border-2 px-2 py-2.5 text-xs font-medium transition-colors',
                    mode === o.key ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-primary/30'
                  )}
                >
                  {o.icon && <o.icon className="h-3.5 w-3.5" />}
                  {o.label}
                </button>
              ))}
            </div>
            {mode === 'online' && (
              <Input
                placeholder="Meeting link (optional — https://meet.google.com/...)"
                value={meetUrl}
                onChange={e => setDraft(d => ({ ...d, meetUrl: e.target.value }))}
              />
            )}
            {mode === 'in-person' && (
              <Input
                placeholder="Preferred location (optional)"
                value={location}
                onChange={e => setDraft(d => ({ ...d, location: e.target.value }))}
              />
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || create.isPending} onClick={submit}>
            {create.isPending ? 'Sending…' : 'Send request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
