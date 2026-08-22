import { format } from 'date-fns';
import { Plus, Video, MapPin, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Label } from '../../../components/ui/label';
import { Textarea } from '../../../components/ui/Textarea';
import { Input } from '../../../components/ui/Input';
import { MeetingDateTimePicker } from '../../../components/ui/MeetingDateTimePicker';
import { DurationInput } from '../../../components/ui/DurationInput';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '../../../components/ui/dialog';
import { useCreateMeetingRequest } from './hooks';
import { useFormGuard } from '../../../contexts/FormGuardContext';
import { useDraftForm } from '../../../hooks/useDraftForm';
import { cn } from '../../../utils/cn';

/** Slot-proposal dialog, opened from a marketplace faculty card or the Meetings page. */
export function MeetingRequestDialog({ open, onClose, trackId, faculty, projectId }: {
  open: boolean;
  onClose: () => void;
  trackId: string;
  faculty: { _id: string; name: string };
  projectId?: string;
}) {
  const create = useCreateMeetingRequest();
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
          <DialogTitle>Request a meeting</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {restored && isDirty && (
            <p className="rounded-lg border border-info/20 bg-info/10 px-3 py-1.5 text-xs text-info">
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
                    'flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-xs font-medium transition-colors',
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
          <Button variant="primary" loading={create.isPending} disabled={!valid} onClick={submit}>
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
