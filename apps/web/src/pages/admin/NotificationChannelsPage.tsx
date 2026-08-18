import { useEffect, useRef, useState, useCallback } from 'react';
import { Bell, Save, Loader2, Mail, ChevronRight } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { useElementHeight } from '../../hooks/useElementHeight';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../components/admin/InstituteSelect';

/**
 * D19 per-event-type notification channel matrix (P8). One row per
 * registered template key — sendNotification() treats this as a constraint
 * on top of whatever channels a call site requests (never a widening
 * override), so unchecking a box here is guaranteed to suppress that
 * channel even for templates that hardcode `channels: ['in-app','email']`.
 * Email can also be routed to the once-daily digest instead of sending
 * immediately.
 */

type ChannelRule = { inApp: boolean; email: boolean; emailMode?: 'immediate' | 'digest' };

interface EmailVolume {
  monthly: Array<{ month: string; count: number }>;
  currentMonth: number;
}

/**
 * The channel matrix is per-institute (GD1) — same institute default as
 * ControlPanel/TermPlan. `email-volume` deliberately stays unscoped: it
 * tracks usage against the platform's single shared Resend account/quota,
 * not per-institute business data.
 */
export function NotificationChannelsPage() {
  return (
    <InstituteScopeProvider>
      <NotificationChannelsPageInner />
    </InstituteScopeProvider>
  );
}

function NotificationChannelsPageInner() {
  const scope = useInstituteScope();
  const { instituteId, setInstituteId, isAdminScope } = scope;
  // M3: GET /institutes/admin is admin-only — an institute-admin never renders the picker below
  // (scope.instituteId already resolves to its own session institute), so skip the call entirely
  // rather than firing a wasted 403, same fix as MasterControlPage/AddUserDialog.
  const { institutes, loading: institutesLoading } = useActiveInstitutes(isAdminScope);
  useDefaultInstituteSelection(scope, institutes, institutesLoading);

  const channelsQuery = useApiQuery<{ channels: Record<string, ChannelRule> }>(
    queryKeys.admin.notificationChannels(instituteId),
    () => api.get('/admin/notification-channels', { instituteId }),
    { staleTime: staleTimes.config, enabled: !!instituteId }
  );
  const volumeQuery = useApiQuery<EmailVolume>(
    queryKeys.admin.emailVolume(),
    () => api.get('/admin/email-volume'),
    { staleTime: staleTimes.standard }
  );
  const volume = volumeQuery.data ?? null;
  const loading = channelsQuery.isLoading;

  const [channels, setChannels] = useState<Record<string, ChannelRule>>({});
  const [dirty, setDirty] = useState(false);

  // Sticky offset for the table's title/column-header cap, same mechanism
  // Master Control uses (measured PageHeader height, not hardcoded — varies
  // by breakpoint/content).
  const [headerRef, headerHeight] = useElementHeight();

  // Horizontal-scroll hint: the table has more columns than fit on mobile,
  // and without a visible cue there's no way to tell more content exists off
  // to the right until you happen to swipe. Fades in a right-edge gradient +
  // chevron whenever the scroll box hasn't reached its right end, and hides
  // it once fully scrolled — same idea as a native carousel's edge fade.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showRightHint, setShowRightHint] = useState(false);
  const updateScrollHint = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setShowRightHint(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);

  // Seed local editable state from the query once loaded — but never while
  // dirty, so a background refetch can't clobber in-progress edits.
  useEffect(() => {
    if (channelsQuery.data && !dirty) {
      setChannels(channelsQuery.data.channels ?? {});
    }
  }, [channelsQuery.data, dirty]);

  // Re-check the scroll hint on mount (once the table has real rows),
  // on manual scroll, and on resize (rotating a tablet can flip whether the
  // table even overflows at all).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollHint();
    el.addEventListener('scroll', updateScrollHint, { passive: true });
    window.addEventListener('resize', updateScrollHint);
    return () => {
      el.removeEventListener('scroll', updateScrollHint);
      window.removeEventListener('resize', updateScrollHint);
    };
  }, [updateScrollHint, channels]);

  const toggle = (key: string, channel: 'inApp' | 'email') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], [channel]: !prev[key][channel] } }));
    setDirty(true);
  };

  const setEmailMode = (key: string, emailMode: 'immediate' | 'digest') => {
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], emailMode } }));
    setDirty(true);
  };

  const saveMutation = useApiMutation<{ channels: Record<string, ChannelRule> }, Record<string, ChannelRule>>(
    (payload) => api.put(
      `/admin/notification-channels${instituteId ? `?instituteId=${instituteId}` : ''}`,
      { channels: payload }
    ),
    {
      successMessage: 'Notification channel matrix saved',
      invalidates: [queryKeys.admin.notificationChannels(instituteId)],
      onSuccess: (data) => {
        setChannels(data?.channels ?? channels);
        setDirty(false);
      },
    }
  );
  const save = () => saveMutation.mutate(channels);
  const saving = saveMutation.isPending;

  const keys = Object.keys(channels).sort();

  const switchInstitute = (id: string) => {
    setInstituteId(id);
    setDirty(false);
  };

  // M3: no picker for an institute-admin — same pattern as ControlPanelHome/TermListPage.
  const switchInstituteAction = isAdminScope ? (
    <InstituteSelect institutes={institutes} value={instituteId} onChange={switchInstitute} />
  ) : undefined;

  if (!instituteId) {
    if (institutesLoading) {
      return <DashboardPageSkeleton />;
    }
    return (
      <>
        <PageHeader title="Notification Rules" icon={<Bell className="w-6 h-6" />} />
        <div className="lg:px-6 lg:pb-6">
          <div className="max-w-6xl mx-auto">
            <EmptyState
              variant="empty"
              title="No active institutes yet"
              description="Approve an institute enrolment request first — see Institute Enrolments."
            />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        ref={headerRef}
        title="Notification Rules"
        icon={<Bell className="w-6 h-6" />}
        // Icon-only Save inline with the title on mobile (mobileAction),
        // full labeled Save at md:+ (actions, hidden on mobile so it isn't
        // shown twice) — same convention used throughout this round.
        mobileAction={
          <Button onClick={save} disabled={!dirty || saving} size="icon" aria-label="Save">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          </Button>
        }
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden md:block">{switchInstituteAction}</div>
            <Button onClick={save} disabled={!dirty || saving} className="hidden md:flex gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
            </Button>
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex md:hidden">{switchInstituteAction}</div>
      {volume && (
        // Compact, content-sized (not full-width) — sized to what it says,
        // not stretched into a bar that leaves a dead strip of empty space
        // now that the page description is gone and Save moved into the
        // title row. Scrolls away normally and disappears beneath the
        // sticky column-header row below once scrolled past.
        <div className="inline-flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2">
          <Mail className="w-4 h-4 text-warning shrink-0" />
          <span className="text-sm font-black text-text">{volume.currentMonth.toLocaleString()}</span>
          <span className="text-xs font-semibold text-textSecondary">emails sent this month</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-textSecondary">Loading...</div>
      ) : channelsQuery.isError ? (
        <EmptyState
          variant="error"
          title="Couldn't load the channel matrix"
          description="Something went wrong while fetching notification channel settings."
          action={<Button onClick={() => channelsQuery.refetch()}>Retry</Button>}
        />
      ) : (
        // Real wrapper, not a fragment: the cap and the table body below are
        // meant to render as one continuous bordered box, but the parent's
        // `space-y-4` applies `margin-top` between *every* direct child — a
        // fragment doesn't shield its children from that, so the cap and
        // body (both direct children through the fragment) got an unwanted
        // 1rem gap between them, splitting the box in two. Grouping them
        // under one real element makes them a single `space-y-4` child.
        <div>
          {/* Sticky title cap, NOT nested inside the horizontally-scrolling
              table box below. Tried making the `<th>` cells themselves sticky
              first — that failed for two independent reasons, both structural,
              not fixable with an overflow utility class:
              1. The table's own scroll div needs `overflow-x-auto` for
                 horizontal scroll. Per the CSS Overflow spec, once one axis is
                 non-`visible`, the *other* axis's `visible` is force-coerced to
                 `auto` — an explicit `overflow-y-visible` class does NOT
                 override this (confirmed live: computed `overflowY` still read
                 `auto` with the class present). So that div is unavoidably a
                 Y-axis scroll container too, and `position:sticky` inside it
                 resolves against its own bounds instead of the page.
              2. Even switching to `overflow-y-hidden` wouldn't help — `hidden`
                 also establishes a scroll container per spec, just without a
                 visible scrollbar.
              The only fix is structural: keep the sticky element OUTSIDE any
              ancestor with a non-`visible` overflow on either axis. This cap is
              a sibling of the scroll box (both children of the plain
              `max-w-6xl` content column below `<PageHeader>`), so its nearest
              scrolling ancestor is the real page scroll — same pattern as
              Master Control's `StickyModuleHeader` cap. The cap owns the
              rounded top and visible sides; the table body continues the
              straight sides below it. */}
          <div
            className="sticky z-10 border-x border-t border-border rounded-t-xl bg-surface px-4 py-2.5 flex items-center justify-between"
            style={{ top: Math.max(headerHeight - 12, 0) }}
          >
            <span className="text-sm font-bold text-text">Event Channel Matrix</span>
            <div className="flex items-center gap-2">
              {/* Horizontal-scroll hint, in the sticky cap rather than
                  floating over the table body: a chevron placed inside the
                  table box has to be `absolute inset-y-0 items-center` to
                  stay visible, which centers it against the *table's full
                  content height* (2194px for 44 rows) — not the visible
                  viewport slice — so it only appeared once scrolled to
                  roughly the vertical middle of all 44 rows. The cap is
                  always on-screen once any part of the table is, so a hint
                  living here is guaranteed visible instead of scroll-position
                  dependent. */}
              {showRightHint && (
                <ChevronRight className="w-3.5 h-3.5 text-textSecondary animate-pulse" aria-label="Scroll right for more columns" />
              )}
              <span className="text-xs text-textSecondary">{keys.length} events</span>
            </div>
          </div>
          <div className="relative border-b border-l border-r border-border rounded-b-xl bg-surface overflow-hidden">
          <div ref={scrollRef} className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-surfaceAlt">
                <tr className="text-left text-textSecondary text-xs uppercase">
                  <th className="py-2 px-4">Event</th>
                  <th className="py-2 px-4 text-center w-20">In-App</th>
                  <th className="py-2 px-4 text-center w-20">Email</th>
                  <th className="py-2 px-4 text-center w-32">Email Mode</th>
                </tr>
              </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key} className="border-t border-border">
                  <td className="py-2 px-4 font-mono text-xs text-text whitespace-nowrap">{key}</td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Checkbox checked={channels[key].inApp} onCheckedChange={() => toggle(key, 'inApp')} />
                    </div>
                  </td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Checkbox checked={channels[key].email} onCheckedChange={() => toggle(key, 'email')} />
                    </div>
                  </td>
                  <td className="py-2 px-4 text-center">
                    <div className="flex justify-center">
                      <Select
                        value={channels[key].emailMode ?? 'immediate'}
                        onValueChange={(val) => setEmailMode(key, val as 'immediate' | 'digest')}
                        disabled={!channels[key].email}
                      >
                        <SelectTrigger className="w-[125px] h-8 text-xs bg-surface">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="immediate">Immediate</SelectItem>
                          <SelectItem value="digest">Daily digest</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>

          {/* Right-edge fade: without this, "Email Mode" (the last column) is
              invisible off-screen on mobile with no cue it exists at all
              until a swipe happens to reveal it. The animated chevron cue
              lives in the sticky cap above, not here — see its comment for
              why (this strip just needs to span the full row height, which
              `inset-y-0` does regardless of scroll position, so it has no
              equivalent centering bug). */}
          {showRightHint && (
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center">
              <div className="h-full w-10 bg-gradient-to-l from-surface to-transparent" />
            </div>
          )}
          </div>
        </div>
      )}
        </div>
      </div>
    </>
  );
}
