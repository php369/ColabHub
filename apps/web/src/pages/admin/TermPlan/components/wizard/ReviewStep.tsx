import { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Lock, Archive } from 'lucide-react';
import { Button } from '../../../../../components/ui/Button';
import { Badge } from '../../../../../components/ui/Badge';
import { ConfirmationModal } from '../../../../../components/ui/ConfirmationModal';
import { StepShell } from './StepShell';
import { TermTrackDTO } from '../../types';

interface ReviewStepProps {
  track: TermTrackDTO;
  readOnly: boolean;
  onFinalize: () => Promise<void>;
  onArchiveTrack: () => Promise<void>;
  onBack: () => void;
}

function SummaryRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-900 font-medium text-right">{value}</span>
    </div>
  );
}

export function ReviewStep({ track, readOnly, onFinalize, onArchiveTrack, onBack }: ReviewStepProps) {
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const domEmpty = track.dom.components.length === 0;
  const canFinalize = track.status === 'draft' && !domEmpty;

  return (
    <StepShell
      title="Review & finalize"
      description="Double-check the configuration below. Finalizing permanently locks the DOM."
      readOnly={readOnly}
      readOnlyNote={track.status === 'archived' ? 'This track is archived — fully read-only.' : undefined}
      onBack={onBack}
      hideFooter
    >
      <div className="space-y-6">
        <div className="border border-slate-200 rounded-xl p-4 space-y-1">
          <SummaryRow label="Status" value={<Badge variant={track.status === 'finalized' ? 'success' : track.status === 'archived' ? 'secondary' : 'default'}>{track.status}</Badge>} />
          <SummaryRow label="DOM components" value={`${track.dom.components.length} (${track.dom.gradingMode})`} />
          {track.dom.gradingMode === 'internal-external' && (
            <SummaryRow label="Internal / external split" value={`${track.dom.internalSplit ?? 0}% / ${track.dom.externalSplit ?? 0}%`} />
          )}
          <SummaryRow label="Group size" value={`${track.groupRules.minSize}–${track.groupRules.maxSize}${track.groupRules.allowSolo ? ' (solo allowed)' : ''}`} />
          <SummaryRow label="Internal marks visible to students" value={track.visibility.internalMarksVisibleToStudents ? 'Yes' : 'No'} />
          <SummaryRow label="Field limits configured" value={track.fieldLimits.length} />
          <SummaryRow label="MoM template" value={track.templates.mom?.templateUrl ? 'Uploaded' : 'Not uploaded'} />
          <SummaryRow label="Report template" value={track.templates.report?.templateUrl ? 'Uploaded' : 'Not uploaded'} />
          <SummaryRow label="Panel mode" value={track.panelConfig.mode} />
          <SummaryRow label="Project ID pattern" value={<code className="bg-slate-100 rounded px-1">{track.projectIdPattern}</code>} />
        </div>

        {track.status === 'draft' && domEmpty && (
          <div className="flex items-center gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Add at least one DOM component before finalizing.
          </div>
        )}

        {track.status === 'draft' && (
          <div className="border border-red-200 bg-red-50 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-red-700 font-semibold">
              <Lock className="w-4 h-4" /> Finalize this track
            </div>
            <p className="text-sm text-red-700">
              Finalizing permanently locks the DOM (components, grading mode, splits) and the project ID pattern.
              After this, the only way to change them is to archive this track and create a new one.
            </p>
            <Button variant="error" disabled={!canFinalize} onClick={() => setConfirmFinalize(true)}>
              Finalize track
            </Button>
          </div>
        )}

        {track.status !== 'archived' && (
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-slate-700 font-semibold">
              <Archive className="w-4 h-4" /> Archive this track
            </div>
            <p className="text-sm text-slate-500">
              The escape hatch for a locked DOM: archives this track (read-only forever) so you can create a
              replacement track for the same project type in this term.
            </p>
            <Button variant="outline" onClick={() => setConfirmArchive(true)}>
              Archive track
            </Button>
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={confirmFinalize}
        onClose={() => setConfirmFinalize(false)}
        type="danger"
        title="Finalize this track?"
        confirmText="Yes, permanently lock the DOM"
        message="This is permanent. The DOM (components, grading mode, splits) and the project ID pattern will be frozen forever. The only way to change them afterward is to archive this track and create a new one."
        onConfirm={async () => {
          try {
            await onFinalize();
            toast.success('Track finalized — DOM is now locked');
          } catch (err: any) {
            toast.error(err.message || 'Failed to finalize track');
          }
        }}
      />

      <ConfirmationModal
        isOpen={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        type="danger"
        title="Archive this track?"
        confirmText="Yes, archive this track"
        message="This makes the track permanently read-only. Create a new track for the same project type afterward if you need a fresh DOM."
        onConfirm={async () => {
          try {
            await onArchiveTrack();
            toast.success('Track archived');
          } catch (err: any) {
            toast.error(err.message || 'Failed to archive track');
          }
        }}
      />
    </StepShell>
  );
}
