import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { Button } from '../../../../../components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../../components/ui/select';
import { StepShell } from './StepShell';
import { PanelConfig } from '../../types';
import { DEPARTMENTS } from '../../../../../utils/constants';

interface PanelConfigStepProps {
  panelConfig: PanelConfig;
  readOnly: boolean;
  saving: boolean;
  onSave: (config: PanelConfig) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

export function PanelConfigStep({ panelConfig, readOnly, saving, onSave, onNext, onBack }: PanelConfigStepProps) {
  const [mode, setMode] = useState<PanelConfig['mode']>(panelConfig.mode);
  const [departments, setDepartments] = useState<string[]>(panelConfig.eligibleDepartments);
  const [newDept, setNewDept] = useState('');

  const handleSave = async () => {
    await onSave({ mode, eligibleDepartments: mode === 'custom' ? departments.filter((d) => d.trim()) : [] });
    onNext();
  };

  const addDepartment = (dept: string) => {
    const trimmed = dept.trim();
    if (!trimmed || departments.includes(trimmed)) return;
    setDepartments((prev) => [...prev, trimmed]);
    setNewDept('');
  };

  return (
    <StepShell
      title="Panel configuration"
      description="Which departments can evaluate this track's projects."
      readOnly={readOnly}
      readOnlyNote="This term is archived and read-only."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <Label>Mode</Label>
          <Select value={mode} onValueChange={(v) => setMode(v as PanelConfig['mode'])} disabled={readOnly}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="same-as-project">Same as project's department</SelectItem>
              <SelectItem value="custom">Custom department list</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {mode === 'custom' && (
          <div className="space-y-3">
            <Label className="text-xs">Eligible departments</Label>
            <div className="flex flex-wrap gap-2">
              {departments.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 bg-surfaceAlt border border-border rounded-full px-3 py-1 text-sm">
                  {d}
                  {!readOnly && (
                    <button type="button" onClick={() => setDepartments((prev) => prev.filter((x) => x !== d))}>
                      <Trash2 className="w-3 h-3 text-error" />
                    </button>
                  )}
                </span>
              ))}
              {departments.length === 0 && <p className="text-sm text-textSecondary">No departments added yet.</p>}
            </div>
            {!readOnly && (
              <div className="flex gap-2">
                <Input
                  value={newDept}
                  placeholder="Type a department name…"
                  maxLength={100}
                  list="term-plan-department-suggestions"
                  onChange={(e) => setNewDept(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addDepartment(newDept);
                    }
                  }}
                />
                <datalist id="term-plan-department-suggestions">
                  {DEPARTMENTS.map((d) => <option key={d} value={d} />)}
                </datalist>
                <Button type="button" variant="outline" onClick={() => addDepartment(newDept)}>
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </StepShell>
  );
}
