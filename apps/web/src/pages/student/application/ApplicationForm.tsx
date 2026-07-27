import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Label } from '../../../components/ui/label';
import { Badge } from '../../../components/ui/Badge';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../utils/api';
import { useSubmitApplications } from './hooks';
import type { PhaseState } from './types';

/**
 * Item 2 — form dedup: everything already on the profile (name, email, reg no,
 * department, specialisation) is shown read-only; the student only supplies
 * what the profile can't know (CGPA, semester, research areas).
 */
export function ApplicationFormDialog({ open, onClose, trackId, state, selectedProjects }: {
  open: boolean;
  onClose: () => void;
  trackId: string;
  state: PhaseState;
  selectedProjects: string[];
}) {
  const { user, updateUser } = useAuth();
  const submit = useSubmitApplications(trackId);
  const [cgpa, setCgpa] = useState('');
  const [semester, setSemester] = useState('');
  const [areas, setAreas] = useState<string[]>([]);
  const [areaOther, setAreaOther] = useState('');
  const [catalogue, setCatalogue] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    api.get<string[]>('/application-phase/research-areas')
      .then(res => { if (res.success) setCatalogue(res.data ?? []); })
      .catch(() => undefined);
  }, [open]);

  // Pre-fill CGPA from the student's profile every time the dialog opens.
  useEffect(() => {
    if (open) setCgpa(user?.cgpa != null ? String(user.cgpa) : '');
  }, [open, user?.cgpa]);

  const profile: any = user?.profile ?? {};
  const department = profile.department || (user as any)?.department || '';
  const specialisation = profile.specialisation || profile.specialization || (user as any)?.specialisation || '';

  const isGroup = !!state.group;
  const needsOther = areas.includes('Other');
  // Semester-1 students have no CGPA yet — the field doesn't apply to them.
  const isFresher = semester !== '' && Number(semester) === 1;
  // A group application speaks for every member — each of them (not just the
  // submitter) needs their own CGPA on file before this can go in, since
  // there's no way to fill it in for a teammate from this dialog.
  const teammatesMissingCgpa = isGroup && !isFresher
    ? (state.group?.members ?? []).filter(m => m._id !== user?.id && m.cgpa == null)
    : [];
  const valid = selectedProjects.length > 0
    && semester !== ''
    && (isFresher || cgpa.trim() !== '')
    && teammatesMissingCgpa.length === 0
    && areas.length >= 1 && areas.length <= 5
    && (!needsOther || areaOther.trim().length > 0);

  const toggleArea = (area: string) => {
    setAreas(prev => prev.includes(area)
      ? prev.filter(a => a !== area)
      : prev.length < 5 ? [...prev, area] : prev);
  };

  const handleSubmit = () => {
    if (!valid) return;
    submit.mutate({
      selectedProjects,
      isGroupApplication: isGroup,
      cgpa: isFresher ? undefined : Number(cgpa),
      semester: Number(semester),
      researchAreas: areas,
      researchAreasOther: needsOther ? areaOther.trim() : undefined,
    }, {
      onSuccess: () => {
        // The server already persisted this onto the profile — just keep the
        // locally cached user in sync without a refetch.
        if (!isFresher) updateUser({ cgpa: Number(cgpa) });
        onClose();
      },
      onError: (e: any) => {
        if (String(e?.message).toLowerCase().includes('quota')) {
          toast.info('Tip: revoke a pending application to free a slot.');
        }
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Apply to {selectedProjects.length} project{selectedProjects.length === 1 ? '' : 's'}</DialogTitle>
          <DialogDescription>
            {isGroup
              ? 'This application is submitted on behalf of your whole group.'
              : 'This is a solo application.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <ReadOnlyField label="Name" value={user?.name ?? ''} />
            <ReadOnlyField label="Email" value={user?.email ?? ''} />
            <ReadOnlyField label="Department" value={department || '—'} />
            <ReadOnlyField label="Specialisation" value={specialisation || '—'} />
          </div>
          <p className="text-xs text-muted-foreground">
            These come from your profile and can't be edited here — update your profile if something is wrong.
          </p>

          {teammatesMissingCgpa.length > 0 && (
            <p className="rounded-md border border-warning/20 bg-warning/10 px-3 py-2 text-xs text-warning">
              Waiting on CGPA from {teammatesMissingCgpa.map(m => m.name).join(', ')} — each group member
              needs to set their own CGPA from their Profile page before this application can be submitted.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="app-cgpa">{isFresher ? 'CGPA (not applicable)' : 'CGPA *'}</Label>
              <Input
                id="app-cgpa"
                type="number"
                min={0}
                max={10}
                step={0.01}
                value={isFresher ? '' : cgpa}
                onChange={e => setCgpa(e.target.value)}
                disabled={isFresher}
                placeholder="8.50"
              />
            </div>
            <div>
              <Label htmlFor="app-sem">Current semester *</Label>
              <Input
                id="app-sem"
                type="number"
                min={1}
                max={10}
                value={semester}
                onChange={e => setSemester(e.target.value)}
                placeholder="5"
              />
            </div>
          </div>

          <div>
            <Label>Research areas * (1–5)</Label>
            <div className="mt-2 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {catalogue.map(area => (
                <button
                  key={area}
                  type="button"
                  onClick={() => toggleArea(area)}
                  className="focus:outline-none"
                >
                  <Badge variant={areas.includes(area) ? 'info' : 'outline'} size="sm">{area}</Badge>
                </button>
              ))}
            </div>
            {needsOther && (
              <Input
                className="mt-2"
                placeholder="Specify your other research area"
                maxLength={80}
                value={areaOther}
                onChange={e => setAreaOther(e.target.value)}
              />
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!valid || submit.isPending} onClick={handleSubmit}>
            {submit.isPending ? 'Submitting…' : 'Submit application'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <Input value={value} readOnly disabled className="mt-1 bg-muted/50" />
    </div>
  );
}
