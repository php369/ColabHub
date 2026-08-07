import { useMemo, useState } from 'react';
import {
    Search,
    Filter,
    ChevronRight,
    Users,
    User,
    Crown
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { EmptyState } from '@/components/ui/EmptyState';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/components/ui/table';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { MobileFilterSheet } from '@/components/ui/MobileFilterSheet';
import { MobileDetailSheet } from '@/components/ui/MobileDetailSheet';
import { StickyModuleHeader } from './StickyModuleHeader';

interface MemberRef {
    _id: string;
    name?: string;
    email?: string;
    studentId?: string;
}

interface GroupRecord {
    _id: string;
    groupId: string;
    groupCode: string;
    groupName?: string;
    leaderId?: MemberRef | string;
    members: (MemberRef | string)[];
    status: 'forming' | 'complete' | 'applied' | 'approved' | 'frozen';
    trackId: string;
    createdAt: string;
}

interface OverviewResponse {
    activeTerm: {
        termId: string;
        academicYear: string;
        name: string;
        tracks: Array<{ trackId: string; label: string }>;
    } | null;
}

interface GroupsModuleProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
}

function getStatusColor(status: string) {
    switch (status) {
        case 'approved': return 'bg-success/10 text-success border-success/20';
        case 'frozen': return 'bg-info/10 text-info border-info/20';
        case 'applied': return 'bg-warning/10 text-warning border-warning/20';
        default: return 'bg-surfaceAlt text-textSecondary border-border';
    }
}

const GroupsModule = ({ instituteId, stickyOffset }: GroupsModuleProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [detailGroup, setDetailGroup] = useState<GroupRecord | null>(null);

    // No single "all groups" endpoint exists — /groups is scoped to one
    // trackId at a time. Reuses the same active-term/track lookup the
    // view-only dashboard already relies on, then fans out one /groups
    // fetch per active track and merges the results client-side. Unlike
    // the other Master Control tabs, there is no cross-institute "union"
    // for this: /view-only/overview picks one arbitrary active term when
    // instituteId is unset, so an "All institutes" selection would silently
    // show one institute's groups mislabeled as everyone's. Instead this
    // tab requires an institute to be picked (enabled: !!instituteId below).
    const overviewQuery = useApiQuery<OverviewResponse>(
        queryKeys.viewOnly.overview(instituteId),
        () => apiClient.get('/view-only/overview', instituteId ? { instituteId } : undefined),
        { staleTime: staleTimes.standard, enabled: !!instituteId }
    );
    const tracks = overviewQuery.data?.activeTerm?.tracks ?? [];
    const trackIds = useMemo(() => tracks.map((t) => t.trackId), [tracks]);

    const groupsQuery = useApiQuery<GroupRecord[]>(
        queryKeys.admin.groups(trackIds, instituteId),
        async () => {
            const results = await Promise.all(
                trackIds.map((trackId) => apiClient.get<GroupRecord[]>('/groups', { trackId }))
            );
            const merged = results.flatMap((r: any) => r.data ?? []);
            return { success: true, data: merged } as any;
        },
        { staleTime: staleTimes.standard, enabled: trackIds.length > 0 }
    );
    const groups: GroupRecord[] = groupsQuery.data ?? [];
    const loading = overviewQuery.isLoading || groupsQuery.isLoading;

    const memberName = (m: MemberRef | string | undefined) => (m && typeof m === 'object' ? (m.name || m.email || 'Unknown') : undefined);

    const filteredGroups = useMemo(() => groups.filter((g) => {
        const query = localSearch.toLowerCase();
        const matchesSearch = !query
            || (g.groupName || '').toLowerCase().includes(query)
            || g.groupCode.toLowerCase().includes(query)
            || (memberName(g.leaderId) || '').toLowerCase().includes(query);
        const matchesStatus = statusFilter === 'all' || g.status === statusFilter;
        return matchesSearch && matchesStatus;
    }), [groups, localSearch, statusFilter]);

    const hasActiveTerm = !!overviewQuery.data?.activeTerm;

    return (
        <div className="space-y-6">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <h2 className="text-xl font-bold text-text">Groups</h2>
                        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                            {filteredGroups.length}
                        </span>
                    </div>

                    {hasActiveTerm && (
                        <div className="flex items-center gap-3">
                            <div className="relative flex-1 min-w-0 xl:flex-initial">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                                <Input
                                    placeholder="Search groups..."
                                    value={localSearch}
                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLocalSearch(e.target.value)}
                                    className="pl-9 w-full xl:w-64 h-10 bg-surface"
                                />
                            </div>

                            <div className="hidden xl:flex items-center gap-3">
                                <Select value={statusFilter} onValueChange={setStatusFilter}>
                                    <SelectTrigger className="w-[150px] h-10 bg-surface">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All Status</SelectItem>
                                        <SelectItem value="forming">Forming</SelectItem>
                                        <SelectItem value="complete">Complete</SelectItem>
                                        <SelectItem value="applied">Applied</SelectItem>
                                        <SelectItem value="approved">Approved</SelectItem>
                                        <SelectItem value="frozen">Frozen</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <Button
                                variant="outline"
                                className="xl:hidden h-10 px-3 flex-shrink-0 relative"
                                onClick={() => setMobileFiltersOpen(true)}
                                aria-label="Open filters"
                            >
                                <Filter className="w-4 h-4" />
                                {statusFilter !== 'all' && (
                                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                                        1
                                    </span>
                                )}
                            </Button>
                        </div>
                    )}
                </div>
            </StickyModuleHeader>

            {!instituteId ? (
                <EmptyState variant="not-yet-open" title="Select an institute"
                    description="Choose an institute from the filter above to view its groups." />
            ) : !overviewQuery.isLoading && !hasActiveTerm ? (
                <EmptyState variant="not-yet-open" title="No active term"
                    description="There's no active term to show groups for yet." />
            ) : (
                <>
                    <MobileFilterSheet
                        open={mobileFiltersOpen}
                        onOpenChange={setMobileFiltersOpen}
                        title="Filter Groups"
                        onApply={() => setMobileFiltersOpen(false)}
                        onClear={() => setStatusFilter('all')}
                        categories={[
                            {
                                id: 'status',
                                label: 'Status',
                                type: 'radio',
                                value: statusFilter,
                                onChange: setStatusFilter,
                                options: [
                                    { value: 'all', label: 'All Status' },
                                    { value: 'forming', label: 'Forming' },
                                    { value: 'complete', label: 'Complete' },
                                    { value: 'applied', label: 'Applied' },
                                    { value: 'approved', label: 'Approved' },
                                    { value: 'frozen', label: 'Frozen' },
                                ],
                            },
                        ]}
                    />

                    <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                        <Table>
                            <TableHeader className="bg-surfaceAlt/50">
                                <TableRow>
                                    <TableHead className="w-[35%] pl-6">Group</TableHead>
                                    <TableHead className="w-[30%]">Leader</TableHead>
                                    <TableHead className="w-[15%] text-center">Members</TableHead>
                                    <TableHead className="w-[20%] text-center pr-6">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={4} className="h-48 text-center text-textSecondary">Loading groups...</TableCell>
                                    </TableRow>
                                ) : groupsQuery.isError ? (
                                    <TableRow>
                                        <TableCell colSpan={4}>
                                            <EmptyState variant="error" size="sm" title="Couldn't load groups"
                                                description="Something went wrong while fetching groups."
                                                action={<Button size="sm" onClick={() => groupsQuery.refetch()}>Retry</Button>} />
                                        </TableCell>
                                    </TableRow>
                                ) : filteredGroups.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={4}>
                                            <EmptyState variant={localSearch || statusFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                                                title="No groups found" description="No groups match your current filters." />
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredGroups.map((g) => (
                                        <TableRow key={g._id} className="group hover:bg-surfaceAlt/50 cursor-pointer" onClick={() => setDetailGroup(g)}>
                                            <TableCell className="pl-6">
                                                <div className="font-bold text-text line-clamp-1">{g.groupName || `Group ${g.groupCode}`}</div>
                                                <div className="text-xs text-textSecondary mt-0.5">{g.groupCode}</div>
                                            </TableCell>
                                            <TableCell className="text-sm text-text">{memberName(g.leaderId) || 'Unassigned'}</TableCell>
                                            <TableCell className="text-center text-sm text-textSecondary">{g.members.length}</TableCell>
                                            <TableCell className="text-center pr-6">
                                                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(g.status)} capitalize inline-block`}>
                                                    {g.status}
                                                </span>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>

                    <div className="md:hidden space-y-3">
                        {loading ? (
                            <div className="h-32 flex items-center justify-center text-textSecondary text-sm">Loading groups...</div>
                        ) : groupsQuery.isError ? (
                            <EmptyState variant="error" size="sm" title="Couldn't load groups"
                                description="Something went wrong while fetching groups."
                                action={<Button size="sm" onClick={() => groupsQuery.refetch()}>Retry</Button>} />
                        ) : filteredGroups.length === 0 ? (
                            <EmptyState variant={localSearch || statusFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                                title="No groups found" description="No groups match your current filters." />
                        ) : (
                            filteredGroups.map((g) => (
                                <button
                                    key={g._id}
                                    onClick={() => setDetailGroup(g)}
                                    className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                            <div className="font-bold text-text line-clamp-1">{g.groupName || `Group ${g.groupCode}`}</div>
                                            <div className="text-xs text-textSecondary line-clamp-1 mt-0.5">{memberName(g.leaderId) || 'Unassigned leader'}</div>
                                        </div>
                                        <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                                    </div>
                                </button>
                            ))
                        )}
                    </div>
                </>
            )}

            <MobileDetailSheet
                open={!!detailGroup}
                onOpenChange={(o) => !o && setDetailGroup(null)}
                title="Group Details"
            >
                {detailGroup && (
                    <div className="space-y-5">
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary flex-shrink-0">
                                <Users className="w-6 h-6" />
                            </div>
                            <div className="min-w-0">
                                <div className="font-bold text-text text-lg break-words">{detailGroup.groupName || `Group ${detailGroup.groupCode}`}</div>
                                <div className="text-xs text-textSecondary mt-0.5">{detailGroup.groupCode}</div>
                            </div>
                        </div>

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Status</div>
                            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(detailGroup.status)} capitalize inline-block`}>
                                {detailGroup.status}
                            </span>
                        </div>

                        {typeof detailGroup.leaderId === 'object' && detailGroup.leaderId && (
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                    <Crown className="w-3 h-3" /> Leader
                                </div>
                                <div className="text-sm text-text break-words">{detailGroup.leaderId.name}</div>
                                <div className="text-xs text-textSecondary break-all mt-0.5">{detailGroup.leaderId.email}</div>
                            </div>
                        )}

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <Users className="w-3 h-3" /> Members ({detailGroup.members.length})
                            </div>
                            <div className="space-y-2">
                                {detailGroup.members.map((m, i) => (
                                    <div key={typeof m === 'object' ? m._id : i} className="flex items-center gap-2">
                                        <User className="w-3.5 h-3.5 text-textSecondary flex-shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-sm text-text break-words">{typeof m === 'object' ? (m.name || 'Unknown') : 'Unknown'}</div>
                                            {typeof m === 'object' && m.email && <div className="text-xs text-textSecondary break-all">{m.email}</div>}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </MobileDetailSheet>
        </div>
    );
};

export default GroupsModule;
