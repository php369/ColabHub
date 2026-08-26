import { useState } from 'react';
import {
    Users,
    Database,
    Activity,
    FileText,
    Layers,
    UserCog,
    Shield,
    Building2,
} from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { TabNav, ModuleTab } from '@/components/admin/master-control/TabNav';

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
    const user = useAuthStore((state) => state.user);
    const isInstituteAdmin = user?.role === 'institute-admin';
    const { instituteName } = useInstituteInfo();
    const [instituteFilter, setInstituteFilter] = useState<string>('all');
    const { institutes } = useActiveInstitutes(!isInstituteAdmin);
    const selectedInstituteId = isInstituteAdmin ? user?.instituteId : (instituteFilter === 'all' ? undefined : instituteFilter);

    return (
        <Tabs
            defaultValue="users"
            value={activeTab}
            onValueChange={setActiveTab}
            className="flex h-[calc(100dvh-8.5rem)] min-h-0 flex-col overflow-hidden lg:h-[calc(100dvh-5.5rem)]"
        >
            <PageHeader
                title="Master Control"
                icon={<Shield className="w-6 h-6" />}
                iconVariant="bare"
                actions={
                    isInstituteAdmin ? (
                        <div className="flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm text-textSecondary">
                            <Building2 className="h-4 w-4 shrink-0" />
                            <span className="max-w-[180px] truncate">{instituteName}</span>
                        </div>
                    ) : (
                        <Select value={instituteFilter} onValueChange={setInstituteFilter}>
                            <SelectTrigger className="h-10 w-full bg-surface sm:w-[220px]">
                                <div className="flex min-w-0 items-center gap-2">
                                    <Building2 className="h-4 w-4 shrink-0 text-textSecondary" />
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

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:px-6">
                <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col">
                    <div className="shrink-0 py-2">
                        <TabNav tabs={moduleTabs} activeTab={activeTab} onSelect={setActiveTab} />
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden pb-2">
                        <TabsContent value="users" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <UserManagementModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="projects" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <ProjectRegistryModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="applications" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <ApplicationsModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="groups" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <GroupsModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="meetings" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <MeetingsModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="audit" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <SystemAuditLogsModule instituteId={selectedInstituteId} stickyOffset={0} />
                        </TabsContent>
                    </div>
                </div>
            </div>
        </Tabs>
    );
}
