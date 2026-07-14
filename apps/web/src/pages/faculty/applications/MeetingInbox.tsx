import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../../utils/api';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import { Label } from '../../../components/ui/label';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';

interface FacultyMeetingRequest {
  _id: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled';
  purpose?: string;
  proposedSlots: Array<{ start: string; end?: string; note?: string }>;
  confirmedSlotIndex?: number;
  requesterId?: { _id: string; name: string; email: string; studentId?: string };
  groupId?: { _id: string; groupName?: string; groupCode: string };
  projectId?: { _id: string; title: string };
  createdAt: string;
}

/** Application-phase meeting-request inbox: confirm one proposed slot or decline. */
export function MeetingInbox() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('pending');
  const [responding, setResponding] = useState<{ request: FacultyMeetingRequest; action: 'confirm' | 'decline' } | null>(null);
  const [slotIndex, setSlotIndex] = useState(0);
  const [note, setNote] = useState('');

  const { data: requests } = useQuery({
    queryKey: ['faculty-meeting-requests', statusFilter],
    queryFn: async () => {
      const res = await api.get<FacultyMeetingRequest[]>(
        '/application-phase/meeting-requests/faculty',
        statusFilter ? { status: statusFilter } : undefined
      );
      return res.success ? (res.data ?? []) : [];
    },
  });

  const respond = useMutation({
    mutationFn: async ({ request, action }: { request: FacultyMeetingRequest; action: 'confirm' | 'decline' }) => {
      const res = await api.post(`/application-phase/meeting-requests/${request._id}/${action}`,
        action === 'confirm' ? { slotIndex, note: note || undefined } : { note: note || undefined });
      if (!res.success) throw new Error(res.error?.message || 'Failed to respond');
      return res.data;
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.action === 'confirm' ? 'Meeting confirmed' : 'Request declined');
      queryClient.invalidateQueries({ queryKey: ['faculty-meeting-requests'] });
      setResponding(null);
      setNote('');
      setSlotIndex(0);
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to respond'),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Meeting requests from applicants</h2>
        </div>
        <select
          className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
        >
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="declined">Declined</option>
          <option value="">All</option>
        </select>
      </div>

      {!requests?.length && (
        <GlassCard className="p-8 text-center">
          <p className="text-sm text-muted-foreground">No meeting requests here.</p>
        </GlassCard>
      )}

      {requests?.map(r => (
        <GlassCard key={r._id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium">
                {r.requesterId?.name ?? 'Student'}
                {r.groupId && <span className="text-muted-foreground"> · group {r.groupId.groupName || r.groupId.groupCode}</span>}
                {r.projectId && <span className="text-muted-foreground"> · re: {r.projectId.title}</span>}
              </p>
              {r.purpose && <p className="mt-1 text-xs text-muted-foreground">{r.purpose}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.proposedSlots.map((slot, i) => (
                  <Badge key={i} variant={r.confirmedSlotIndex === i ? 'success' : 'outline'} size="sm">
                    {new Date(slot.start).toLocaleString()}
                  </Badge>
                ))}
              </div>
            </div>
            {r.status === 'pending' ? (
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => { setResponding({ request: r, action: 'confirm' }); setSlotIndex(0); }}>
                  Confirm
                </Button>
                <Button size="sm" variant="outline" onClick={() => setResponding({ request: r, action: 'decline' })}>
                  Decline
                </Button>
              </div>
            ) : (
              <Badge variant={r.status === 'confirmed' ? 'success' : 'secondary'}>{r.status}</Badge>
            )}
          </div>
        </GlassCard>
      ))}

      <Dialog open={responding !== null} onOpenChange={v => !v && setResponding(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{responding?.action === 'confirm' ? 'Confirm a slot' : 'Decline this request'}</DialogTitle>
            <DialogDescription>
              {responding?.action === 'confirm'
                ? 'Pick which proposed slot works for you.'
                : 'The students will be notified. You can add a note.'}
            </DialogDescription>
          </DialogHeader>

          {responding?.action === 'confirm' && (
            <div className="space-y-2">
              {responding.request.proposedSlots.map((slot, i) => (
                <label key={i} className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 text-sm">
                  <input
                    type="radio"
                    name="slot"
                    checked={slotIndex === i}
                    onChange={() => setSlotIndex(i)}
                  />
                  {new Date(slot.start).toLocaleString()}
                  {slot.note && <span className="text-xs text-muted-foreground">({slot.note})</span>}
                </label>
              ))}
            </div>
          )}

          <div>
            <Label htmlFor="mr-note">Note (optional)</Label>
            <Textarea id="mr-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setResponding(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={respond.isPending}
              onClick={() => responding && respond.mutate(responding)}
            >
              {respond.isPending ? 'Working…' : responding?.action === 'confirm' ? 'Confirm meeting' : 'Decline request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
