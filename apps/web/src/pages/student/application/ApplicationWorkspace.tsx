import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, FileText, Users, CheckCircle, Inbox } from 'lucide-react';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Badge } from '../../../components/ui/Badge';
import { cn } from '../../../lib/utils';
import { Marketplace } from './Marketplace';
import { MyApplications } from './MyApplications';
import { GroupCard } from './GroupCard';
import { JoinRequestsPanel } from './RequestsPanel';
import { useIncomingJoinRequests } from './hooks';
import type { PhaseState } from './types';

type Tab = 'marketplace' | 'applications' | 'group' | 'requests';

/**
 * Post-formation workspace: marketplace browsing, my applications (incl. the
 * item-9 accepted project view), and group management. Meeting requests/status
 * live on the standalone Meetings page (sidebar), not as a sub-tab here.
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

  // Badge counts only what needs *my* decision — incoming requests on this
  // track. Outgoing requests are waiting on someone else, so they don't belong
  // in an "action needed" number.
  const { data: incomingAll } = useIncomingJoinRequests();
  const pendingForMe = incomingAll?.filter(r => r.trackId === trackId).length ?? 0;

  const tabs: Array<{ key: Tab; label: string; icon: any; show: boolean; count?: number }> = [
    { key: 'marketplace', label: 'Browse Projects', icon: LayoutGrid, show: !accepted },
    { key: 'applications', label: accepted ? 'My project' : 'My applications', icon: accepted ? CheckCircle : FileText, show: true, count: accepted ? undefined : state.quota.pending },
    { key: 'group', label: 'My group', icon: Users, show: !!state.group },
    // Always present while the phase is live — it's a solo student's only view
    // of incoming invitations, and a group member's view of merge/join bids.
    { key: 'requests', label: 'Requests', icon: Inbox, show: !accepted, count: pendingForMe || undefined },
  ];
  const visibleTabs = tabs.filter(t => t.show);

  // Sub-tab lives in the URL (?tab=) so notification deep links can target it.
  // An unknown/hidden value falls back to the same default the workspace would
  // pick on its own.
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultTab: Tab = accepted ? 'applications' : 'marketplace';
  const requestedTab = searchParams.get('tab');
  const tab: Tab = visibleTabs.some(t => t.key === requestedTab) ? (requestedTab as Tab) : defaultTab;
  const setTab = useCallback((next: Tab) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      params.set('tab', next);
      return params;
    }, { replace: true });
  }, [setSearchParams]);

  // Edge-fade scroll hint (same convention as NotificationChannelsPage's
  // table): the tab row no longer wraps to a second line, it scrolls — fades
  // in a gradient on whichever edge(s) still have more tabs to reveal, and
  // hides it once fully scrolled that direction.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const updateScrollHints = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollHints();
    el.addEventListener('scroll', updateScrollHints, { passive: true });
    window.addEventListener('resize', updateScrollHints);
    return () => {
      el.removeEventListener('scroll', updateScrollHints);
      window.removeEventListener('resize', updateScrollHints);
    };
  }, [updateScrollHints, visibleTabs.length]);

  // A tab sitting half-off the edge of the scroll row is still tappable, but
  // leaves it half-hidden after selection unless something brings it fully
  // into view — smooth-scrolls the newly active tab's button into frame (a
  // no-op if it's already fully visible, `scrollIntoView`'s own behavior).
  const tabButtonRefs = useRef<Partial<Record<Tab, HTMLButtonElement>>>({});
  useEffect(() => {
    tabButtonRefs.current[tab]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [tab]);

  return (
    <div className="flex min-h-0 flex-1 flex-col space-y-6 animate-in fade-in duration-500">
      {accepted && acceptedProject && (
        <SurfaceCard static className="border-success/40">
          <div className="flex items-center gap-3">
            <CheckCircle className="h-6 w-6 text-success" />
            <div>
              <p className="font-semibold">Project assigned{acceptedApplication ? ' — your application was accepted.' : '.'}</p>
              <p className="text-sm text-muted-foreground">
                Project ID <span className="font-mono">{acceptedProject.projectId}</span> · {acceptedProject.title}
              </p>
            </div>
          </div>
        </SurfaceCard>
      )}

      <div className="relative border-b border-border">
        <div ref={scrollRef} className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-2">
          {visibleTabs.map(t => (
            <button
              key={t.key}
              ref={el => { if (el) tabButtonRefs.current[t.key] = el; }}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150',
                tab === t.key ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'
              )}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
              {typeof t.count === 'number' && t.count > 0 && <Badge variant="secondary" size="sm">{t.count}</Badge>}
            </button>
          ))}
        </div>
        {canScrollLeft && (
          <div className="pointer-events-none absolute top-0 bottom-2 left-0 w-8 bg-gradient-to-r from-surface to-transparent" />
        )}
        {canScrollRight && (
          <div className="pointer-events-none absolute top-0 bottom-2 right-0 w-8 bg-gradient-to-l from-surface to-transparent" />
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div key={tab} className="flex min-h-0 flex-1 flex-col animate-in fade-in slide-in-from-bottom-1 duration-200">
          {tab === 'marketplace' && !accepted && (
            <Marketplace trackId={trackId} state={state} windowOpen={windowOpen} />
          )}
          {tab === 'applications' && (
            <MyApplications trackId={trackId} state={state} windowOpen={windowOpen} onBrowseProjects={() => setTab('marketplace')} />
          )}
          {tab === 'group' && state.group && (
            <GroupCard trackId={trackId} state={state} windowOpen={windowOpen} />
          )}
          {tab === 'requests' && (
            <JoinRequestsPanel trackId={trackId} windowOpen={windowOpen} alwaysRender />
          )}
        </div>
      </div>
    </div>
  );
}
