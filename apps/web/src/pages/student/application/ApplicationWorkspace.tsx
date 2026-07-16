import { useState } from 'react';
import { LayoutGrid, FileText, Users, CalendarClock, CheckCircle } from 'lucide-react';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { cn } from '../../../lib/utils';
import { Marketplace } from './Marketplace';
import { MyApplications } from './MyApplications';
import { GroupCard } from './GroupCard';
import { MeetingRequests } from './MeetingRequests';
import { JoinRequestsPanel } from './RequestsPanel';
import type { PhaseState } from './types';

type Tab = 'marketplace' | 'applications' | 'group' | 'meetings';

/**
 * Post-formation workspace: marketplace browsing, my applications (incl. the
 * item-9 accepted project view), group management and meeting requests.
 */
export function ApplicationWorkspace({ trackId, state, windowOpen }: {
  trackId: string;
  state: PhaseState;
  windowOpen: boolean;
}) {
  // "Accepted" isn't always an Application record — a faculty-pick or a P7
  // carry-forward approval creates the group+project directly, with no
  // Application ever created. state.group.assignedProjectId is the reliable
  // signal either way.
  const acceptedApplication = state.applications.find(a => a.status === 'approved');
  const acceptedProject = acceptedApplication?.projectId ?? state.group?.assignedProjectId ?? null;
  const accepted = !!acceptedProject;
  const [tab, setTab] = useState<Tab>(accepted ? 'applications' : 'marketplace');

  const tabs: Array<{ key: Tab; label: string; icon: any; show: boolean; count?: number }> = [
    { key: 'marketplace', label: 'Marketplace', icon: LayoutGrid, show: !accepted },
    { key: 'applications', label: accepted ? 'My project' : 'My applications', icon: accepted ? CheckCircle : FileText, show: true, count: accepted ? undefined : state.quota.pending },
    { key: 'group', label: 'My group', icon: Users, show: !!state.group },
    { key: 'meetings', label: 'Meetings', icon: CalendarClock, show: true },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {accepted && acceptedProject && (
        <GlassCard className="border-emerald-300/60 p-4">
          <div className="flex items-center gap-3">
            <CheckCircle className="h-6 w-6 text-emerald-500" />
            <div>
              <p className="font-semibold">You're in!{acceptedApplication ? ' Your application was accepted.' : ''}</p>
              <p className="text-sm text-muted-foreground">
                Project ID <span className="font-mono">{acceptedProject.projectId}</span> · {acceptedProject.title}
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {tabs.filter(t => t.show).map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150',
              tab === t.key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
            )}
          >
            <t.icon className="h-4 w-4" />
            {t.label}
            {typeof t.count === 'number' && t.count > 0 && <Badge variant="secondary" size="sm">{t.count}</Badge>}
          </button>
        ))}
      </div>

      <div key={tab} className="animate-in fade-in slide-in-from-bottom-1 duration-200">
        {tab === 'marketplace' && !accepted && (
          <Marketplace trackId={trackId} state={state} windowOpen={windowOpen} />
        )}
        {tab === 'applications' && (
          <MyApplications trackId={trackId} state={state} windowOpen={windowOpen} />
        )}
        {tab === 'group' && state.group && (
          <div className="space-y-6">
            <GroupCard trackId={trackId} state={state} windowOpen={windowOpen} />
            <JoinRequestsPanel trackId={trackId} windowOpen={windowOpen} />
          </div>
        )}
        {tab === 'meetings' && (
          <MeetingRequests trackId={trackId} windowOpen={windowOpen} />
        )}
      </div>
    </div>
  );
}
