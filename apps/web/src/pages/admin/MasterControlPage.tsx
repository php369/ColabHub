import { useEffect, useMemo, useState } from 'react';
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
    Shield
} from 'lucide-react';
import { motion } from 'framer-motion';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { GlassCard } from '@/components/ui/GlassCard';
import { DashboardPageSkeleton } from '@/components/common/DashboardSkeletons';
import { EmptyState } from '@/components/ui/EmptyState';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import SystemAuditLogsModule from '@/components/admin/master-control/SystemAuditLogsModule';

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

export function MasterControlPage() {
    const [activeTab, setActiveTab] = useState('users');
    const [globalSearch, setGlobalSearch] = useState('');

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
        <div className="min-h-screen p-6 space-y-8 max-w-[1600px] mx-auto pb-20">
            {/* Header Section */}
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                    <div className="flex items-center gap-3">
                        <div className="p-3 bg-primary rounded-2xl shadow-lg shadow-primary/20">
                            <Shield className="w-8 h-8 text-primary-foreground" />
                        </div>
                        <div>
                            <h1 className="text-4xl font-black text-text tracking-tight font-heading">
                                Master Control
                            </h1>
                            <p className="text-textSecondary font-medium">System-wide Administration & Database Control</p>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-4 w-full md:w-auto">
                    <div className="relative group w-full md:w-96">
                        <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
                            <Search className="h-5 w-5 text-textSecondary group-focus-within:text-primary transition-colors" />
                        </div>
                        <Input
                            value={globalSearch}
                            onChange={(e) => setGlobalSearch(e.target.value)}
                            placeholder="Global Search (Users, Projects)..."
                            className="pl-12 h-12 bg-surface/80 backdrop-blur-xl border-border focus:border-primary rounded-2xl shadow-sm text-base transition-all hover:bg-surface"
                        />
                        <div className="absolute inset-y-0 right-3 flex items-center">
                            <kbd className="hidden sm:inline-flex h-6 items-center gap-1 rounded border border-border bg-surfaceAlt px-2 font-mono text-[10px] font-medium text-textSecondary">
                                <span className="text-xs">⌘</span>K
                            </kbd>
                        </div>
                    </div>
                </div>
            </header>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {[
                    { label: 'Total Users', value: stats.users, icon: Users, iconClass: 'bg-primary/10 text-primary' },
                    { label: 'Active Projects', value: stats.projects, icon: Briefcase, iconClass: 'bg-info/10 text-info' },
                    { label: 'Pending Applications', value: 0, icon: FileText, iconClass: 'bg-warning/10 text-warning' },
                    { label: 'System Health', value: 100, suffix: '%', icon: ShieldAlert, iconClass: 'bg-success/10 text-success' },
                ].map((stat, idx) => (
                    <GlassCard key={idx} className="p-6 flex items-center justify-between group hover:border-primary/20 transition-all cursor-default">
                        <div>
                            <p className="text-sm font-bold text-textSecondary uppercase tracking-wider">{stat.label}</p>
                            <h3 className="text-3xl font-black text-text mt-1">
                                <CountUp value={stat.value} suffix={stat.suffix} />
                            </h3>
                        </div>
                        <div className={`p-4 rounded-2xl ${stat.iconClass} group-hover:scale-105 transition-transform duration-500 ease-out`}>
                            <stat.icon className="w-6 h-6" />
                        </div>
                    </GlassCard>
                ))}
            </div>

            {/* Main Control Interface */}
            <div className="flex-1">
                <Tabs defaultValue="users" value={activeTab} onValueChange={setActiveTab} className="h-full space-y-6">
                    {!globalSearch && (
                        <TabsList className="bg-surface/50 p-1.5 h-auto gap-2 rounded-[20px] border border-border/60 backdrop-blur-md w-full md:w-fit flex-wrap justify-start">
                            {[
                                { id: 'users', label: 'User Management', icon: UserCog },
                                { id: 'projects', label: 'Project Registry', icon: Database },
                                { id: 'applications', label: 'Applications', icon: Layers },
                                { id: 'groups', label: 'Groups', icon: Users },
                                { id: 'meetings', label: 'Meetings', icon: Activity },
                                { id: 'audit', label: 'Audit Logs', icon: FileText },
                            ].map((tab) => (
                                <TabsTrigger
                                    key={tab.id}
                                    value={tab.id}
                                    className="relative px-6 py-3 rounded-2xl text-sm font-bold gap-2.5 transition-all duration-300 z-10 data-[state=active]:text-primary-foreground data-[state=inactive]:text-textSecondary bg-transparent hover:bg-transparent data-[state=active]:bg-transparent"
                                >
                                    {activeTab === tab.id && (
                                        <motion.div
                                            layoutId="master-control-active-tab"
                                            className="absolute inset-0 z-[-1] rounded-2xl bg-primary shadow-lg shadow-primary/30 border border-primary-foreground/20"
                                            style={{ backdropFilter: "blur(8px)" }}
                                            transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                        />
                                    )}
                                    <tab.icon className="w-4 h-4 relative z-10" />
                                    <span className="relative z-10">{tab.label}</span>
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    )}

                    <GlassCard hoverEffect={false} className="min-h-[600px] p-6 md:p-8 bg-surface/80 backdrop-blur-xl border border-border/40 shadow-xl shadow-border/50">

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
                                    <UserManagementModule searchQuery={globalSearch} />
                                </TabsContent>

                                <TabsContent value="projects" className="mt-0 h-full focus-visible:outline-none">
                                    <ProjectRegistryModule searchQuery={globalSearch} />
                                </TabsContent>

                                <TabsContent value="applications" className="mt-0 h-full focus-visible:outline-none">
                                    <div className="flex flex-col items-center justify-center h-[500px] text-textSecondary space-y-4">
                                        <div className="p-6 bg-surfaceAlt rounded-full">
                                            <Layers className="w-12 h-12 text-textSecondary" />
                                        </div>
                                        <div className="text-center">
                                            <h3 className="text-xl font-bold text-text">Application Management</h3>
                                            <p className="max-w-md mx-auto mt-2">Global application tracking and status overrides coming in the next module update.</p>
                                        </div>
                                    </div>
                                </TabsContent>

                                <TabsContent value="groups" className="mt-0 h-full focus-visible:outline-none">
                                    <div className="flex flex-col items-center justify-center h-[500px] text-textSecondary space-y-4">
                                        <div className="p-6 bg-surfaceAlt rounded-full">
                                            <Users className="w-12 h-12 text-textSecondary" />
                                        </div>
                                        <div className="text-center">
                                            <h3 className="text-xl font-bold text-text">Group Management</h3>
                                            <p className="max-w-md mx-auto mt-2">Manage student teams and group assignments globally.</p>
                                        </div>
                                    </div>
                                </TabsContent>

                                <TabsContent value="meetings" className="mt-0 h-full focus-visible:outline-none">
                                    <div className="flex flex-col items-center justify-center h-[500px] text-textSecondary space-y-4">
                                        <div className="p-6 bg-surfaceAlt rounded-full">
                                            <Activity className="w-12 h-12 text-textSecondary" />
                                        </div>
                                        <div className="text-center">
                                            <h3 className="text-xl font-bold text-text">Meeting Schedules</h3>
                                            <p className="max-w-md mx-auto mt-2">Review and manage all scheduled meetings and evaluations.</p>
                                        </div>
                                    </div>
                                </TabsContent>

                                <TabsContent value="audit" className="mt-0 h-full focus-visible:outline-none">
                                    <SystemAuditLogsModule searchQuery={globalSearch} />
                                </TabsContent>
                            </>
                        )}
                    </GlassCard>
                </Tabs>
            </div>
        </div>
    );
}
