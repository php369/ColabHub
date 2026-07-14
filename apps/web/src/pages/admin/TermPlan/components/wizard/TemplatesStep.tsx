import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2, UploadCloud, FileText, ExternalLink, Loader2 } from 'lucide-react';
import { Input } from '../../../../../components/ui/Input';
import { Label } from '../../../../../components/ui/label';
import { Button } from '../../../../../components/ui/Button';
import { Checkbox } from '../../../../../components/ui/checkbox';
import { StepShell } from './StepShell';
import { Templates, TexTemplate, TexTemplateField } from '../../types';

interface TemplatesStepProps {
  templates: Templates;
  readOnly: boolean;
  saving: boolean;
  onSaveFields: (templates: Templates) => Promise<void>;
  onUpload: (kind: 'mom' | 'report', file: File) => Promise<void>;
  onNext: () => void;
  onBack: () => void;
}

const emptyTemplate = (): TexTemplate => ({ fields: [] });

function TemplateEditor({
  kind,
  label,
  template,
  readOnly,
  onChange,
  onUpload,
}: {
  kind: 'mom' | 'report';
  label: string;
  template: TexTemplate;
  readOnly: boolean;
  onChange: (t: TexTemplate) => void;
  onUpload: (file: File) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const updateField = (idx: number, patch: Partial<TexTemplateField>) => {
    onChange({ ...template, fields: template.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)) });
  };

  const addField = () => {
    onChange({ ...template, fields: [...template.fields, { key: '', label: '', required: false }] });
  };

  const removeField = (idx: number) => {
    onChange({ ...template, fields: template.fields.filter((_, i) => i !== idx) });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.tex')) {
      toast.error('Template must be a .tex file');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Template must be under 5MB');
      return;
    }
    setUploading(true);
    try {
      await onUpload(file);
      toast.success(`${label} template uploaded`);
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="border border-slate-200 rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-slate-800">{label} template</h4>
        {template.templateUrl && (
          <a
            href={template.templateUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2"
          >
            <FileText className="w-3.5 h-3.5" /> Current file <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {!readOnly && (
        <div>
          <input ref={fileInputRef} type="file" accept=".tex" className="hidden" onChange={handleFileChange} />
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
            {uploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UploadCloud className="w-4 h-4 mr-2" />}
            {template.templateUrl ? 'Replace .tex file' : 'Upload .tex file'}
          </Button>
        </div>
      )}
      {!template.templateUrl && <p className="text-xs text-slate-400">No file uploaded yet.</p>}

      <div className="space-y-2">
        <Label className="text-xs">Field spec (student-facing form fields)</Label>
        {template.fields.map((f, idx) => (
          <div key={idx} className="grid sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-3 space-y-1">
              <Label className="text-[11px] text-slate-500">Key</Label>
              <Input value={f.key} maxLength={50} disabled={readOnly} onChange={(e) => updateField(idx, { key: e.target.value })} />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <Label className="text-[11px] text-slate-500">Label</Label>
              <Input value={f.label} maxLength={200} disabled={readOnly} onChange={(e) => updateField(idx, { label: e.target.value })} />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px] text-slate-500">Min chars</Label>
              <Input type="number" min={0} value={f.minChars ?? ''} disabled={readOnly}
                onChange={(e) => updateField(idx, { minChars: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px] text-slate-500">Max chars</Label>
              <Input type="number" min={1} value={f.maxChars ?? ''} disabled={readOnly}
                onChange={(e) => updateField(idx, { maxChars: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </div>
            <div className="sm:col-span-1 flex items-center gap-1">
              <Checkbox checked={!!f.required} disabled={readOnly} onCheckedChange={(v) => updateField(idx, { required: !!v })} />
              <Label className="text-[11px] text-slate-500">Req.</Label>
            </div>
            <div className="sm:col-span-1 flex justify-end">
              <Button type="button" variant="ghost" size="icon" disabled={readOnly} onClick={() => removeField(idx)}>
                <Trash2 className="w-4 h-4 text-red-500" />
              </Button>
            </div>
          </div>
        ))}
        {!readOnly && (
          <Button type="button" variant="outline" size="sm" onClick={addField}>
            <Plus className="w-4 h-4 mr-1" /> Add field
          </Button>
        )}
      </div>
    </div>
  );
}

export function TemplatesStep({ templates, readOnly, saving, onSaveFields, onUpload, onNext, onBack }: TemplatesStepProps) {
  const [mom, setMom] = useState<TexTemplate>(templates.mom ?? emptyTemplate());
  const [report, setReport] = useState<TexTemplate>(templates.report ?? emptyTemplate());

  // Re-sync the uploaded file URL after an upload refetches the track, without
  // clobbering in-progress field-spec edits made in this step.
  useEffect(() => {
    setMom((prev) => ({ ...prev, templateUrl: templates.mom?.templateUrl }));
    setReport((prev) => ({ ...prev, templateUrl: templates.report?.templateUrl }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates.mom?.templateUrl, templates.report?.templateUrl]);

  const handleSave = async () => {
    await onSaveFields({ mom, report });
    onNext();
  };

  const handleUpload = async (kind: 'mom' | 'report', file: File) => {
    await onUpload(kind, file);
    // Sync local field state's templateUrl will be refreshed by parent re-render via `templates` prop;
    // for immediate UX, set a placeholder flag so the "current file" link appears without a full refetch wait.
  };

  return (
    <StepShell
      title="MoM & report templates"
      description="Upload .tex templates and define the field spec each renders from. The compile pipeline that consumes these is built in a later phase."
      readOnly={readOnly}
      readOnlyNote="This term is archived and read-only."
      onBack={onBack}
      onNext={readOnly ? onNext : handleSave}
      saving={saving}
    >
      <div className="space-y-5">
        <TemplateEditor kind="mom" label="Minutes of Meeting (MoM)" template={mom} readOnly={readOnly} onChange={setMom} onUpload={(f) => handleUpload('mom', f)} />
        <TemplateEditor kind="report" label="Report" template={report} readOnly={readOnly} onChange={setReport} onUpload={(f) => handleUpload('report', f)} />
      </div>
    </StepShell>
  );
}
