import { useState } from 'react';
import {
    Users,
    Database,
    Activity,
    FileText,
    Layers,
    UserCog,
    BookOpen,
} from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { GlassCard } from '@/components/ui/GlassCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { useElementHeight } from '@/hooks/useElementHeight';
import { TabNav, ModuleTab } from '@/components/admin/master-control/TabNav';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import SystemAuditLogsModule from '@/components/admin/master-control/SystemAuditLogsModule';
import ApplicationsModule from '@/components/admin/master-control/ApplicationsModule';
import GroupsModule from '@/components/admin/master-control/GroupsModule';
import MeetingsModule from '@/components/admin/master-control/MeetingsModule';
import { useAuth } from '@/contexts/AuthContext';

/**
 * G11 — Institute Registry: the view-only role's read-only mirror of admin's
 * Master Control (per the user's original ask, carried into the
 * generalization plan). Same six tabs, same modules — none of them have a
 * mutation for this role to trigger except User Management's Add/Manage/
 * Delete actions, which are hidden here via `readOnly` (server-side, every
 * non-GET route stays blocked regardless per viewOnlyGuard.test.ts; this is
 * the UI-level "no write affordances anywhere" half of that guarantee).
 *
 * Unlike Master Control, there is no institute picker: a view-only account
 * belongs to exactly one institute (GD10), and every route each module
 * calls hard-pins to that institute server-side — `instituteId` here is only
 * used to satisfy GroupsModule's own "an institute must be selected" gate
 * (G10), not to actually scope anything (the server would do that anyway).
 */

const moduleTabs: ModuleTab[] = [
    { id: 'users', label: 'Users', icon: UserCog },
    { id: 'projects', label: 'Projects', icon: Database },
    { id: 'applications', label: 'Applications', icon: Layers },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'meetings', label: 'Meetings', icon: Activity },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
];

export function InstituteRegistryPage() {
    const { user } = useAuth();
    const [activeTab, setActiveTab] = useState('users');
    const [headerRef, headerHeight] = useElementHeight();
    const moduleStickyOffset = headerHeight;
    const instituteId = user?.instituteId;

    return (
        <Tabs defaultValue="users" value={activeTab} onValueChange={setActiveTab}>
            <PageHeader
                ref={headerRef}
                title="Institute Registry"
                description="Read-only record of users, projects, applications, groups, meetings, and audit history for your institute."
                icon={<BookOpen className="w-6 h-6" />}
            />

            <div className="lg:px-6 lg:pb-6">
                <div className="max-w-6xl mx-auto space-y-8">
                    <div className="flex-1">
                        <div className="h-full space-y-6">
                            <div className="py-2 flex items-center">
                                <TabNav tabs={moduleTabs} activeTab={activeTab} onSelect={setActiveTab} />
                            </div>

                            <GlassCard hoverEffect={false} className="relative min-h-0 md:min-h-[600px] p-4 md:p-8 rounded-t-none border-x-0 border-t-0 border-b border-border/40 bg-surface/80 backdrop-blur-xl shadow-xl shadow-border/50 before:pointer-events-none before:absolute before:top-3 before:bottom-0 before:left-0 before:w-px before:bg-border/40 after:pointer-events-none after:absolute after:top-3 after:bottom-0 after:right-0 after:w-px after:bg-border/40">
                                <TabsContent value="users" className="mt-0 h-full focus-visible:outline-none">
                                    <UserManagementModule instituteId={instituteId} stickyOffset={moduleStickyOffset} readOnly />
                                </TabsContent>

                                <TabsContent value="projects" className="mt-0 h-full focus-visible:outline-none">
                                    <ProjectRegistryModule instituteId={instituteId} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="applications" className="mt-0 h-full focus-visible:outline-none">
                                    <ApplicationsModule instituteId={instituteId} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="groups" className="mt-0 h-full focus-visible:outline-none">
                                    <GroupsModule instituteId={instituteId} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="meetings" className="mt-0 h-full focus-visible:outline-none">
                                    <MeetingsModule instituteId={instituteId} stickyOffset={moduleStickyOffset} />
                                </TabsContent>

                                <TabsContent value="audit" className="mt-0 h-full focus-visible:outline-none">
                                    <SystemAuditLogsModule instituteId={instituteId} stickyOffset={moduleStickyOffset} />
                                </TabsContent>
                            </GlassCard>
                        </div>
                    </div>
                </div>
            </div>
        </Tabs>
    );
}
