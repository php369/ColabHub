import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../../../utils/api';
import { Button } from '../../../components/ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { useTermTracks } from './hooks/useTermTracks';
import { ExportsPageSkeleton } from './components/LoadingSkeletons';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';
import { PageHeader } from '../../../components/layout/PageHeader';
import { useAuth } from '../../../contexts/AuthContext';

type Format = 'csv' | 'xlsx';
type TrackKind = 'roster' | 'marks' | 'panels';
type InstituteKind = 'students' | 'faculty' | 'groups' | 'projects' | 'applications' | 'windows';

const TRACK_PACKS: Array<{ kind: TrackKind; title: string; description: string }> = [
  { kind: 'roster', title: 'Roster', description: 'Name, registration number, email, group, project, and faculty for every enrolled student.' },
  { kind: 'marks', title: 'Marks', description: 'Name, registration number, email, one column per DOM component, plus total and publish state.' },
  { kind: 'panels', title: 'Panels', description: 'Panel assignments for the selected track.' },
];

const INSTITUTE_PACKS: Array<{ kind: InstituteKind; title: string; description: string }> = [
  { kind: 'students', title: 'Students', description: 'Every student account: name, email, student ID, department.' },
  { kind: 'faculty', title: 'Faculty', description: 'Faculty and coordinators: name, email, employee ID, department, designation.' },
  { kind: 'groups', title: 'Groups', description: 'Group codes, members, assigned project, and faculty.' },
  { kind: 'projects', title: 'Projects', description: 'Project ID, title, faculty, department, status, capacity.' },
  { kind: 'applications', title: 'Applications', description: 'Applicant, project, status, path, submitted date.' },
  { kind: 'windows', title: 'Term windows', description: 'Term, window type, component, open and close dates.' },
];

export function ExportsPage() {
  const { user } = useAuth();
  const { basePath, rootLabel } = useControlPanelBase();
  const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
  // Admin-only fetch (GET /institutes/admin) — same guard as every other
  // gated Control Panel surface (ControlPanelHome, TermPlan).
  const { institutes } = useActiveInstitutes(isAdminScope);
  const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);
  const [selectedTrackId, setSelectedTrackId] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const locked = user?.accessState === 'cancelled' || user?.accessState === 'suspended-non-payment';
  const grantOnly = locked && !!user?.exportGrantActive;
  const grantUntil = user?.exportGrantExpiresAt
    ? new Date(user.exportGrantExpiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;

  // Admin has no institute of its own (GD8) — needs the same header switcher
  // ControlPanelHome shows, or this page silently scopes to whichever
  // institute auto-picked first with no way to see or change it.
  const switchInstituteAction = isAdminScope ? (
    <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} />
  ) : undefined;

  useEffect(() => {
    setSelectedTrackId('');
  }, [instituteId]);

  useEffect(() => {
    if (!selectedTrackId && trackOptions.length > 0) {
      setSelectedTrackId(trackOptions[0].track._id);
    }
  }, [trackOptions, selectedTrackId]);

  const download = async (url: string, filenameHint: string) => {
    const path = url.split('?')[0];
    setBusyKey(path);
    try {
      const res = await api.get<Response>(url);
      const blob = await (res.data as unknown as Response).blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filenameHint;
      a.click();
      URL.revokeObjectURL(objectUrl);
    } catch (error: any) {
      toast.error(error.message || 'Export failed');
    } finally {
      setBusyKey(null);
    }
  };

  const downloadTrack = (kind: TrackKind, format: Format) => {
    if (!selectedTrackId) return;
    void download(`/exports/${kind}/${selectedTrackId}/${format}`, `${kind}.${format}`);
  };

  const downloadInstitute = (kind: InstituteKind, format: Format) => {
    const qs = instituteId ? `?instituteId=${encodeURIComponent(instituteId)}` : '';
    void download(`/exports/${kind}/${format}${qs}`, `${kind}.${format}`);
  };

  return (
    <>
      <PageHeader
        title="Exports"
        icon={<Download className="w-6 h-6" />}
        iconVariant="bare"
        breadcrumbItems={grantOnly ? [{ label: 'Exports' }] : [
          { label: 'Dashboard', path: '/dashboard' },
          { label: rootLabel, path: basePath },
          { label: 'Exports' },
        ]}
        actions={switchInstituteAction}
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl">
          {tracksLoading && trackOptions.length === 0 ? (
            <ExportsPageSkeleton />
          ) : (
        <div className="space-y-10">
          {grantOnly && (
            <div className="rounded-lg border border-chart-3/30 bg-chart-3/10 px-4 py-3 text-sm text-text">
              Export access {grantUntil ? `expires ${grantUntil}` : 'is time-limited'}. Sign out when you are done.
            </div>
          )}

          <section>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">By track</p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text [text-wrap:pretty]">
              Rosters, marks, and panels
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-textSecondary">
              Pick a finalized track, then download.
            </p>
            <div className="mt-5 max-w-md space-y-2">
              <label className="text-sm font-medium text-textSecondary">Track</label>
              <Select
                value={selectedTrackId}
                onValueChange={setSelectedTrackId}
                disabled={tracksLoading || trackOptions.length === 0}
              >
                <SelectTrigger className="h-11 w-full rounded-md border-border bg-surface">
                  <SelectValue placeholder={trackOptions.length === 0 ? 'No finalized tracks' : 'Select a track'} />
                </SelectTrigger>
                <SelectContent>
                  {trackOptions.map((opt) => (
                    <SelectItem key={opt.track._id} value={opt.track._id}>{opt.projectType.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {TRACK_PACKS.map((pack) => (
                <ExportCard
                  key={pack.kind}
                  title={pack.title}
                  description={pack.description}
                  disabled={!selectedTrackId}
                  busyKey={busyKey}
                  keys={[`/exports/${pack.kind}/${selectedTrackId}/csv`, `/exports/${pack.kind}/${selectedTrackId}/xlsx`]}
                  onCsv={() => downloadTrack(pack.kind, 'csv')}
                  onXlsx={() => downloadTrack(pack.kind, 'xlsx')}
                />
              ))}
            </div>
          </section>

          <section>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Institute-wide</p>
            <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text [text-wrap:pretty]">
              People, groups, and windows
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-textSecondary">
              Identifiers included. Not a full JSON dump.
            </p>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {INSTITUTE_PACKS.map((pack) => (
                <ExportCard
                  key={pack.kind}
                  title={pack.title}
                  description={pack.description}
                  disabled={!instituteId}
                  busyKey={busyKey}
                  keys={[`/exports/${pack.kind}/csv`, `/exports/${pack.kind}/xlsx`]}
                  onCsv={() => downloadInstitute(pack.kind, 'csv')}
                  onXlsx={() => downloadInstitute(pack.kind, 'xlsx')}
                />
              ))}
            </div>
          </section>
        </div>
          )}
        </div>
      </div>
    </>
  );
}

function ExportCard({
  title, description, disabled, busyKey, keys, onCsv, onXlsx,
}: {
  title: string;
  description: string;
  disabled: boolean;
  busyKey: string | null;
  keys: string[];
  onCsv: () => void;
  onXlsx: () => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-5">
      <h3 className="font-heading text-lg font-semibold text-text">{title}</h3>
      <p className="text-sm text-textSecondary">{description}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1 gap-2" disabled={disabled || busyKey === keys[0]} onClick={onCsv}>
          <Download className="h-4 w-4" /> CSV
        </Button>
        <Button variant="outline" size="sm" className="flex-1 gap-2" disabled={disabled || busyKey === keys[1]} onClick={onXlsx}>
          <FileSpreadsheet className="h-4 w-4" /> XLSX
        </Button>
      </div>
    </div>
  );
}
