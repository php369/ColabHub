import { useMemo, useState } from 'react';
import {
    Search,
    Filter,
    ChevronRight,
    User,
    Users,
    Briefcase,
    CheckCircle2,
    XCircle,
    Clock,
    Send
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
    department?: string;
    title?: string;
    groupName?: string;
    groupCode?: string;
    status?: string;
}

interface Application {
    _id: string;
    studentId?: PopulatedRef | string;
    groupId?: PopulatedRef | string;
    projectId?: PopulatedRef | string;
    assignedProject?: PopulatedRef | string;
    department: string;
    stream: string;
    semester: number;
    cgpa?: number;
    specialization?: string;
    status: 'pending' | 'approved' | 'rejected' | 'released';
    submittedAt?: string;
    notes?: string;
    researchAreas?: string[];
}

interface ApplicationsModuleProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
}

function applicantLabel(app: Application): string {
    if (app.studentId && typeof app.studentId === 'object') return app.studentId.name || app.studentId.email || 'Unknown Student';
    if (app.groupId && typeof app.groupId === 'object') return app.groupId.groupName || `Group ${app.groupId.groupCode || ''}`.trim();
    return 'Unknown Applicant';
}

function projectLabel(app: Application): string {
    const assigned = typeof app.assignedProject === 'object' ? app.assignedProject?.title : undefined;
    const applied = typeof app.projectId === 'object' ? app.projectId?.title : undefined;
    return assigned || applied || 'Unassigned';
}

function getStatusColor(status: string) {
    switch (status) {
        case 'approved': return 'bg-success/10 text-success border-success/20';
        case 'released': return 'bg-info/10 text-info border-info/20';
        case 'rejected': return 'bg-error/10 text-error border-error/20';
        default: return 'bg-warning/10 text-warning border-warning/20';
    }
}

const ApplicationsModule = ({ instituteId, stickyOffset }: ApplicationsModuleProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [detailApp, setDetailApp] = useState<Application | null>(null);

    const applicationsQuery = useApiQuery<Application[]>(
        queryKeys.admin.applications(instituteId),
        () => apiClient.get('/applications', instituteId ? { instituteId } : undefined),
        { staleTime: staleTimes.standard }
    );
    const applications: Application[] = applicationsQuery.data ?? [];
    const loading = applicationsQuery.isLoading;

    const filteredApplications = useMemo(() => applications.filter((app) => {
        const query = localSearch.toLowerCase();
        const matchesSearch = !query
            || applicantLabel(app).toLowerCase().includes(query)
            || projectLabel(app).toLowerCase().includes(query)
            || app.department?.toLowerCase().includes(query);
        const matchesStatus = statusFilter === 'all' || app.status === statusFilter;
        return matchesSearch && matchesStatus;
    }), [applications, localSearch, statusFilter]);

    return (
        <div className="space-y-6">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <h2 className="text-xl font-bold text-text">Applications</h2>
                        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                            {filteredApplications.length}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Search applications..."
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
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="approved">Approved</SelectItem>
                                    <SelectItem value="rejected">Rejected</SelectItem>
                                    <SelectItem value="released">Released</SelectItem>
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
                </div>
            </StickyModuleHeader>

            <MobileFilterSheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
                title="Filter Applications"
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
                            { value: 'pending', label: 'Pending' },
                            { value: 'approved', label: 'Approved' },
                            { value: 'rejected', label: 'Rejected' },
                            { value: 'released', label: 'Released' },
                        ],
                    },
                ]}
            />

            <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                <Table>
                    <TableHeader className="bg-surfaceAlt/50">
                        <TableRow>
                            <TableHead className="w-[30%] pl-6">Applicant</TableHead>
                            <TableHead className="w-[30%]">Project</TableHead>
                            <TableHead className="w-[15%] text-center">Semester</TableHead>
                            <TableHead className="w-[15%] text-center">Status</TableHead>
                            <TableHead className="w-[10%] text-right pr-6">Submitted</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-48 text-center text-textSecondary">Loading applications...</TableCell>
                            </TableRow>
                        ) : applicationsQuery.isError ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant="error" size="sm" title="Couldn't load applications"
                                        description="Something went wrong while fetching applications."
                                        action={<Button size="sm" onClick={() => applicationsQuery.refetch()}>Retry</Button>} />
                                </TableCell>
                            </TableRow>
                        ) : filteredApplications.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant={localSearch || statusFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                                        title="No applications found" description="No applications match your current filters." />
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredApplications.map((app) => (
                                <TableRow key={app._id} className="group hover:bg-surfaceAlt/50 cursor-pointer" onClick={() => setDetailApp(app)}>
                                    <TableCell className="pl-6">
                                        <div className="flex items-center gap-2">
                                            {app.groupId && typeof app.groupId === 'object' ? <Users className="w-4 h-4 text-textSecondary flex-shrink-0" /> : <User className="w-4 h-4 text-textSecondary flex-shrink-0" />}
                                            <span className="font-bold text-text line-clamp-1">{applicantLabel(app)}</span>
                                        </div>
                                        <div className="text-xs text-textSecondary mt-0.5">{app.department}</div>
                                    </TableCell>
                                    <TableCell className="text-sm text-text"><span className="block line-clamp-1">{projectLabel(app)}</span></TableCell>
                                    <TableCell className="text-center text-sm text-textSecondary">Sem {app.semester}</TableCell>
                                    <TableCell className="text-center">
                                        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(app.status)} capitalize inline-flex items-center gap-1.5 w-fit`}>
                                            {app.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                                            {app.status === 'pending' && <Clock className="w-3 h-3" />}
                                            {app.status === 'rejected' && <XCircle className="w-3 h-3" />}
                                            {app.status === 'released' && <Send className="w-3 h-3" />}
                                            {app.status}
                                        </span>
                                    </TableCell>
                                    <TableCell className="text-right text-xs text-textSecondary pr-6">
                                        {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString() : '—'}
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>

            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="h-32 flex items-center justify-center text-textSecondary text-sm">Loading applications...</div>
                ) : applicationsQuery.isError ? (
                    <EmptyState variant="error" size="sm" title="Couldn't load applications"
                        description="Something went wrong while fetching applications."
                        action={<Button size="sm" onClick={() => applicationsQuery.refetch()}>Retry</Button>} />
                ) : filteredApplications.length === 0 ? (
                    <EmptyState variant={localSearch || statusFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                        title="No applications found" description="No applications match your current filters." />
                ) : (
                    filteredApplications.map((app) => (
                        <button
                            key={app._id}
                            onClick={() => setDetailApp(app)}
                            className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <div className="font-bold text-text line-clamp-1">{applicantLabel(app)}</div>
                                    <div className="text-xs text-textSecondary line-clamp-1 mt-0.5">{projectLabel(app)}</div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            </div>
                        </button>
                    ))
                )}
            </div>

            <MobileDetailSheet
                open={!!detailApp}
                onOpenChange={(o) => !o && setDetailApp(null)}
                title="Application Details"
            >
                {detailApp && (
                    <div className="space-y-5">
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary flex-shrink-0">
                                {detailApp.groupId && typeof detailApp.groupId === 'object' ? <Users className="w-6 h-6" /> : <User className="w-6 h-6" />}
                            </div>
                            <div className="min-w-0 font-bold text-text text-lg break-words">{applicantLabel(detailApp)}</div>
                        </div>

                        {typeof detailApp.studentId === 'object' && detailApp.studentId?.email && (
                            <div className="rounded-xl border border-border p-3 flex items-center gap-2.5">
                                <span className="text-sm text-text break-all">{detailApp.studentId.email}</span>
                            </div>
                        )}

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                                <Briefcase className="w-3 h-3" /> Project
                            </div>
                            <div className="text-sm text-text break-words">{projectLabel(detailApp)}</div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Status</div>
                                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(detailApp.status)} capitalize inline-block`}>
                                    {detailApp.status}
                                </span>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Submitted</div>
                                <div className="text-sm text-text">{detailApp.submittedAt ? new Date(detailApp.submittedAt).toLocaleDateString() : '—'}</div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Department / Stream</div>
                                <div className="text-sm text-text break-words">{detailApp.department} · {detailApp.stream}</div>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Semester / CGPA</div>
                                <div className="text-sm text-text">Sem {detailApp.semester}{detailApp.cgpa != null ? ` · ${detailApp.cgpa} CGPA` : ''}</div>
                            </div>
                        </div>

                        {detailApp.researchAreas && detailApp.researchAreas.length > 0 && (
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Research Areas</div>
                                <div className="flex flex-wrap gap-1.5">
                                    {detailApp.researchAreas.map((area) => (
                                        <Badge key={area} variant="outline" className="bg-surfaceAlt text-textSecondary border-border">{area}</Badge>
                                    ))}
                                </div>
                            </div>
                        )}

                        {detailApp.notes && (
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Notes</div>
                                <div className="text-sm text-text break-words">{detailApp.notes}</div>
                            </div>
                        )}
                    </div>
                )}
            </MobileDetailSheet>
        </div>
    );
};

export default ApplicationsModule;
