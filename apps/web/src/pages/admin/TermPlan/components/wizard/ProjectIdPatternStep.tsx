import { useState } from 'react';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { StepShell } from './StepShell';
import { PROJECT_ID_TOKENS } from '../../types';

interface ProjectIdPatternStepProps {
  pattern: string;
  readOnly: boolean;
  saving: boolean;
  onSave: (pattern: string) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

export function ProjectIdPatternStep({ pattern, readOnly, saving, onSave, onNext, onBack }: ProjectIdPatternStepProps) {
  const [value, setValue] = useState(pattern);

  const handleSave = async () => {
    await onSave(value);
    onNext();
  };

  return (
    <StepShell
      title="Project ID pattern"
      description="The token pattern used to generate human-readable project IDs when a group is accepted."
      readOnly={readOnly}
      readOnlyNote="DOM-adjacent config — locked once the track is finalized or archived."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="space-y-3">
        <Label htmlFor="projectIdPattern">Pattern</Label>
        <Input
          id="projectIdPattern"
          value={value}
          maxLength={100}
          disabled={readOnly}
          onChange={(e) => setValue(e.target.value)}
          placeholder="{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}"
        />
        <div className="text-xs text-textSecondary space-y-1">
          <p>Valid tokens (server-validated — an unknown token is rejected with a clear error on save):</p>
          <ul className="list-disc list-inside space-y-0.5">
            {PROJECT_ID_TOKENS.map((t) => (
              <li key={t.token}><code className="bg-surfaceAlt rounded px-1">{t.token}</code> — {t.description}</li>
            ))}
          </ul>
        </div>
      </div>
    </StepShell>
  );
}
