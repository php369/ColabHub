import { useMemo, useState } from 'react';
import {
    MoreHorizontal,
    Search,
    Briefcase,
    Filter,
    CheckCircle2,
    XCircle,
    Clock,
    FileEdit,
    AlertTriangle,
    Eye,
    FileText,
    Calendar,
    User,
    ChevronRight
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { EmptyState } from '@/components/ui/EmptyState';
import {
    Dialog,
    DialogContent
} from '@/components/ui/dialog';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@/components/ui/table';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { MobileFilterSheet } from '@/components/ui/MobileFilterSheet';
import { StickyModuleHeader } from './StickyModuleHeader';
import { MobileDetailSheet } from '@/components/ui/MobileDetailSheet';
import { useIsMobile } from '@/hooks/useIsMobile';

interface ProjectTypeRef {
    _id: string;
    code: string;
    label: string;
}

interface Project {
    _id: string;
    title: string;
    description: string;
    department: string;
    status: 'draft' | 'pending' | 'published' | 'rejected' | 'archived';
    projectTypeId?: string | ProjectTypeRef;
    faculty: {
        name: string;
        email: string;
        _id: string;
    };
    facultyId?: string | {
        _id: string;
        name: string;
        email: string;
    };
    facultyName?: string;
    brief?: string;
    prerequisites?: string;
    createdAt: string;
}

function typeLabel(project: Project): string {
    const pt = project.projectTypeId;
    return typeof pt === 'object' && pt ? (pt.label || pt.code) : 'Unassigned';
}

interface ProjectRegistryProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
}

const ProjectRegistryModule = ({ instituteId, stickyOffset }: ProjectRegistryProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const activeFilterCount = (statusFilter !== 'all' ? 1 : 0) + (typeFilter !== 'all' ? 1 : 0);

    // Raw list, unenriched. (G10: dropped a /projects/public fallback here —
    // apiClient throws on any non-2xx response rather than returning
    // `success: false`, so that branch could never actually run, and it had
    // no instituteId filter to thread through anyway.)
    const projectsQuery = useApiQuery<Project[]>(
        queryKeys.admin.projects(instituteId ? { instituteId } : undefined),
        async () => {
            const res = await apiClient.get<{ projects: Project[] } | Project[]>('/projects', instituteId ? { instituteId } : undefined);
            const data = res.data as any;
            const list: Project[] = Array.isArray(data) ? data : (data?.projects ?? []);
            return { success: true, data: list };
        },
        { staleTime: staleTimes.standard }
    );

    // P9A.7: shared with UserManagementModule/MasterControlPage — the same
    // cache key means this only fires its own fetch when neither of those is
    // already mounted with fresh data.
    const usersQuery = useApiQuery<{ users: any[] }>(
        queryKeys.admin.users(instituteId ? { instituteId } : undefined),
        () => apiClient.get('/users', instituteId ? { instituteId } : undefined),
        { staleTime: staleTimes.standard }
    );

    const projects = useMemo(() => {
        const userList = Array.isArray(usersQuery.data?.users)
            ? usersQuery.data.users
            : Array.isArray(usersQuery.data)
                ? usersQuery.data
                : [];
        const userMap = new Map(userList.map((u: any) => [u._id, u.name]));

        const projectList: Project[] = Array.isArray(projectsQuery.data)
            ? projectsQuery.data
            : Array.isArray((projectsQuery.data as any)?.projects)
                ? (projectsQuery.data as any).projects
                : [];

        return projectList.map((p) => {
            let finalFacultyName = 'Unknown Faculty';
            if (typeof p.facultyId === 'object' && (p.facultyId as any)?.name) {
                finalFacultyName = (p.facultyId as any).name;
            } else if (p.facultyName) {
                finalFacultyName = p.facultyName.split('|')[0].trim();
            } else if (p.faculty?.name && p.faculty.name !== 'Unknown') {
                finalFacultyName = p.faculty.name;
            } else if (typeof p.facultyId === 'string' && userMap.has(p.facultyId)) {
                finalFacultyName = userMap.get(p.facultyId) || 'Unknown Faculty';
            }
            return { ...p, faculty: { ...p.faculty, name: finalFacultyName } };
        });
    }, [projectsQuery.data, usersQuery.data]);
    const loading = projectsQuery.isLoading;

    // Type options are derived from whatever project types actually appear in
    // the data (admin-configured TermTrack rows, P1) — never a hardcoded list.
    const typeOptions = useMemo(() => {
        const byCode = new Map<string, string>();
        projects.forEach(p => {
            const pt = p.projectTypeId;
            if (typeof pt === 'object' && pt) byCode.set(pt.code, pt.label || pt.code);
        });
        return Array.from(byCode.entries()).map(([code, label]) => ({ code, label }));
    }, [projects]);

    const filteredProjects = projects.filter(project => {
        const query = localSearch;
        const matchesSearch =
            project.title.toLowerCase().includes(query.toLowerCase()) ||
            project.faculty?.name?.toLowerCase().includes(query.toLowerCase());
        const matchesStatus = statusFilter === 'all' || project.status === statusFilter;
        const projectTypeCode = typeof project.projectTypeId === 'object' ? project.projectTypeId?.code : undefined;
        const matchesType = typeFilter === 'all' || projectTypeCode === typeFilter;

        return matchesSearch && matchesStatus && matchesType;
    });

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'published': return 'bg-success/10 text-success border-success/20';
            case 'pending': return 'bg-warning/10 text-warning border-warning/20';
            case 'draft': return 'bg-surfaceAlt text-textSecondary border-border';
            case 'rejected': return 'bg-error/10 text-error border-error/20';
            default: return 'bg-surfaceAlt text-textSecondary';
        }
    };

    const [selectedProject, setSelectedProject] = useState<Project | null>(null);
    const [isDetailsOpen, setIsDetailsOpen] = useState(false);
    const isMobile = useIsMobile();

    const detailBody = (project: Project) => (
        <>
            <div className="h-24 bg-primary relative">
                <div className="absolute -bottom-12 left-8 p-1.5 bg-surface rounded-2xl shadow-sm">
                    <div className="w-20 h-20 bg-surfaceAlt rounded-xl flex items-center justify-center">
                        <Briefcase className="w-10 h-10 text-textSecondary" />
                    </div>
                </div>
            </div>

            <div className="px-8 pt-16 pb-8">
                <div className="flex justify-between items-start mb-6">
                    <div className="min-w-0">
                        <h2 className="text-2xl font-black text-text leading-tight break-words">
                            {project.title}
                        </h2>
                        <p className="text-base font-medium text-textSecondary mt-1 flex items-center gap-2 flex-wrap">
                            <span>{project.department}</span>
                            <span className="w-1 h-1 bg-textSecondary/40 rounded-full" />
                            <span className="text-textSecondary break-all">Ref: {project._id}</span>
                        </p>
                    </div>
                    <Badge className="text-sm px-3 py-1 bg-chart-4/10 text-chart-4 hover:bg-chart-4/20 flex-shrink-0">
                        {typeLabel(project)}
                    </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    <div className="md:col-span-2 space-y-6">
                        <div className="space-y-3">
                            <h4 className="text-xs font-bold text-textSecondary uppercase tracking-widest flex items-center gap-2">
                                <FileText className="w-3 h-3" /> Description
                            </h4>
                            <div className="text-sm text-textSecondary leading-relaxed space-y-4">
                                <p>{project.brief || project.description || "No description provided."}</p>
                            </div>
                        </div>

                        {project.prerequisites && (
                            <div className="space-y-3">
                                <h4 className="text-xs font-bold text-textSecondary uppercase tracking-widest flex items-center gap-2">
                                    <Filter className="w-3 h-3" /> Prerequisites
                                </h4>
                                <div className="p-4 bg-surfaceAlt border border-border rounded-xl text-sm font-medium text-text">
                                    {project.prerequisites}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="space-y-6">
                        <div className="p-5 rounded-2xl border border-border bg-surface shadow-sm space-y-4">
                            <h4 className="text-xs font-bold text-textSecondary uppercase tracking-widest">Faculty Lead</h4>
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-chart-4/10 flex items-center justify-center text-chart-4 font-bold flex-shrink-0">
                                    {project.faculty?.name?.charAt(0)}
                                </div>
                                <div className="min-w-0">
                                    <div className="font-bold text-text text-sm break-words">{project.faculty?.name}</div>
                                    <div className="text-xs text-textSecondary break-all">{project.faculty?.email}</div>
                                </div>
                            </div>
                        </div>

                        <div className="p-5 rounded-2xl border border-border bg-surface shadow-sm space-y-4">
                            <h4 className="text-xs font-bold text-textSecondary uppercase tracking-widest">Status</h4>
                            <div className={`px-3 py-2 rounded-xl text-sm font-bold border ${getStatusColor(project.status)} capitalize flex items-center gap-2 justify-center`}>
                                {project.status}
                            </div>
                            <div className="pt-2 border-t border-border flex justify-between items-center text-xs text-textSecondary">
                                <span>Created</span>
                                <span>{new Date(project.createdAt).toLocaleDateString()}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );

    return (
        <div className="space-y-6">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <h2 className="text-xl font-bold text-text">Project Registry</h2>
                        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                            {filteredProjects.length}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Search projects..."
                                value={localSearch}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLocalSearch(e.target.value)}
                                className="pl-9 w-full xl:w-64 h-10 bg-surface"
                            />
                        </div>

                        {/* Type/Status collapse into a bottom-sheet below sm: (D9) — two
                            inline selects plus a fixed-width search box don't have room to
                            stay on one row on a phone without either shrinking to
                            unreadable widths or wrapping into a tall, disjointed stack. */}
                        <div className="hidden xl:flex items-center gap-3">
                            <Select value={typeFilter} onValueChange={setTypeFilter}>
                                <SelectTrigger className="w-[130px] h-10 bg-surface">
                                    <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Types</SelectItem>
                                    {typeOptions.map(t => (
                                        <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="w-[140px] h-10 bg-surface">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Status</SelectItem>
                                    <SelectItem value="published">Published</SelectItem>
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="draft">Draft</SelectItem>
                                    <SelectItem value="rejected">Rejected</SelectItem>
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
                title="Filter Projects"
                onApply={() => setMobileFiltersOpen(false)}
                onClear={() => { setTypeFilter('all'); setStatusFilter('all'); }}
                categories={[
                    {
                        id: 'type',
                        label: 'Type',
                        type: 'radio',
                        value: typeFilter,
                        onChange: setTypeFilter,
                        options: [{ value: 'all', label: 'All Types' }, ...typeOptions.map(t => ({ value: t.code, label: t.label }))],
                    },
                    {
                        id: 'status',
                        label: 'Status',
                        type: 'radio',
                        value: statusFilter,
                        onChange: setStatusFilter,
                        options: [
                            { value: 'all', label: 'All Status' },
                            { value: 'published', label: 'Published' },
                            { value: 'pending', label: 'Pending' },
                            { value: 'draft', label: 'Draft' },
                            { value: 'rejected', label: 'Rejected' },
                        ],
                    },
                ]}
            />

            {/* Table (md:+) vs. stacked cards (below md:) — D9: a 5-column table with
                badges/avatars/a dropdown menu doesn't work as a horizontal-scroll
                fallback either, it needs a genuinely different layout on a phone,
                not a shrunk one. */}
            <div className="hidden md:block rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                <Table>
                    {/* ... Header ... */}
                    <TableHeader className="bg-surfaceAlt/50">
                        <TableRow>
                            <TableHead className="w-[30%] pl-6">Project Details</TableHead>
                            <TableHead className="w-[10%] text-center">Type</TableHead>
                            <TableHead className="w-[30%] text-center">Faculty Lead</TableHead>
                            <TableHead className="w-[15%] text-center">Status</TableHead>
                            <TableHead className="w-[15%] text-center pr-6">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-48 text-center text-textSecondary">Loading projects...</TableCell>
                            </TableRow>
                        ) : projectsQuery.isError ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant="error" size="sm" title="Couldn't load projects"
                                        description="Something went wrong while fetching the project registry."
                                        action={<Button size="sm" onClick={() => projectsQuery.refetch()}>Retry</Button>} />
                                </TableCell>
                            </TableRow>
                        ) : filteredProjects.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant={localSearch || statusFilter !== 'all' || typeFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                                        title="No projects found" description="No projects match your current filters." />
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredProjects.map((project) => (
                                <TableRow key={project._id} className="group hover:bg-surfaceAlt/50">
                                    <TableCell className="pl-6">
                                        <div className="space-y-1">
                                            <div className="font-bold text-text line-clamp-1 text-base">{project.title}</div>
                                            <div className="text-xs text-textSecondary line-clamp-1">{project.department}</div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center">
                                        <div className="flex justify-center">
                                            <Badge variant="outline" className="font-bold tracking-wider border-0 bg-chart-4/10 text-chart-4">
                                                {typeLabel(project)}
                                            </Badge>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center">
                                        <div className="flex items-center justify-center gap-2">
                                            <div className="w-6 h-6 rounded-full bg-chart-4/10 flex items-center justify-center text-chart-4 text-[10px] font-bold ring-1 ring-chart-4/20">
                                                {project.faculty?.name?.charAt(0) || <User className="w-3 h-3" />}
                                            </div>
                                            <span className="text-sm font-medium text-text capitalize">
                                                {project.faculty?.name?.toLowerCase() || 'Unknown'}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center">
                                        <div className="flex justify-center gap-2 items-center">
                                            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getStatusColor(project.status)} capitalize flex items-center gap-1.5 w-fit shadow-sm`}>
                                                {project.status === 'published' && <CheckCircle2 className="w-3 h-3" />}
                                                {project.status === 'pending' && <Clock className="w-3 h-3" />}
                                                {project.status === 'rejected' && <XCircle className="w-3 h-3" />}
                                                {project.status}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center pr-6">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" className="h-8 w-8 p-0 text-textSecondary">
                                                    <MoreHorizontal className="w-4 h-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Admin Controls</DropdownMenuLabel>
                                                <DropdownMenuItem onClick={() => { setSelectedProject(project); setIsDetailsOpen(true); }}>
                                                    <Eye className="mr-2 h-4 w-4" /> View Details
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem className="text-error">
                                                    <XCircle className="mr-2 h-4 w-4" /> Delete Project
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>

            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="h-32 flex items-center justify-center text-textSecondary text-sm">Loading projects...</div>
                ) : projectsQuery.isError ? (
                    <EmptyState variant="error" size="sm" title="Couldn't load projects"
                        description="Something went wrong while fetching the project registry."
                        action={<Button size="sm" onClick={() => projectsQuery.refetch()}>Retry</Button>} />
                ) : filteredProjects.length === 0 ? (
                    <EmptyState variant={localSearch || statusFilter !== 'all' || typeFilter !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                        title="No projects found" description="No projects match your current filters." />
                ) : (
                    filteredProjects.map((project) => (
                        // Tapping the row opens the full-detail sheet (D9) — same
                        // selectedProject/isDetailsOpen state the desktop "View Details"
                        // dropdown item uses, just presented as a bottom sheet on mobile
                        // instead of the centered dialog (see useIsMobile switch below).
                        <button
                            key={project._id}
                            onClick={() => { setSelectedProject(project); setIsDetailsOpen(true); }}
                            className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                        >
                            {/* Compact = identity only (D9) — type/status/faculty lead are
                                all in the detail sheet, one tap away. */}
                            <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <div className="font-bold text-text line-clamp-1">{project.title}</div>
                                    <div className="text-xs text-textSecondary line-clamp-1 mt-0.5">{project.department}</div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            </div>
                        </button>
                    ))
                )}
            </div>

            {/* Same detail content, two shells (D9) — centered Dialog on desktop,
                bottom Sheet on mobile — instead of authoring the layout twice.
                Plain h2/p tags instead of DialogTitle/DialogDescription so the
                content is portable to MobileDetailSheet, which isn't a Dialog. */}
            {selectedProject && (isMobile ? (
                <MobileDetailSheet
                    open={isDetailsOpen}
                    onOpenChange={setIsDetailsOpen}
                    title="Project Details"
                >
                    {detailBody(selectedProject)}
                </MobileDetailSheet>
            ) : (
                <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
                    <DialogContent className="max-w-3xl p-0 overflow-hidden bg-surface rounded-3xl">
                        {detailBody(selectedProject)}
                    </DialogContent>
                </Dialog>
            ))}
        </div>
    );
};

export default ProjectRegistryModule;
