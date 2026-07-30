import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2, ArrowUp, ArrowDown, AlertCircle } from 'lucide-react';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { Button } from '../../../../../components/ui/Button';
import { Textarea } from '../../../../../components/ui/Textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../../components/ui/select';
import { StepShell } from './StepShell';
import { Dom, DomComponent } from '../../types';

interface DomStepProps {
  dom: Dom;
  readOnly: boolean;
  saving: boolean;
  onSave: (dom: Dom) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return /^[a-z0-9]/.test(slug) ? slug : `c-${slug}`.replace(/-+$/, '') || 'component';
}

export function DomStep({ dom, readOnly, saving, onSave, onNext, onBack }: DomStepProps) {
  const [components, setComponents] = useState<DomComponent[]>(dom.components);
  const [gradingMode, setGradingMode] = useState(dom.gradingMode);
  const [internalSplit, setInternalSplit] = useState(dom.internalSplit ?? 60);
  const [externalSplit, setExternalSplit] = useState(dom.externalSplit ?? 40);
  const [keyOverrides, setKeyOverrides] = useState<Record<number, boolean>>({});

  const updateComponent = (idx: number, patch: Partial<DomComponent>) => {
    setComponents((prev) => prev.map((c, i) => {
      if (i !== idx) return c;
      const next = { ...c, ...patch };
      if (patch.name !== undefined && !keyOverrides[idx]) {
        next.key = slugify(patch.name);
      }
      return next;
    }));
  };

  const addComponent = () => {
    const nextOrder = components.length ? Math.max(...components.map((c) => c.order)) + 1 : 0;
    setComponents((prev) => [
      ...prev,
      { key: `component-${nextOrder}`, name: '', kind: 'internal', conductedMarks: 20, convertedWeight: 10, order: nextOrder },
    ]);
  };

  const removeComponent = (idx: number) => {
    setComponents((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveComponent = (idx: number, dir: -1 | 1) => {
    setComponents((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy.map((c, i) => ({ ...c, order: i }));
    });
  };

  const validate = (): string | null => {
    if (components.some((c) => !c.name.trim())) return 'Every component needs a name.';
    if (components.some((c) => !/^[a-z0-9][a-z0-9-]*$/.test(c.key))) return 'Component keys must be lowercase slugs (a-z, 0-9, "-").';
    const keys = components.map((c) => c.key);
    if (new Set(keys).size !== keys.length) return 'Component keys must be unique.';
    const hasExternal = components.some((c) => c.kind === 'external');
    if (gradingMode === 'internal-external' && !hasExternal) return 'internal-external mode requires at least one external component.';
    if (gradingMode === 'internal-only' && hasExternal) return 'internal-only mode cannot contain external components.';
    if (gradingMode === 'internal-external' && internalSplit + externalSplit !== 100) return 'Internal + external split must sum to exactly 100.';
    return null;
  };

  const handleSave = async () => {
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }
    const payload: Dom = {
      components: components.map((c, i) => ({ ...c, order: i })),
      gradingMode,
      ...(gradingMode === 'internal-external' ? { internalSplit, externalSplit } : {}),
    };
    await onSave(payload);
    onNext();
  };

  return (
    <StepShell
      title="Assessment DOM"
      description="Define the assessment components that make up this track's grading structure."
      readOnly={readOnly}
      readOnlyNote="DOM is locked — the track is finalized or archived. Archive this track and create a new one to change it."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      nextLabel={saving ? 'Saving…' : 'Save & continue'}
      saving={saving}
    >
      <div className="space-y-6">
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label>Grading mode</Label>
            <Select value={gradingMode} onValueChange={(v) => setGradingMode(v as Dom['gradingMode'])} disabled={readOnly}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="internal-only">Internal only</SelectItem>
                <SelectItem value="internal-external">Internal + external</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {gradingMode === 'internal-external' && (
            <>
              <div className="space-y-2">
                <Label>Internal split (%)</Label>
                <Input type="number" min={0} max={100} value={internalSplit} disabled={readOnly}
                  onChange={(e) => setInternalSplit(Number(e.target.value) || 0)} />
              </div>
              <div className="space-y-2">
                <Label>External split (%)</Label>
                <Input type="number" min={0} max={100} value={externalSplit} disabled={readOnly}
                  onChange={(e) => setExternalSplit(Number(e.target.value) || 0)} />
              </div>
            </>
          )}
        </div>
        {gradingMode === 'internal-external' && internalSplit + externalSplit !== 100 && (
          <div className="flex items-center gap-2 text-sm text-warning bg-warning/10 border border-warning/20 rounded-lg px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Internal + external split currently sums to {internalSplit + externalSplit}, must equal 100.
          </div>
        )}

        <div className="space-y-3">
          {components.length === 0 && (
            <p className="text-sm text-textSecondary">No components yet. Add at least one before finalizing.</p>
          )}
          {components.map((c, idx) => (
            <div key={idx} className="border border-border rounded-xl p-4 space-y-3 bg-surface">
              <div className="grid sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4 space-y-1">
                  <Label className="text-xs">Name</Label>
                  <Input
                    value={c.name}
                    maxLength={100}
                    placeholder='e.g. "CLA-1"'
                    disabled={readOnly}
                    onChange={(e) => updateComponent(idx, { name: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <Label className="text-xs">Key</Label>
                  <Input
                    value={c.key}
                    maxLength={50}
                    disabled={readOnly}
                    onChange={(e) => {
                      setKeyOverrides((p) => ({ ...p, [idx]: true }));
                      updateComponent(idx, { key: e.target.value.toLowerCase() });
                    }}
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs">Kind</Label>
                  <Select value={c.kind} onValueChange={(v) => updateComponent(idx, { kind: v as DomComponent['kind'] })} disabled={readOnly}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="internal">Internal</SelectItem>
                      <SelectItem value="external">External</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-3 flex items-center justify-end gap-1">
                  <Button type="button" variant="ghost" size="icon" disabled={readOnly || idx === 0} onClick={() => moveComponent(idx, -1)}>
                    <ArrowUp className="w-4 h-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" disabled={readOnly || idx === components.length - 1} onClick={() => moveComponent(idx, 1)}>
                    <ArrowDown className="w-4 h-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" disabled={readOnly} onClick={() => removeComponent(idx)}>
                    <Trash2 className="w-4 h-4 text-error" />
                  </Button>
                </div>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Conducted marks (1-1000)</Label>
                  <Input type="number" min={1} max={1000} value={c.conductedMarks} disabled={readOnly}
                    onChange={(e) => updateComponent(idx, { conductedMarks: Number(e.target.value) || 0 })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Converted weight (0-1000)</Label>
                  <Input type="number" min={0} max={1000} value={c.convertedWeight} disabled={readOnly}
                    onChange={(e) => updateComponent(idx, { convertedWeight: Number(e.target.value) || 0 })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Rubric URL (optional)</Label>
                  <Input value={c.rubricUrl ?? ''} maxLength={2000} disabled={readOnly}
                    onChange={(e) => updateComponent(idx, { rubricUrl: e.target.value || undefined })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Rubric text (optional, max 20000 chars)</Label>
                <Textarea
                  value={c.rubricText ?? ''}
                  maxLength={20000}
                  disabled={readOnly}
                  onChange={(e) => updateComponent(idx, { rubricText: e.target.value || undefined })}
                  className="min-h-[60px]"
                />
              </div>
            </div>
          ))}
        </div>

        {!readOnly && (
          <Button type="button" variant="outline" onClick={addComponent}>
            <Plus className="w-4 h-4 mr-2" /> Add component
          </Button>
        )}
      </div>
    </StepShell>
  );
}
