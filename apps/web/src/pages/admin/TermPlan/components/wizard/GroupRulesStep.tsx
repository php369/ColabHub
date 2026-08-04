import { useState } from 'react';
import { toast } from 'sonner';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { Switch } from '../../../../../components/ui/switch';
import { StepShell } from './StepShell';
import { GroupRules } from '../../types';

interface GroupRulesStepProps {
  groupRules: GroupRules;
  readOnly: boolean;
  saving: boolean;
  onSave: (rules: GroupRules) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

export function GroupRulesStep({ groupRules, readOnly, saving, onSave, onNext, onBack }: GroupRulesStepProps) {
  const [form, setForm] = useState<GroupRules>(groupRules);

  const handleSave = async () => {
    if (form.minSize > form.maxSize) {
      toast.error('Min group size cannot exceed max group size.');
      return;
    }
    await onSave(form);
    onNext();
  };

  return (
    <StepShell
      title="Group rules"
      description="Bounds for group size and per-faculty/per-student application caps."
      readOnly={readOnly}
      readOnlyNote="This term is archived and read-only."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 border border-border rounded-xl p-3 md:p-4">
          <div className="min-w-0">
            <Label>Allow solo groups</Label>
            <p className="text-xs text-textSecondary">If off, every group needs at least 2 members regardless of minSize.</p>
          </div>
          <Switch checked={form.allowSolo} disabled={readOnly} onCheckedChange={(v) => setForm((f) => ({ ...f, allowSolo: v }))} className="shrink-0" />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Min group size</Label>
            <Input type="number" min={1} max={50} value={form.minSize} disabled={readOnly}
              onChange={(e) => setForm((f) => ({ ...f, minSize: Number(e.target.value) || 1 }))} />
          </div>
          <div className="space-y-2">
            <Label>Max group size</Label>
            <Input type="number" min={1} max={50} value={form.maxSize} disabled={readOnly}
              onChange={(e) => setForm((f) => ({ ...f, maxSize: Number(e.target.value) || 1 }))} />
          </div>
          <div className="space-y-2">
            <Label>Max groups per faculty</Label>
            <Input type="number" min={1} max={500} value={form.maxGroupsPerFaculty} disabled={readOnly}
              onChange={(e) => setForm((f) => ({ ...f, maxGroupsPerFaculty: Number(e.target.value) || 1 }))} />
          </div>
          <div className="space-y-2">
            <Label>Max applications per student</Label>
            <Input type="number" min={1} max={100} value={form.maxApplicationsPerStudent} disabled={readOnly}
              onChange={(e) => setForm((f) => ({ ...f, maxApplicationsPerStudent: Number(e.target.value) || 1 }))} />
          </div>
        </div>
      </div>
    </StepShell>
  );
}
