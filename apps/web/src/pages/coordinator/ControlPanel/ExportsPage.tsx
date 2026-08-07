import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, FileSpreadsheet, Users, Table2 } from 'lucide-react';
import { api } from '../../../utils/api';
import { Button } from '../../../components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { PageHeader } from '../../../components/layout/PageHeader';

/**
 * P8 export framework (admin + coordinator): roster + marks, CSV/XLSX,
 * DOM-driven column names on the marks side. Panels/assignments export
 * already lives on PanelsPage (P6) — this covers the general-purpose rosters
 * and grade sheets every track needs regardless of whether it runs panels.
 */
export function ExportsPage() {
  const { basePath, rootLabel } = useControlPanelBase();
  // P9A.1: cache-backed query fetches itself — no fetch-on-mount effect.
  const { instituteId } = useInstituteScope();
  const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedTrackId && trackOptions.length > 0) {
      setSelectedTrackId(trackOptions[0].track._id);
    }
  }, [trackOptions, selectedTrackId]);

  // P9A.7: deliberately NOT a useApiMutation — this is a side-effecting blob
  // download with nothing to cache and nothing to invalidate, which would
  // contort useApiMutation's JSON-envelope/toast/invalidate contract for zero
  // benefit. The in-flight `busyKey` (disables just the clicked button) and
  // the error toast below are this exception's required hardening, so a
  // failed download never silently does nothing.
  const download = async (kind: 'roster' | 'marks', format: 'csv' | 'xlsx') => {
    if (!selectedTrackId) return;
    const key = `${kind}-${format}`;
    setBusyKey(key);
    try {
      const res = await api.get<Response>(`/exports/${kind}/${selectedTrackId}/${format}`);
      const blob = await (res.data as unknown as Response).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${kind}-${selectedTrackId}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error: any) {
      toast.error(error.message || 'Export failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Exports"
        description="Download rosters and grade sheets for any finalized track. Marks columns follow the track's own DOM component names."
        breadcrumbItems={[
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Exports' },
        ]}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto">
      <div className="space-y-6 max-w-3xl">
      <div className="space-y-2">
        <label className="text-sm font-semibold text-textSecondary">Track</label>
        <Select
          value={selectedTrackId}
          onValueChange={setSelectedTrackId}
          disabled={tracksLoading || trackOptions.length === 0}
        >
          <SelectTrigger className="w-full h-11 rounded-xl border-border bg-surface">
            <SelectValue placeholder={trackOptions.length === 0 ? "No finalized tracks" : "Select a track"} />
          </SelectTrigger>
          <SelectContent>
            {trackOptions.map((opt) => (
              <SelectItem key={opt.track._id} value={opt.track._id}>{opt.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-text">
            <Users className="w-5 h-5" /> Roster
          </div>
          <p className="text-xs text-textSecondary">Name, reg no, email, group, project, faculty — every enrolled student.</p>
          <div className="flex gap-2">
            <Button
              variant="outline" size="sm" className="gap-2 flex-1" disabled={!selectedTrackId || busyKey === 'roster-csv'}
              onClick={() => download('roster', 'csv')}
            >
              <Download className="w-4 h-4" /> CSV
            </Button>
            <Button
              variant="outline" size="sm" className="gap-2 flex-1" disabled={!selectedTrackId || busyKey === 'roster-xlsx'}
              onClick={() => download('roster', 'xlsx')}
            >
              <FileSpreadsheet className="w-4 h-4" /> XLSX
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-text">
            <Table2 className="w-5 h-5" /> Marks
          </div>
          <p className="text-xs text-textSecondary">One column per DOM component (as configured), plus total and publish state.</p>
          <div className="flex gap-2">
            <Button
              variant="outline" size="sm" className="gap-2 flex-1" disabled={!selectedTrackId || busyKey === 'marks-csv'}
              onClick={() => download('marks', 'csv')}
            >
              <Download className="w-4 h-4" /> CSV
            </Button>
            <Button
              variant="outline" size="sm" className="gap-2 flex-1" disabled={!selectedTrackId || busyKey === 'marks-xlsx'}
              onClick={() => download('marks', 'xlsx')}
            >
              <FileSpreadsheet className="w-4 h-4" /> XLSX
            </Button>
          </div>
        </div>
      </div>
        </div>
        </div>
      </div>
    </>
  );
}
