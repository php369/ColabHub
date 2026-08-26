import { useState } from 'react';
import {
    Users,
    Database,
    Activity,
    Layers,
    UserCog,
    BookOpen,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import UserManagementModule from '@/components/admin/master-control/UserManagementModule';
import ProjectRegistryModule from '@/components/admin/master-control/ProjectRegistryModule';
import ApplicationsModule from '@/components/admin/master-control/ApplicationsModule';
import GroupsModule from '@/components/admin/master-control/GroupsModule';
import MeetingsModule from '@/components/admin/master-control/MeetingsModule';
import { MasterControlShell, TabsContent } from '@/components/admin/master-control/MasterControlShell';
import { ModuleTab } from '@/components/admin/master-control/TabNav';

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
        <MasterControlShell
            title="Institute registry"
            icon={<BookOpen className="w-6 h-6" />}
            tabs={moduleTabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
        >
            <TabsContent value="users" className="absolute inset-0 mt-0 h-full min-h-0 data-[state=inactive]:hidden focus-visible:outline-none">
                <UserManagementModule instituteId={instituteId} stickyOffset={0} readOnly />
            </TabsContent>
            <TabsContent value="projects" className="absolute inset-0 mt-0 h-full min-h-0 data-[state=inactive]:hidden focus-visible:outline-none">
                <ProjectRegistryModule instituteId={instituteId} stickyOffset={0} />
            </TabsContent>
            <TabsContent value="applications" className="absolute inset-0 mt-0 h-full min-h-0 data-[state=inactive]:hidden focus-visible:outline-none">
                <ApplicationsModule instituteId={instituteId} stickyOffset={0} />
            </TabsContent>
            <TabsContent value="groups" className="absolute inset-0 mt-0 h-full min-h-0 data-[state=inactive]:hidden focus-visible:outline-none">
                <GroupsModule instituteId={instituteId} stickyOffset={0} />
            </TabsContent>
            <TabsContent value="meetings" className="absolute inset-0 mt-0 h-full min-h-0 data-[state=inactive]:hidden focus-visible:outline-none">
                <MeetingsModule instituteId={instituteId} stickyOffset={0} />
            </TabsContent>
        </MasterControlShell>
    );
}
