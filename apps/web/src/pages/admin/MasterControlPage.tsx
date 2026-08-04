import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Users,
    Database,
    ShieldAlert,
    Activity,
    Search,
    FileText,
    Briefcase,
    Layers,
    UserCog,
    Loader2,
    Shield,
    X
} from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { TOUCH_TARGET_CLASS } from '@/components/ui/responsive';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { GlassCard } from '@/components/ui/GlassCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { DashboardPageSkeleton } from '@/components/common/DashboardSkeletons';
import { EmptyState } from '@/components/ui/EmptyState';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import SystemAuditLogsModule from '@/components/admin/master-control/SystemAuditLogsModule';
import ApplicationsModule from '@/components/admin/master-control/ApplicationsModule';
import GroupsModule from '@/components/admin/master-control/GroupsModule';
import MeetingsModule from '@/components/admin/master-control/MeetingsModule';
import { useElementHeight } from '@/hooks/useElementHeight';

const CountUp = ({ value, prefix = "", suffix = "" }: { value: string | number, prefix?: string, suffix?: string }) => {
    const [count, setCount] = useState(0);
    const numericValue = parseInt(value.toString().replace(/[^0-9]/g, '')) || 0;

    useEffect(() => {
        let start = 0;
        const end = numericValue;
        const duration = 2000;
        const incrementTime = 20; // 50fps
        const totalSteps = duration / incrementTime;
        const increment = end / totalSteps;

        const timer = setInterval(() => {
            start += increment;
            if (start >= end) {
                setCount(end);
                clearInterval(timer);
            } else {
                setCount(Math.floor(start));
            }
        }, incrementTime);

        return () => clearInterval(timer);
    }, [numericValue]);

    return <span>{prefix}{count}{suffix}</span>;
}

interface ModuleTab {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}

/**
 * Unified nav (D9 fix round 2): one implementation for every viewport, not a
 * mobile-carousel/desktop-static-pill-row split — the split was the actual
 * cause of two bugs (desktop's active pill stayed blue/shadowed while mobile
 * was grey/flat; tablet/small-laptop widths where 6 pills don't fit had no
 * scroll affordance at all since the desktop TabsList was never wrapped in a
 * scroll container). Center-snap/fade physics only kick in when the row
 * actually overflows its container (`anyOverflow` below) — on a wide desktop
 * where all 6 tabs fit, this renders as a plain flat left-aligned pill row,
 * identical in spirit to the pre-D9 desktop treatment, just reachable by
 * scroll+fade instead of clipping if the viewport narrows.
 */
function TabNav({ tabs, activeTab, onSelect }: { tabs: ModuleTab[]; activeTab: string; onSelect: (id: string) => void }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    // D9 fix: a dead-centered first tab gives no visual hint there's anything
    // to scroll to — bias it left-of-center on initial mount only (revealing
    // the second tab's edge) so the carousel reads as scrollable. Any real
    // interaction (tap or scroll-settle) clears this so returning to the
    // first tab later centers it normally.
    const hasInteractedRef = useRef(false);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        // Updates the fade/scale falloff for every item AND returns whichever
        // is currently nearest the container's center — used both by the
        // continuous scroll handler (fade only) and the idle-debounced one
        // (which also selects, so a slide-and-release lands on whatever's
        // centered when the user lets go, not just a tap). No-ops (full
        // opacity/scale, no centering) when the row doesn't actually overflow
        // — a wide desktop with room for all 6 tabs shouldn't fade edges that
        // aren't hiding anything.
        const updateFadeAndGetNearest = () => {
            const containerRect = container.getBoundingClientRect();
            const containerCenter = containerRect.left + containerRect.width / 2;
            const maxDist = containerRect.width / 2;
            const overflowing = container.scrollWidth > container.clientWidth + 1;
            // D9 fix (round 4, real bug): this "nearest-center" fade/scale is a
            // mobile single-tab-carousel affordance — it's meant to read as
            // "this is the one you're looking at." At tablet/small-laptop
            // widths several tabs are visible at once, so "nearest geometric
            // center" is essentially arbitrary (usually just whichever tab
            // happens to sit in the middle of the row, e.g. Applications/
            // Groups) and has nothing to do with which tab is actually
            // *selected* — the selection pill (`motion.div` below, keyed off
            // `activeTab === tab.id`) is the real, scroll-position-independent
            // signal. Live-reported: tapping User Management/Audit Logs did
            // select them (pill moved, content changed) and did scroll them
            // into view, but the fade/scale kept the visual "focus" look on
            // whatever stayed centered, so the actually-active edge tab still
            // read as dim/small — a second, competing "focus" signal that
            // disagreed with the real one. Scoping this physics to mobileLike
            // (<640px, same threshold idle-auto-select already uses) removes
            // the competing signal outside the regime it was designed for;
            // wider widths render every tab at full opacity/scale and let the
            // pill alone communicate selection.
            const mobileLike = container.clientWidth < 640;
            let nearestId: string | undefined;
            let nearestDist = Infinity;
            tabs.forEach((tab) => {
                const el = itemRefs.current[tab.id];
                if (!el) return;
                const rect = el.getBoundingClientRect();
                const itemCenter = rect.left + rect.width / 2;
                const dist = Math.abs(itemCenter - containerCenter);
                if (overflowing && mobileLike) {
                    const t = Math.min(dist / maxDist, 1);
                    el.style.opacity = String(1 - t * 0.65);
                    el.style.transform = `scale(${1 - t * 0.15})`;
                } else {
                    el.style.opacity = '';
                    el.style.transform = '';
                }
                if (dist < nearestDist) { nearestDist = dist; nearestId = tab.id; }
            });
            return nearestId;
        };

        let raf = 0;
        let idleTimer: ReturnType<typeof setTimeout>;
        const onScroll = () => {
            hasInteractedRef.current = true;
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(updateFadeAndGetNearest);
            clearTimeout(idleTimer);
            // D9 fix (real bug, not cosmetic): auto-selecting "whatever's nearest
            // center" on scroll-settle only makes sense in mobile single-tab-
            // at-a-time mode. Once several tabs are simultaneously visible
            // (tablet/small-laptop widths), the tab geometrically closest to the
            // container's center is essentially arbitrary and has nothing to do
            // with what the user tapped — this was overriding an explicit tap on
            // Meetings/Audit Logs a few hundred ms later, snapping back to
            // whichever tab (e.g. Groups) happened to sit nearest center, and
            // also fighting a manual scroll-left attempt to reveal the first tab.
            // Below `sm` (640px), only ~1 tab fits — that's the only regime
            // where "nearest center" and "the tab the user is looking at" are
            // the same thing, so idle-auto-select is scoped to it.
            const mobileLike = container.clientWidth < 640;
            if (!mobileLike) return;
            idleTimer = setTimeout(() => {
                const nearest = updateFadeAndGetNearest();
                if (nearest && nearest !== activeTabRef.current) onSelect(nearest);
            }, 120);
        };
        updateFadeAndGetNearest();
        container.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            container.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            cancelAnimationFrame(raf);
            clearTimeout(idleTimer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tabs, onSelect]);

    useEffect(() => {
        const el = itemRefs.current[activeTab];
        const container = containerRef.current;
        if (!el || !container) return;
        const mobileLike = container.clientWidth < 640;

        // Left-biased initial rest position for the first tab (D9 fix #3):
        // scrolling to 0 puts the first pill near the container's own left
        // inset (the `px-[32%]` below) instead of dead-center, so the next
        // pill's edge is visible as a scroll affordance. Mobile-only (see the
        // scroll handler above for why) and one-time; a no-op anyway once the
        // row doesn't overflow (nothing to scroll to 0).
        if (mobileLike && !hasInteractedRef.current && tabs[0]?.id === activeTab) {
            container.scrollTo({ left: 0, behavior: 'auto' });
            return;
        }

        // D9 fix (round 4): center the selected tab at every width, not just
        // mobile. Round 3 special-cased `!mobileLike` to `inline: 'nearest'`
        // (only scroll if the tab is *fully* out of view) specifically to
        // stop fighting the idle-auto-select handler above — but `'nearest'`
        // also means a tab that's merely *partially* clipped or sitting in
        // the fade-dimmed edge zone (not fully hidden) never gets scrolled
        // at all, which is what "User Management/Project Registry don't move
        // in, stay faded, only Meetings/Audit Logs (fully off-screen) scroll"
        // actually was. The real fix for the original "stuck on Groups" bug
        // was scoping *idle-auto-select* to mobileLike (done above) — once
        // that's the only thing gated, `!mobileLike`'s `activeTab` only ever
        // changes from an explicit tap, so there's no competing behavior
        // left for a full re-center to fight, and centering is what actually
        // pulls a tab out of the dimmed edge zone into full visibility.
        const containerRect = container.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const dist = Math.abs((rect.left + rect.width / 2) - (containerRect.left + containerRect.width / 2));
        // Skip scrollIntoView if already centered — avoids a redundant no-op
        // scroll, and (for mobileLike specifically) avoids re-triggering the
        // idle-select handler on every settle from the scroll this itself causes.
        if (dist > 4) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, [activeTab, tabs]);

    return (
        <TabsList
            ref={containerRef}
            // D9 fix (round 4, two stacked bugs, both needed for scroll to work
            // at tablet/small-laptop widths):
            //
            // 1) The shared TabsList base (components/ui/tabs.tsx) hardcodes
            // `sm:justify-center` — tailwind-merge doesn't dedupe it against
            // this unprefixed `justify-start` (different variant scope, so
            // both survive the merge), and `sm:justify-center` wins the
            // cascade at 640px+. Explicit `sm:justify-start` (same variant
            // scope as the base class it needs to beat) is what actually
            // overrides it — real bug, correct layout needs left alignment,
            // but fixing it alone did NOT restore scrolling (see #2).
            //
            // 2) `snap-x snap-mandatory` was applied unconditionally. Native
            // CSS scroll-snap intercepts *any* scroll-position change —
            // confirmed live that even a direct `nav.scrollLeft = 60` property
            // assignment read back a different, snapped value on the very
            // next microtask, and `scrollIntoView()`/`scrollTo()` were
            // silently overridden the same way — the browser was snapping
            // back to whatever pill was already snap-aligned regardless of
            // the JS-requested target. Mandatory snap-to-each-pill only makes
            // sense in the mobile single-tab-at-a-time carousel (mobileLike,
            // <640px, matching the same threshold the effects above use);
            // at wider widths several tabs are visible at once and this
            // component's own effect already owns centering, so native
            // snapping there only fights it. `sm:snap-none` turns snapping
            // off for exactly the regime where it was blocking every
            // programmatic scroll.
            className="flex h-auto w-full max-w-full items-center justify-start sm:justify-start gap-2 overflow-x-auto scrollbar-hide rounded-none border-none bg-transparent p-0 snap-x snap-mandatory sm:snap-none scroll-smooth px-[32%] sm:px-16 md:px-8 lg:px-2 xl:px-0"
        >
            {tabs.map((tab) => (
                <TabsTrigger
                    key={tab.id}
                    ref={(el) => { itemRefs.current[tab.id] = el; }}
                    value={tab.id}
                    onClick={() => { hasInteractedRef.current = true; onSelect(tab.id); }}
                    className="relative flex flex-shrink-0 snap-center items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition-[opacity,transform] duration-150 data-[state=active]:text-text data-[state=inactive]:text-textSecondary bg-surface/50 border border-border/60 backdrop-blur-md data-[state=active]:bg-transparent data-[state=active]:border-transparent"
                >
                    {/* Grey, shadowless highlight (D9) — used identically at every
                        viewport now; the earlier desktop-only bg-primary + shadow-lg
                        treatment read as a floating ribbon and was inconsistent with
                        mobile's flat grey pill, so it's gone. */}
                    {activeTab === tab.id && (
                        <motion.div
                            layoutId="master-control-active-tab"
                            className="absolute inset-0 z-[-1] rounded-2xl bg-surfaceAlt border border-border"
                            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                        />
                    )}
                    <tab.icon className="w-4 h-4 relative z-10 flex-shrink-0" />
                    <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                </TabsTrigger>
            ))}
        </TabsList>
    );
}

const moduleTabs: ModuleTab[] = [
    { id: 'users', label: 'User Management', icon: UserCog },
    { id: 'projects', label: 'Project Registry', icon: Database },
    { id: 'applications', label: 'Applications', icon: Layers },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'meetings', label: 'Meetings', icon: Activity },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
];

export function MasterControlPage() {
    const [activeTab, setActiveTab] = useState('users');
    const [globalSearch, setGlobalSearch] = useState('');
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const mobileSearchInputRef = useRef<HTMLInputElement>(null);
    // D9 sticky-scroll layering (R32, corrected again): page order is
    // unchanged (header, stat cards, nav, card). Only the header and each
    // module's own title+toolbar (inside its own card) are sticky — the nav
    // bar scrolls away with the stat cards, so once scrolled there's nothing
    // between the header and the module card's own pinned top. The module
    // offset is the header's live-measured height (not hardcoded, since it
    // varies by breakpoint/content).
    const [headerRef, headerHeight] = useElementHeight();
    const moduleStickyOffset = headerHeight;

    // Toggling the wrapper from `hidden` to visible doesn't remount the
    // input, so the `autoFocus` prop (which only fires on initial mount)
    // silently does nothing here — an explicit focus() after the class
    // change is committed is what actually opens the keyboard on tap.
    useEffect(() => {
        if (mobileSearchOpen) mobileSearchInputRef.current?.focus();
    }, [mobileSearchOpen]);

    // P9A.7: shared with UserManagementModule/ProjectRegistryModule — same
    // cache keys, so stats/search read from whatever's already cached instead
    // of running their own parallel fetches of the same two lists.
    const usersQuery = useApiQuery<{ users: any[] }>(
        queryKeys.admin.users(),
        () => apiClient.get('/users'),
        { staleTime: staleTimes.standard }
    );
    const projectsQuery = useApiQuery<{ projects: any[] } | any[]>(
        queryKeys.admin.projects(),
        () => apiClient.get('/projects'),
        { staleTime: staleTimes.standard }
    );
    const allUsers = usersQuery.data?.users ?? [];
    const allProjects = Array.isArray(projectsQuery.data)
        ? projectsQuery.data
        : (projectsQuery.data?.projects ?? []);

    const stats = {
        users: allUsers.length,
        projects: allProjects.length,
        applications: 0, // Placeholder — no endpoint confirmed yet (pre-existing)
        systemHealth: 100,
    };

    const isSearching = globalSearch.length > 0 && (usersQuery.isLoading || projectsQuery.isLoading);
    const searchResults = useMemo(() => {
        if (!globalSearch) return { users: [], projects: [] };
        const query = globalSearch.toLowerCase();
        return {
            users: allUsers.filter((u: any) =>
                u.name?.toLowerCase().includes(query) || u.email?.toLowerCase().includes(query)
            ).slice(0, 5),
            projects: allProjects.filter((p: any) => p.title?.toLowerCase().includes(query)).slice(0, 5),
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [globalSearch, allUsers, allProjects]);

    // First-ever load only (isLoading is false once cached data exists).
    if (usersQuery.isLoading || projectsQuery.isLoading) {
        return <DashboardPageSkeleton />;
    }

    // O2: a failed fetch is a distinct state from "no data yet."
    if (usersQuery.isError || projectsQuery.isError) {
        return (
            <div className="p-6">
                <EmptyState
                    variant="error"
                    title="Couldn't load Master Control"
                    description="Something went wrong while fetching users/projects."
                    action={<Button onClick={() => { usersQuery.refetch(); projectsQuery.refetch(); }}>Retry</Button>}
                />
            </div>
        );
    }
    return (
        <Tabs defaultValue="users" value={activeTab} onValueChange={setActiveTab}>
            <PageHeader
                ref={headerRef}
                title="Master Control"
                description="System-wide Administration & Database Control"
                icon={<Shield className="w-6 h-6" />}
                mobileAction={
                    // Stays inline with the title row on mobile (D9) — previously this
                    // rendered inside `actions`, which PageHeader always stacks below the
                    // title on mobile, so the icon showed up floating under the
                    // description instead of level with "Master Control".
                    !mobileSearchOpen && (
                        <button
                            onClick={() => setMobileSearchOpen(true)}
                            className={cn('flex items-center justify-center rounded-full border border-border bg-surface/80 text-textSecondary', TOUCH_TARGET_CLASS)}
                            aria-label="Open search"
                        >
                            <Search className="h-5 w-5" />
                        </button>
                    )
                }
                actionsGrow
                actions={
                    // md:flex-1 + min/max width (D9 fix): a fixed md:w-96 was too wide the
                    // instant the title+search didn't both fit at that exact width, tripping
                    // PageHeader's md:flex-wrap fallback and dropping search to its own line
                    // below the title. Letting it flex-shrink down to 180px first means it
                    // very rarely needs to wrap at all between md: and the point it collapses
                    // to the icon-only mobileAction treatment.
                    <div className={cn('w-full md:w-auto md:flex-1 md:min-w-[180px] md:max-w-sm', !mobileSearchOpen && 'hidden md:block')}>
                        <div className="relative group flex">
                            <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                                <Search className="h-5 w-5 text-textSecondary group-focus-within:text-primary transition-colors" />
                            </div>
                            <Input
                                ref={mobileSearchInputRef}
                                value={globalSearch}
                                onChange={(e) => setGlobalSearch(e.target.value)}
                                placeholder="Global Search (Users, Projects)..."
                                className="w-full pl-12 pr-12 md:pr-3 h-12 bg-surface/80 backdrop-blur-xl border-border focus:border-primary rounded-2xl shadow-sm text-base transition-all hover:bg-surface"
                            />
                            <button
                                onClick={() => { setMobileSearchOpen(false); setGlobalSearch(''); }}
                                className={cn('md:hidden absolute inset-y-0 right-2 flex items-center justify-center text-textSecondary', TOUCH_TARGET_CLASS)}
                                aria-label="Close search"
                            >
                                <X className="h-4 w-4" />
                            </button>
                            <div className="hidden md:flex absolute inset-y-0 right-3 items-center">
                                <kbd className="hidden sm:inline-flex h-6 items-center gap-1 rounded border border-border bg-surfaceAlt px-2 font-mono text-[10px] font-medium text-textSecondary">
                                    <span className="text-xs">⌘</span>K
                                </kbd>
                            </div>
                        </div>
                    </div>
                }
            />

            <div className="lg:px-6 lg:pb-6">
            <div className="max-w-6xl mx-auto space-y-8">
            {/* Quick Stats Grid — 2x2 on mobile at reduced density (D9): four
                full-width stacked cards were eating ~90% of the first mobile
                screen before any real content showed. Hidden entirely while
                the mobile search is expanded (mobileSearchOpen) to give the
                results room instead of scrolling past dead stat cards. Scrolls
                normally (not sticky) and disappears behind the sticky header above it. */}
            <div className={cn(
                mobileSearchOpen ? 'hidden md:grid' : 'grid',
                'grid-cols-2 md:grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-4'
            )}>
                {[
                    { label: 'Total Users', value: stats.users, icon: Users, iconClass: 'bg-primary/10 text-primary' },
                    { label: 'Active Projects', value: stats.projects, icon: Briefcase, iconClass: 'bg-info/10 text-info' },
                    { label: 'Pending Applications', value: 0, icon: FileText, iconClass: 'bg-warning/10 text-warning' },
                    { label: 'System Health', value: 100, suffix: '%', icon: ShieldAlert, iconClass: 'bg-success/10 text-success' },
                ].map((stat, idx) => (
                    <GlassCard key={idx} className="p-3 sm:p-6 flex items-center justify-between gap-2 sm:gap-3 group hover:border-primary/20 transition-all cursor-default">
                        <div className="min-w-0">
                            <p className="text-[10px] sm:text-sm font-bold text-textSecondary uppercase tracking-wider truncate">{stat.label}</p>
                            <h3 className="text-lg sm:text-3xl font-black text-text mt-0.5 sm:mt-1">
                                <CountUp value={stat.value} suffix={stat.suffix} />
                            </h3>
                        </div>
                        <div className={`p-2 sm:p-3 rounded-xl sm:rounded-2xl flex-shrink-0 ${stat.iconClass} group-hover:scale-105 transition-transform duration-500 ease-out`}>
                            <stat.icon className="w-4 h-4 sm:w-5 sm:h-5" />
                        </div>
                    </GlassCard>
                ))}
            </div>

            {/* Main Control Interface */}
            <div className="flex-1">
                <div className="h-full space-y-6">
                    {/* Nav bar (D9 fix round 2): NOT sticky — scrolls away with the stat
                        cards above it, same as before D9 touched this page. Once scrolled,
                        the module card's own sticky title+toolbar (below) sits directly
                        under the header with nothing in between. Hidden during global search. */}
                    {!globalSearch && (
                        <div className="py-2 flex items-center">
                            <TabNav tabs={moduleTabs} activeTab={activeTab} onSelect={setActiveTab} />
                        </div>
                    )}

                    {/* min-h-0 on mobile (D9): the fixed 600px min-height forced a scroll
                        on every mobile tab regardless of content — empty-state tabs in
                        particular had nothing to fill that space with. p-4 (not p-6) on
                        mobile buys back real width on a 360px screen. The sticky header owns
                        the rounded top border. The parent draws its side borders from the end
                        of that radius downward, preventing its square side border from cutting
                        through the header's curved corner. */}
                    <GlassCard hoverEffect={false} className="relative min-h-0 md:min-h-[600px] p-4 md:p-8 rounded-t-none border-x-0 border-t-0 border-b border-border/40 bg-surface/80 backdrop-blur-xl shadow-xl shadow-border/50 before:pointer-events-none before:absolute before:top-3 before:bottom-0 before:left-0 before:w-px before:bg-border/40 after:pointer-events-none after:absolute after:top-3 after:bottom-0 after:right-0 after:w-px after:bg-border/40">

                        {/* Global Search Overlay View */}
                        {globalSearch ? (
                            <div className="space-y-8">
                                <div className="flex items-center gap-2 mb-6">
                                    {isSearching ? (
                                        <Loader2 className="w-6 h-6 text-primary animate-spin" />
                                    ) : (
                                        <Search className="w-6 h-6 text-textSecondary" />
                                    )}
                                    <h2 className="text-xl font-bold text-text">
                                        {isSearching ? 'Searching...' : 'Search Results'}
                                    </h2>
                                    {!isSearching && <span className="text-textSecondary font-medium">for "{globalSearch}"</span>}
                                </div>

                                {isSearching ? (
                                    <div className="flex flex-col items-center justify-center h-64 text-textSecondary">
                                        <Loader2 className="w-10 h-10 animate-spin mb-4 text-primary/50" />
                                        <p>Searching database...</p>
                                    </div>
                                ) : (
                                    <>
                                        {/* User Results */}
                                        <div className="space-y-4">
                                            <h3 className="text-sm font-bold text-textSecondary uppercase tracking-wider flex items-center gap-2">
                                                <Users className="w-4 h-4" /> Users Found ({searchResults.users.length})
                                            </h3>
                                            {searchResults.users.length > 0 ? (
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                    {searchResults.users.map((user: any) => (
                                                        <div key={user._id} className="p-4 bg-surface border border-border rounded-xl shadow-sm hover:shadow-md transition-all flex items-center justify-between">
                                                            <div>
                                                                 <div className="font-bold text-text">{user.name}</div>
                                                                 <div className="text-xs text-textSecondary">{user.email}</div>
                                                            </div>
                                                            <span className="text-xs font-bold px-2 py-1 bg-surfaceAlt text-textSecondary rounded-md capitalize">{user.role}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-textSecondary text-sm italic">No users found.</p>
                                            )}
                                        </div>

                                        <div className="border-t border-border my-6" />

                                        {/* Project Results */}
                                        <div className="space-y-4">
                                            <h3 className="text-sm font-bold text-textSecondary uppercase tracking-wider flex items-center gap-2">
                                                <Database className="w-4 h-4" /> Projects Found ({searchResults.projects.length})
                                            </h3>
                                            {searchResults.projects.length > 0 ? (
                                                <div className="grid grid-cols-1 gap-3">
                                                    {searchResults.projects.map((project: any) => (
                                                        <div key={project._id} className="p-4 bg-surface border border-border rounded-xl shadow-sm hover:shadow-md transition-all flex items-center justify-between">
                                                            <div>
                                                                 <div className="font-bold text-text">{project.title}</div>
                                                                 <div className="text-xs text-textSecondary line-clamp-1">{project.description}</div>
                                                            </div>
                                                            <span className="text-xs font-bold px-2 py-1 bg-info/10 text-info rounded-md">{project.status}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-textSecondary text-sm italic">No projects found.</p>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        ) : (
                            <>
                                <TabsContent value="users" className="mt-0 h-full focus-visible:outline-none">
                                    <UserManagementModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="projects" className="mt-0 h-full focus-visible:outline-none">
                                    <ProjectRegistryModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="applications" className="mt-0 h-full focus-visible:outline-none">
                                    <ApplicationsModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="groups" className="mt-0 h-full focus-visible:outline-none">
                                    <GroupsModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="meetings" className="mt-0 h-full focus-visible:outline-none">
                                    <MeetingsModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="audit" className="mt-0 h-full focus-visible:outline-none">
                                    <SystemAuditLogsModule searchQuery={globalSearch} stickyOffset={moduleStickyOffset} />
                                </TabsContent>
                            </>
                        )}
                    </GlassCard>
                </div>
            </div>
            </div>
            </div>
        </Tabs>
    );
}
