import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { Button } from '../../../../../components/ui/Button';
import { StepShell } from './StepShell';
import { FieldLimit } from '../../types';

interface FieldLimitsStepProps {
  fieldLimits: FieldLimit[];
  readOnly: boolean;
  saving: boolean;
  onSave: (limits: FieldLimit[]) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

export function FieldLimitsStep({ fieldLimits, readOnly, saving, onSave, onNext, onBack }: FieldLimitsStepProps) {
  const [rows, setRows] = useState<FieldLimit[]>(fieldLimits);

  const updateRow = (idx: number, patch: Partial<FieldLimit>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSave = async () => {
    const cleaned = rows.filter((r) => r.field.trim());
    await onSave(cleaned);
    onNext();
  };

  return (
    <StepShell
      title="Field character limits"
      description='Free-text field caps, e.g. "proposal.description" min/max characters. Leave blank for no bound.'
      readOnly={readOnly}
      readOnlyNote="This term is archived and read-only."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="space-y-3">
        {rows.map((r, idx) => (
          <div key={idx} className="grid sm:grid-cols-12 gap-3 items-end border border-slate-200 rounded-xl p-3">
            <div className="sm:col-span-6 space-y-1">
              <Label className="text-xs">Field identifier</Label>
              <Input value={r.field} maxLength={100} placeholder='e.g. "proposal.description"' disabled={readOnly}
                onChange={(e) => updateRow(idx, { field: e.target.value })} />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Min chars</Label>
              <Input type="number" min={0} value={r.minChars ?? ''} disabled={readOnly}
                onChange={(e) => updateRow(idx, { minChars: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Max chars</Label>
              <Input type="number" min={1} value={r.maxChars ?? ''} disabled={readOnly}
                onChange={(e) => updateRow(idx, { maxChars: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Button type="button" variant="ghost" size="icon" disabled={readOnly} onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}>
                <Trash2 className="w-4 h-4 text-red-500" />
              </Button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-500">No field limits configured yet.</p>}
        {!readOnly && (
          <Button type="button" variant="outline" onClick={() => setRows((prev) => [...prev, { field: '' }])}>
            <Plus className="w-4 h-4 mr-2" /> Add field limit
          </Button>
        )}
      </div>
    </StepShell>
  );
}
