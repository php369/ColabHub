import { useMemo, useState } from 'react';
import {
    Search,
    Filter,
    ChevronRight,
    User,
    Users,
    Briefcase,
    Calendar,
    Clock,
    Video,
    MapPin,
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
    TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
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

interface PopulatedRef {
    _id: string;
    name?: string;
    email?: string;
    studentId?: string;
    title?: string;
    groupName?: string;
    groupCode?: string;
}

interface Meeting {
    _id: string;
    type: 'supervisor' | 'internal';
    facultyId?: PopulatedRef | string;
    studentId?: PopulatedRef | string;
    groupId?: PopulatedRef | string;
    projectId?: PopulatedRef | string;
    mode: 'online' | 'in-person';
    meetingDate: string;
    durationMinutes?: number;
    location?: string;
    meetUrl?: string;
    purpose?: string;
    status: 'scheduled' | 'ended' | 'mom-submitted' | 'approved' | 'rejected' | 'cancelled';
}

interface MeetingsModuleProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
}

function participantLabel(m: Meeting): string {
    if (m.groupId && typeof m.groupId === 'object') return m.groupId.groupName || `Group ${m.groupId.groupCode || ''}`.trim();
    if (m.studentId && typeof m.studentId === 'object') return m.studentId.name || m.studentId.email || 'Unknown Student';
    return 'Unknown Participant';
}

function facultyLabel(m: Meeting): string {
    if (m.facultyId && typeof m.facultyId === 'object') return m.facultyId.name || m.facultyId.email || 'Unknown Faculty';
    return 'Internal (student-only)';
}

function projectLabel(m: Meeting): string {
    return (typeof m.projectId === 'object' ? m.projectId?.title : undefined) || 'Unassigned';
}

function getStatusColor(status: string) {
    switch (status) {
        case 'approved': return 'bg-success/10 text-success border-success/20';
        case 'ended':
        case 'mom-submitted': return 'bg-info/10 text-info border-info/20';
        case 'rejected':
        case 'cancelled': return 'bg-error/10 text-error border-error/20';
        default: return 'bg-warning/10 text-warning border-warning/20';
    }
}

const MeetingsModule = ({ instituteId, stickyOffset }: MeetingsModuleProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [detailMeeting, setDetailMeeting] = useState<Meeting | null>(null);

    const meetingsQuery = useApiQuery<Meeting[]>(
        queryKeys.admin.meetings(instituteId),
        () => apiClient.get('/meetings/admin', instituteId ? { instituteId } : undefined),
        { staleTime: staleTimes.standard }
    );
    const meetings: Meeting[] = meetingsQuery.data ?? [];
    const loading = meetingsQuery.isLoading;

    const filteredMeetings = useMemo(() => meetings.filter((m) => {
        const query = localSearch.toLowerCase();
        const matchesSearch = !query
            || participantLabel(m).toLowerCase().includes(query)
            || facultyLabel(m).toLowerCase().includes(query)
            || projectLabel(m).toLowerCase().includes(query);
        const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
        const matchesType = typeFilter === 'all' || m.type === typeFilter;
        return matchesSearch && matchesStatus && matchesType;
    }), [meetings, localSearch, statusFilter, typeFilter]);

    const activeFilterCount = (statusFilter !== 'all' ? 1 : 0) + (typeFilter !== 'all' ? 1 : 0);

    return (
        <div className="space-y-6">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <h2 className="text-xl font-bold text-text">Meetings</h2>
                        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                            {filteredMeetings.length}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Search meetings..."
                                value={localSearch}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLocalSearch(e.target.value)}
                                className="pl-9 w-full xl:w-64 h-10 bg-surface"
                            />
                        </div>

                        <div className="hidden xl:flex items-center gap-3">
                            <Select value={typeFilter} onValueChange={setTypeFilter}>
                                <SelectTrigger className="w-[140px] h-10 bg-surface">
                                    <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Types</SelectItem>
                                    <SelectItem value="supervisor">Supervisor</SelectItem>
                                    <SelectItem value="internal">Internal</SelectItem>
                                </SelectContent>
                            </Select>
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-[160px] h-10 bg-surface">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Status</SelectItem>
                                    <SelectItem value="scheduled">Scheduled</SelectItem>
                                    <SelectItem value="ended">Ended</SelectItem>
                                    <SelectItem value="mom-submitted">MoM Submitted</SelectItem>
                                    <SelectItem value="approved">Approved</SelectItem>
                                    <SelectItem value="rejected">Rejected</SelectItem>
                                    <SelectItem value="cancelled">Cancelled</SelectItem>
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
                            {activeFilterCount > 0 && (
                                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                                    {activeFilterCount}
                                </span>
                            )}
                        </Button>
                    </div>
                </div>
            </StickyModuleHeader>

            <MobileFilterSheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
                title="Filter Meetings"
                onApply={() => setMobileFiltersOpen(false)}
                onClear={() => { setStatusFilter('all'); setTypeFilter('all'); }}
                categories={[
                    {
                        id: 'type',
                        label: 'Type',
                        type: 'radio',
                        value: typeFilter,
                        onChange: setTypeFilter,
                        options: [
                            { value: 'all', label: 'All Types' },
                            { value: 'supervisor', label: 'Supervisor' },
                            { value: 'internal', label: 'Internal' },
                        ],
                    },
                    {
                        id: 'status',
                        label: 'Status',
                        type: 'radio',
                        value: statusFilter,
                        onChange: setStatusFilter,
                        options: [
                            { value: 'all', label: 'All Status' },
                            { value: 'scheduled', label: 'Scheduled' },
                            { value: 'ended', label: 'Ended' },
                            { value: 'mom-submitted', label: 'MoM Submitted' },
                            { value: 'approved', label: 'Approved' },
                            { value: 'rejected', label: 'Rejected' },
                            { value: 'cancelled', label: 'Cancelled' },
                        ],
                    },
                ]}
            />

            <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                <Table>
                    <TableHeader className="bg-surfaceAlt/50">
                        <TableRow>
                            <TableHead className="w-[25%] pl-6">Participant</TableHead>
                            <TableHead className="w-[20%]">Faculty</TableHead>
                            <TableHead className="w-[20%]">Project</TableHead>
                            <TableHead className="w-[15%]">Date</TableHead>
                            <TableHead className="w-[20%] text-center pr-6">Status</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-48 text-center text-textSecondary">Loading meetings...</TableCell>
                            </TableRow>
                        ) : meetingsQuery.isError ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant="error" size="sm" title="Couldn't load meetings"
                                        description="Something went wrong while fetching meetings."
                                        action={<Button size="sm" onClick={() => meetingsQuery.refetch()}>Retry</Button>} />
                                </TableCell>
                            </TableRow>
                        ) : filteredMeetings.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant={localSearch || activeFilterCount > 0 ? 'filtered-out' : 'empty'} size="sm"
                                        title="No meetings found" description="No meetings match your current filters." />
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredMeetings.map((m) => (
                                <TableRow key={m._id} className="group hover:bg-surfaceAlt/50 cursor-pointer" onClick={() => setDetailMeeting(m)}>
                                    <TableCell className="py-3 pl-6">
                                        <div className="flex items-center gap-2">
                                            {m.groupId && typeof m.groupId === 'object' ? <Users className="w-4 h-4 text-textSecondary flex-shrink-0" /> : <User className="w-4 h-4 text-textSecondary flex-shrink-0" />}
                                            <span className="font-bold text-text line-clamp-1">{participantLabel(m)}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="py-3 text-sm text-text"><span className="block line-clamp-1">{facultyLabel(m)}</span></TableCell>
                                    <TableCell className="py-3 text-sm text-text"><span className="block line-clamp-1">{projectLabel(m)}</span></TableCell>
                                    <TableCell className="py-3 text-xs text-textSecondary">
                                        {m.meetingDate ? new Date(m.meetingDate).toLocaleDateString() : '—'}
                                    </TableCell>
                                    <TableCell className="py-3 text-center pr-6">
                                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(m.status)} capitalize inline-flex items-center w-fit`}>
                                            {m.status}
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
                    <div className="h-32 flex items-center justify-center text-textSecondary text-sm">Loading meetings...</div>
                ) : meetingsQuery.isError ? (
                    <EmptyState variant="error" size="sm" title="Couldn't load meetings"
                        description="Something went wrong while fetching meetings."
                        action={<Button size="sm" onClick={() => meetingsQuery.refetch()}>Retry</Button>} />
                ) : filteredMeetings.length === 0 ? (
                    <EmptyState variant={localSearch || activeFilterCount > 0 ? 'filtered-out' : 'empty'} size="sm"
                        title="No meetings found" description="No meetings match your current filters." />
                ) : (
                    filteredMeetings.map((m) => (
                        <button
                            key={m._id}
                            onClick={() => setDetailMeeting(m)}
                            className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <div className="font-bold text-text line-clamp-1">{participantLabel(m)}</div>
                                    <div className="text-xs text-textSecondary line-clamp-1 mt-0.5">
                                        {m.meetingDate ? new Date(m.meetingDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—'}
                                    </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            </div>
                        </button>
                    ))
                )}
            </div>

            <MobileDetailSheet
                open={!!detailMeeting}
                onOpenChange={(o) => !o && setDetailMeeting(null)}
                title="Meeting Details"
            >
                {detailMeeting && (
                    <div className="space-y-5">
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary flex-shrink-0">
                                {detailMeeting.groupId && typeof detailMeeting.groupId === 'object' ? <Users className="w-6 h-6" /> : <User className="w-6 h-6" />}
                            </div>
                            <div className="min-w-0 font-bold text-text text-lg break-words">{participantLabel(detailMeeting)}</div>
                        </div>

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                <User className="w-3 h-3" /> Faculty
                            </div>
                            <div className="text-sm text-text break-words">{facultyLabel(detailMeeting)}</div>
                        </div>

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                <Briefcase className="w-3 h-3" /> Project
                            </div>
                            <div className="text-sm text-text break-words">{projectLabel(detailMeeting)}</div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                    <Calendar className="w-3 h-3" /> Date
                                </div>
                                <div className="text-sm text-text">{detailMeeting.meetingDate ? new Date(detailMeeting.meetingDate).toLocaleString() : '—'}</div>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                    <Clock className="w-3 h-3" /> Duration
                                </div>
                                <div className="text-sm text-text">{detailMeeting.durationMinutes ? `${detailMeeting.durationMinutes} min` : '—'}</div>
                            </div>
                        </div>

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                {detailMeeting.mode === 'online' ? <Video className="w-3 h-3" /> : <MapPin className="w-3 h-3" />} {detailMeeting.mode === 'online' ? 'Meeting Link' : 'Location'}
                            </div>
                            <div className="text-sm text-text break-words">
                                {detailMeeting.mode === 'online' ? (detailMeeting.meetUrl || '—') : (detailMeeting.location || '—')}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Type</div>
                                <div className="text-sm text-text capitalize">{detailMeeting.type}</div>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Status</div>
                                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(detailMeeting.status)} capitalize inline-block`}>
                                    {detailMeeting.status}
                                </span>
                            </div>
                        </div>

                        {detailMeeting.purpose && (
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Purpose</div>
                                <div className="text-sm text-text break-words">{detailMeeting.purpose}</div>
                            </div>
                        )}
                    </div>
                )}
            </MobileDetailSheet>
        </div>
    );
};

export default MeetingsModule;
