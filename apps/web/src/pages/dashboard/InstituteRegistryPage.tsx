import { useState } from 'react';
import {
    Users,
    Database,
    Activity,
    Layers,
    UserCog,
    BookOpen,
} from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { PageHeader } from '@/components/layout/PageHeader';
import { TabNav, ModuleTab } from '@/components/admin/master-control/TabNav';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import ApplicationsModule from '@/components/admin/master-control/ApplicationsModule';
import GroupsModule from '@/components/admin/master-control/GroupsModule';
import MeetingsModule from '@/components/admin/master-control/MeetingsModule';
import { useAuth } from '@/contexts/AuthContext';

const moduleTabs: ModuleTab[] = [
    { id: 'users', label: 'Users', icon: UserCog },
    { id: 'projects', label: 'Projects', icon: Database },
    { id: 'applications', label: 'Applications', icon: Layers },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'meetings', label: 'Meetings', icon: Activity },
];

export function InstituteRegistryPage() {
    const { user } = useAuth();
    const [activeTab, setActiveTab] = useState('users');
    const instituteId = user?.instituteId;

    return (
        <Tabs
            defaultValue="users"
            value={activeTab}
            onValueChange={setActiveTab}
            className="flex h-[calc(100dvh-8.5rem)] min-h-0 flex-col overflow-hidden lg:h-[calc(100dvh-5.5rem)]"
        >
            <PageHeader
                title="Institute registry"
                icon={<BookOpen className="w-6 h-6" />}
                iconVariant="bare"
            />

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:px-6">
                <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col">
                    <div className="shrink-0 py-2">
                        <TabNav tabs={moduleTabs} activeTab={activeTab} onSelect={setActiveTab} />
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden pb-2">
                        <TabsContent value="users" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <UserManagementModule instituteId={instituteId} stickyOffset={0} readOnly />
                        </TabsContent>
                        <TabsContent value="projects" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <ProjectRegistryModule instituteId={instituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="applications" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <ApplicationsModule instituteId={instituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="groups" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <GroupsModule instituteId={instituteId} stickyOffset={0} />
                        </TabsContent>
                        <TabsContent value="meetings" className="mt-0 h-full min-h-0 focus-visible:outline-none">
                            <MeetingsModule instituteId={instituteId} stickyOffset={0} />
                        </TabsContent>
                    </div>
                </div>
            </div>
        </Tabs>
    );
}
