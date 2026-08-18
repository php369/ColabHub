import { useState } from 'react';
import {
    Users,
    Database,
    ShieldAlert,
    Activity,
    FileText,
    Briefcase,
    Layers,
    UserCog,
    Shield,
    Building2
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/Button';
import { GlassCard } from '@/components/ui/GlassCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { DashboardPageSkeleton } from '@/components/common/DashboardSkeletons';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useActiveInstitutes } from '@/hooks/useActiveInstitutes';
import { useAuthStore } from '@/stores/authStore';
import { useInstituteInfo } from '@/pages/legal/useInstituteInfo';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import SystemAuditLogsModule from '@/components/admin/master-control/SystemAuditLogsModule';
import ApplicationsModule from '@/components/admin/master-control/ApplicationsModule';
import GroupsModule from '@/components/admin/master-control/GroupsModule';
import MeetingsModule from '@/components/admin/master-control/MeetingsModule';
import { useElementHeight } from '@/hooks/useElementHeight';
import { CountUp, TabNav, ModuleTab } from '@/components/admin/master-control/TabNav';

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
    // M3: an institute-admin has exactly one institute — no picker, no "All"
    // state, auto-locked (docs/plan/MONETIZATION_PLAN.md M3). Kept as this
    // same page/route rather than a forked component: every module below
    // already takes a plain `instituteId` prop, so locking it here is a
    // smaller, more consistent change than duplicating the tab shell.
    // Deliberate deviation from FRONTEND_DESIGN_GUIDE.md's hairline-card
    // rule (not fixed here): this page's GlassCard/backdrop-blur styling
    // predates M3 and is unchanged by it — M3 only adds the lock branch
    // below, not a restyle of the page it's reusing.
    const user = useAuthStore((state) => state.user);
    const isInstituteAdmin = user?.role === 'institute-admin';
    const { instituteName } = useInstituteInfo();
    // G10: replaces the old global-search-with-results-overlay — every tab
    // module now filters to one institute (or 'all', the default) instead.
    // Plain useState, not useInstituteScope()'s admin-selection context: that
    // hook's selection is deliberately page-scoped-and-reset (built for
    // gates like ControlPanel/TermPlan where "no selection" blocks the page);
    // this is a same-page *filter* with a real "All" state, closer to
    // FeedbackPage's own local institute filter than to a picker gate.
    const [instituteFilter, setInstituteFilter] = useState<string>('all');
    // GET /institutes/admin is admin-only — an institute-admin never renders the picker below,
    // so skip the call entirely rather than firing a wasted 403 (useActiveInstitutes' own doc).
    const { institutes } = useActiveInstitutes(!isInstituteAdmin);
    const selectedInstituteId = isInstituteAdmin ? user?.instituteId : (instituteFilter === 'all' ? undefined : instituteFilter);
    // D9 sticky-scroll layering (R32, corrected again): page order is
    // unchanged (header, stat cards, nav, card). Only the header and each
    // module's own title+toolbar (inside its own card) are sticky — the nav
    // bar scrolls away with the stat cards, so once scrolled there's nothing
    // between the header and the module card's own pinned top. The module
    // offset is the header's live-measured height (not hardcoded, since it
    // varies by breakpoint/content).
    const [headerRef, headerHeight] = useElementHeight();
    const moduleStickyOffset = headerHeight;

    // P9A.7: shared with UserManagementModule/ProjectRegistryModule — same
    // cache keys, so stats read from whatever's already cached instead of
    // running its own parallel fetch of the same list.
    const usersQuery = useApiQuery<{ users: any[] }>(
        queryKeys.admin.users(selectedInstituteId ? { instituteId: selectedInstituteId } : undefined),
        () => apiClient.get('/users', selectedInstituteId ? { instituteId: selectedInstituteId } : undefined),
        { staleTime: staleTimes.standard }
    );
    const projectsQuery = useApiQuery<{ projects: any[] } | any[]>(
        queryKeys.admin.projects(selectedInstituteId ? { instituteId: selectedInstituteId } : undefined),
        () => apiClient.get('/projects', selectedInstituteId ? { instituteId: selectedInstituteId } : undefined),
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
                description={isInstituteAdmin ? 'Users, Projects & Records for Your Institute' : 'System-wide Administration & Database Control'}
                icon={<Shield className="w-6 h-6" />}
                actions={
                    isInstituteAdmin ? (
                        // M3: no picker, no "All" state — there's only ever the one institute.
                        <div className="flex items-center gap-2 h-10 px-3.5 rounded-lg border border-border bg-surface text-sm text-textSecondary">
                            <Building2 className="w-4 h-4 flex-shrink-0" />
                            <span className="truncate max-w-[180px]">{instituteName}</span>
                        </div>
                    ) : (
                        // G10: replaces the removed global-search box — one compact
                        // select fits the same header slot at every breakpoint (no
                        // separate mobile-open/mobile-collapsed states needed, unlike
                        // the search input it replaces).
                        <Select value={instituteFilter} onValueChange={setInstituteFilter}>
                            <SelectTrigger className="w-full sm:w-[220px] h-10 bg-surface">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Building2 className="w-4 h-4 text-textSecondary flex-shrink-0" />
                                    <SelectValue placeholder="Institute" />
                                </div>
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All institutes</SelectItem>
                                {institutes.map((inst) => (
                                    <SelectItem key={inst._id} value={inst._id}>{inst.shortName || inst.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )
                }
            />

            <div className="lg:px-6 lg:pb-6">
            <div className="max-w-6xl mx-auto space-y-8">
            {/* Quick Stats Grid — 2x2 on mobile at reduced density (D9): four
                full-width stacked cards were eating ~90% of the first mobile
                screen before any real content showed. Scrolls normally (not
                sticky) and disappears behind the sticky header above it. */}
            <div className="grid grid-cols-2 md:grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-4">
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
                        under the header with nothing in between. */}
                    <div className="py-2 flex items-center">
                        <TabNav tabs={moduleTabs} activeTab={activeTab} onSelect={setActiveTab} />
                    </div>

                    {/* min-h-0 on mobile (D9): the fixed 600px min-height forced a scroll
                        on every mobile tab regardless of content — empty-state tabs in
                        particular had nothing to fill that space with. p-4 (not p-6) on
                        mobile buys back real width on a 360px screen. The sticky header owns
                        the rounded top border. The parent draws its side borders from the end
                        of that radius downward, preventing its square side border from cutting
                        through the header's curved corner. */}
                    <GlassCard hoverEffect={false} className="relative min-h-0 md:min-h-[600px] p-4 md:p-8 rounded-t-none border-x-0 border-t-0 border-b border-border/40 bg-surface/80 backdrop-blur-xl shadow-xl shadow-border/50 before:pointer-events-none before:absolute before:top-3 before:bottom-0 before:left-0 before:w-px before:bg-border/40 after:pointer-events-none after:absolute after:top-3 after:bottom-0 after:right-0 after:w-px after:bg-border/40">
                        <TabsContent value="users" className="mt-0 h-full focus-visible:outline-none">
                            <UserManagementModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>

                        <TabsContent value="projects" className="mt-0 h-full focus-visible:outline-none">
                            <ProjectRegistryModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>

                        <TabsContent value="applications" className="mt-0 h-full focus-visible:outline-none">
                            <ApplicationsModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>

                        <TabsContent value="groups" className="mt-0 h-full focus-visible:outline-none">
                            <GroupsModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>

                        <TabsContent value="meetings" className="mt-0 h-full focus-visible:outline-none">
                            <MeetingsModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>

                        <TabsContent value="audit" className="mt-0 h-full focus-visible:outline-none">
                            <SystemAuditLogsModule instituteId={selectedInstituteId} stickyOffset={moduleStickyOffset} />
                        </TabsContent>
                    </GlassCard>
                </div>
            </div>
            </div>
            </div>
        </Tabs>
    );
}
