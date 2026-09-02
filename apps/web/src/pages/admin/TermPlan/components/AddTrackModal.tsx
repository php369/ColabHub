import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '../../../../components/ui/Modal';
import { Button } from '../../../../components/ui/Button';
import { Input } from '../../../../components/ui/Input';
import { Label } from '../../../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../../components/ui/select';
import { useProjectTypes } from '../hooks/useProjectTypes';
import { ProjectTypeDTO } from '../types';

interface AddTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingProjectTypeIds: string[];
  onAdd: (projectTypeId: string) => Promise<unknown>;
  /** The term's owning institute — threads through so an admin creates the type in the right tenant. Undefined for a real institute-admin (server pins to their session institute). */
  instituteId?: string | null;
}

export function AddTrackModal({ isOpen, onClose, existingProjectTypeIds, onAdd, instituteId }: AddTrackModalProps) {
  const { projectTypes, loading, createProjectType } = useProjectTypes(instituteId);
  const [selected, setSelected] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newOrder, setNewOrder] = useState('');

  const available = projectTypes.filter((pt) => !existingProjectTypeIds.includes(pt._id));

  const handleClose = () => {
    setSelected('');
    setCreatingNew(false);
    setNewCode('');
    setNewLabel('');
    setNewOrder('');
    onClose();
  };

  const handleCreateProjectType = async () => {
    if (!newCode.trim() || !newLabel.trim()) {
      toast.error('Code and label are required');
      return;
    }
    setSubmitting(true);
    try {
      const created: ProjectTypeDTO = await createProjectType({
        code: newCode.trim().toUpperCase(),
        label: newLabel.trim(),
        active: true,
        order: newOrder.trim() ? Number(newOrder) : undefined,
      });
      toast.success(`Project type "${created.code}" created`);
      setSelected(created._id);
      setCreatingNew(false);
      setNewCode('');
      setNewLabel('');
      setNewOrder('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to create project type');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddTrack = async () => {
    if (!selected) {
      toast.error('Select a project type');
      return;
    }
    setSubmitting(true);
    try {
      await onAdd(selected);
      toast.success('Track created as draft');
      handleClose();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create track');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Add track" size="md">
      <div className="space-y-5">
        {!creatingNew ? (
          <>
            <div className="space-y-2">
              <Label>Project type</Label>
              {loading ? (
                <p className="text-sm text-textSecondary">Loading project types…</p>
              ) : available.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-textSecondary">
                    {projectTypes.length === 0
                      ? 'This institute has no project types yet.'
                      : 'Every project type is already tracked in this term.'}
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setCreatingNew(true)}>
                    <Plus className="mr-1.5 h-4 w-4" /> Create a project type
                  </Button>
                </div>
              ) : (
                <Select value={selected} onValueChange={setSelected}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a project type" />
                  </SelectTrigger>
                  <SelectContent>
                    {available.map((pt) => (
                      <SelectItem key={pt._id} value={pt._id}>
                        {pt.code} — {pt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {available.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => setCreatingNew(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Create a new project type instead
              </Button>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="ghost" onClick={handleClose} disabled={submitting}>Cancel</Button>
              <Button variant="primary" onClick={handleAddTrack} loading={submitting} disabled={!selected}>
                Add track
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="ptCode">Code</Label>
              <Input
                id="ptCode"
                placeholder='e.g. "CAPSTONE"'
                maxLength={20}
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ptLabel">Label</Label>
              <Input
                id="ptLabel"
                placeholder='e.g. "Capstone Project"'
                maxLength={100}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ptOrder">Succession order (optional)</Label>
              <Input
                id="ptOrder"
                type="number"
                min={0}
                placeholder="e.g. 1, 2, 3…"
                value={newOrder}
                onChange={(e) => setNewOrder(e.target.value)}
              />
              <p className="text-xs text-textSecondary">
                Sets this type's position in the succession order. Carry-forward uses it to confirm a
                continuation moves to a later-stage type. Leave blank to skip that check.
              </p>
            </div>
            <div className="flex justify-between pt-2">
              <Button variant="outline" size="sm" onClick={() => setCreatingNew(false)} disabled={submitting}>
                Back to selection
              </Button>
              <Button variant="primary" onClick={handleCreateProjectType} loading={submitting}>
                Create project type
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
