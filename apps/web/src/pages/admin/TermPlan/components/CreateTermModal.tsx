import { useState } from 'react';
import { toast } from 'sonner';
import { Modal } from '../../../../components/ui/Modal';
import { Button } from '../../../../components/ui/Button';
import { Input } from '../../../../components/ui/Input';
import { Label } from '../../../../components/ui/label';
import { CompactDatePicker } from '../../../../components/ui/CompactDatePicker';
import { CreateTermInput } from '../api';

interface CreateTermModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: CreateTermInput) => Promise<unknown>;
}

const emptyForm: CreateTermInput = {
  academicYear: '',
  name: '',
  sequence: 1,
  startDate: '',
  endDate: '',
};

export function CreateTermModal({ isOpen, onClose, onCreate }: CreateTermModalProps) {
  const [form, setForm] = useState<CreateTermInput>(emptyForm);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = () => {
    setForm(emptyForm);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.academicYear.trim() || !form.name.trim() || !form.startDate || !form.endDate) {
      toast.error('All fields are required');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate(form);
      toast.success('Term created as draft');
      handleClose();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create term');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Create term" size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="academicYear">Academic year</Label>
          <Input
            id="academicYear"
            placeholder='e.g. "2026-27"'
            maxLength={20}
            value={form.academicYear}
            onChange={(e) => setForm((f) => ({ ...f, academicYear: e.target.value }))}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="termName">Term name</Label>
          <Input
            id="termName"
            placeholder='e.g. "Odd Semester"'
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sequence">Sequence</Label>
          <Input
            id="sequence"
            type="number"
            min={1}
            value={form.sequence}
            onChange={(e) => setForm((f) => ({ ...f, sequence: Number(e.target.value) || 1 }))}
          />
          <p className="text-xs text-textSecondary">Ordering within the academic year (1 = first term)</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <CompactDatePicker
            label="Start date"
            value={form.startDate}
            onChange={(val) => {
              setForm((f) => {
                const updated = { ...f, startDate: val };
                if (f.endDate && val > f.endDate) {
                  updated.endDate = val;
                }
                return updated;
              });
            }}
            hideTime
            disableMinValueDefault
            maxValue={form.endDate || undefined}
          />
          <CompactDatePicker
            label="End date"
            value={form.endDate}
            onChange={(val) => {
              setForm((f) => {
                const updated = { ...f, endDate: val };
                if (f.startDate && val < f.startDate) {
                  updated.startDate = val;
                }
                return updated;
              });
            }}
            hideTime
            disableMinValueDefault
            minValue={form.startDate || undefined}
          />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create draft term'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
