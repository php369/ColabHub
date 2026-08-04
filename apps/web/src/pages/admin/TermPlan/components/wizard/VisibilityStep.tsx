import { useState } from 'react';
import { Label } from '../../../../../components/ui/label';
import { Switch } from '../../../../../components/ui/switch';
import { StepShell } from './StepShell';
import { Visibility } from '../../types';

interface VisibilityStepProps {
  visibility: Visibility;
  readOnly: boolean;
  saving: boolean;
  onSave: (v: Visibility) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

export function VisibilityStep({ visibility, readOnly, saving, onSave, onNext, onBack }: VisibilityStepProps) {
  const [form, setForm] = useState<Visibility>(visibility);

  const handleSave = async () => {
    await onSave(form);
    onNext();
  };

  return (
    <StepShell
      title="Visibility"
      description="Controls what students can see about their assessment."
      readOnly={readOnly}
      readOnlyNote="This term is archived and read-only."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="flex items-center justify-between gap-3 border border-border rounded-xl p-3 md:p-4">
        <div className="min-w-0">
          <Label>Internal marks visible to students</Label>
          <p className="text-xs text-textSecondary">If off, students only see external/final marks, not the internal component breakdown.</p>
        </div>
        <Switch
          checked={form.internalMarksVisibleToStudents}
          disabled={readOnly}
          onCheckedChange={(v) => setForm({ internalMarksVisibleToStudents: v })}
          className="shrink-0"
        />
      </div>
    </StepShell>
  );
}
