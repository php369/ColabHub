import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    MoreHorizontal,
    Search,
    Shield,
    User,
    Mail,
    CheckCircle2,
    Loader2,
    Trash2,
    Filter,
    ChevronRight,
    UserPlus,
    Plus,
    X
} from 'lucide-react';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
import { cn } from '@/lib/utils';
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
import { Input } from '@/components/ui/Input';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { MobileFilterSheet } from '@/components/ui/MobileFilterSheet';
import { StickyModuleHeader } from './StickyModuleHeader';
import { ModuleScrollTable } from './ModuleScrollTable';
import { MobileDetailSheet } from '@/components/ui/MobileDetailSheet';
import { useActiveInstitutes } from '@/hooks/useActiveInstitutes';
import { useActiveTracks } from '@/hooks/useActiveTracks';
import { useAuthStore } from '@/stores/authStore';

interface UserData {
    _id: string;
    name: string;
    email: string;
    role: string;
    isCoordinator?: boolean; // Added per user request
    googleId?: string;
    createdAt?: string;
}

interface UserManagementModuleProps {
    /** G10: Master Control's institute filter — undefined = every institute. */
    instituteId?: string;
    stickyOffset: number;
    /** G11: Institute Registry (view-only role's read-only mirror) — hides
     * Add User and every per-row mutation (Manage Role, Delete User). Copy
     * Email stays (client-side clipboard, not a server write). */
    readOnly?: boolean;
}

const UserManagementModule = ({ instituteId, stickyOffset, readOnly = false }: UserManagementModuleProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [selectedRole, setSelectedRole] = useState<string>('all');
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [currentUser, setCurrentUser] = useState<UserData | null>(null);
    const [newRole, setNewRole] = useState('');
    // MD14: dual-role toggle for the "Institute-admin" option above — never
    // touches base role, so it's tracked separately from newRole.
    const [grantCoordinator, setGrantCoordinator] = useState(false);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [userToDelete, setUserToDelete] = useState<string | null>(null);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [detailUser, setDetailUser] = useState<UserData | null>(null);
    const [isAddUserOpen, setIsAddUserOpen] = useState(false);
    // M3/MD13: when the *viewer* is an institute-admin (not the global admin), selecting
    // 'institute-admin' in the role dropdown below must go through the atomic transfer flow
    // (POST /admin/institute-admin/transfer), never a plain PATCH .../role — see
    // handleUpdateRole/handleConfirmTransfer. That only applies to a *different* target,
    // though — editing their own row (MD14's self coordinator-flag toggle) must not
    // misfire into a self-transfer attempt, so every check below also compares against
    // the viewer's own id.
    const viewer = useAuthStore((state) => state.user);
    const isInstituteAdminViewer = viewer?.role === 'institute-admin';
    const [isTransferConfirmOpen, setIsTransferConfirmOpen] = useState(false);

    // P9A.7: shared with MasterControlPage's stats and
    // ProjectRegistryModule's faculty-name enrichment — one fetch of the full
    // user list serves all three via the same cache key.
    const usersQuery = useApiQuery<{ users: UserData[] }>(
        queryKeys.admin.users(instituteId ? { instituteId } : undefined),
        () => apiClient.get('/users', instituteId ? { instituteId } : undefined),
        { staleTime: staleTimes.standard }
    );
    const users: UserData[] = Array.isArray(usersQuery.data?.users)
        ? usersQuery.data.users
        : Array.isArray(usersQuery.data)
            ? (usersQuery.data as any)
            : [];
    const loading = usersQuery.isLoading;

    const updateRoleMutation = useApiMutation<{ warning?: string }, { userId: string; role: string }>(
        ({ userId, role }) => apiClient.patch(`/admin/users/${userId}/role`, { role }),
        { invalidates: [queryKeys.admin.users()] }
    );

    // MD14: global-admin path for granting/revoking coordinator access on an
    // institute-admin, independent of the role dropdown above (which would
    // otherwise demote them to faculty — see PATCH .../role's 'coordinator'
    // pseudo-role).
    const coordinatorFlagMutation = useApiMutation<unknown, { userId: string; isCoordinator: boolean }>(
        ({ userId, isCoordinator }) => apiClient.patch(`/admin/users/${userId}/coordinator-flag`, { isCoordinator }),
        { invalidates: [queryKeys.admin.users()] }
    );

    // MD14: an institute-admin editing their *own* row uses this self-only
    // endpoint instead — the admin endpoint above is global-admin-only and
    // would 403 for them. Same checkbox in the same modal either way; only
    // which mutation fires depends on who's looking at whom.
    const selfCoordinatorFlagMutation = useApiMutation<unknown, boolean>(
        (isCoordinator) => apiClient.patch('/institutes/me/coordinator-flag', { isCoordinator }),
        { invalidates: [queryKeys.admin.users()] }
    );

    // M3/MD13: institute-admin's own atomic self-transfer — promotes the target, demotes the
    // acting institute-admin in one server-side operation. A hard `window.location.reload()` on
    // success (not a soft cache invalidation) is deliberate: the demoted actor's own session must
    // re-derive as faculty everywhere at once, not just wherever this query happens to refetch.
    const transferMutation = useApiMutation<unknown, string>(
        (targetUserId) => apiClient.post('/admin/institute-admin/transfer', { targetUserId }),
    );

    const isEditingSelf = !!currentUser && currentUser._id === viewer?.id;

    const handleUpdateRole = async () => {
        if (!currentUser || !newRole) return;
        // The institute-admin transfer flow only makes sense for a *different*
        // target — editing their own row never means "transfer to myself".
        if (isInstituteAdminViewer && newRole === 'institute-admin' && !isEditingSelf) {
            setIsEditModalOpen(false);
            setIsTransferConfirmOpen(true);
            return;
        }
        try {
            if (newRole !== currentUser.role) {
                const res = await updateRoleMutation.mutateAsync({ userId: currentUser._id, role: newRole });
                if (res?.warning) toast.warning(res.warning);
            }
            if (newRole === 'institute-admin' && grantCoordinator !== !!currentUser.isCoordinator) {
                if (isInstituteAdminViewer) {
                    // Only reachable when isEditingSelf (the checkbox below is hidden
                    // otherwise) — the self endpoint ignores any target id anyway.
                    // Hard reload on success (not a soft cache invalidation), same
                    // reasoning as the transfer flow below and the Sidebar's own
                    // coordinator-flag grant: a self role/flag change re-derives
                    // nav, dashboard, and capabilities from scratch, not piecemeal.
                    await selfCoordinatorFlagMutation.mutateAsync(grantCoordinator);
                    window.location.reload();
                    return;
                }
                await coordinatorFlagMutation.mutateAsync({ userId: currentUser._id, isCoordinator: grantCoordinator });
            }
            setIsEditModalOpen(false);
        } catch {
            // useApiMutation's own onError already toasts the server's message.
        }
    };

    const handleConfirmTransfer = async () => {
        if (!currentUser) return;
        try {
            await transferMutation.mutateAsync(currentUser._id);
            // Full reload, not a soft state update: the demoted actor's own session (this browser)
            // must immediately show faculty-only nav with zero lingering admin UI.
            window.location.reload();
        } catch {
            // Deliberately leaves the confirm dialog open on failure (spec: "change nothing
            // client-side" besides surfacing the error) — useApiMutation's onError already toasts
            // the specific server message.
        }
    };

    const deleteUserMutation = useApiMutation<unknown, string>(
        (userId) => apiClient.delete(`/admin/users/${userId}`),
        { invalidates: [queryKeys.admin.users()] }
    );

    const handleDeleteUserClick = (userId: string) => {
        setUserToDelete(userId);
        setIsDeleteDialogOpen(true);
    };

    const confirmDeleteUser = async () => {
        if (!userToDelete) return;
        try {
            await deleteUserMutation.mutateAsync(userToDelete);
            setIsDeleteDialogOpen(false);
            setUserToDelete(null);
        } catch (error: any) {
            toast.error(error.message || 'Failed to delete user.');
        }
    };

    const filteredUsers = users.filter(user => {
        const query = localSearch;
        const matchesSearch =
            user.name?.toLowerCase().includes(query.toLowerCase()) ||
            user.email.toLowerCase().includes(query.toLowerCase());

        let matchesRole = true;
        if (selectedRole === 'student') {
            matchesRole = user.role === 'student';
        } else if (selectedRole === 'coordinator') {
            matchesRole = user.role === 'faculty' && user.isCoordinator === true;
        } else if (selectedRole === 'faculty') {
            matchesRole = user.role === 'faculty' && !user.isCoordinator;
        } else if (selectedRole !== 'all') {
            matchesRole = user.role === selectedRole;
        }

        return matchesSearch && matchesRole;
    }).sort((a, b) => {
        const nameA = a.name || '';
        const nameB = b.name || '';
        
        if (!nameA && !nameB) return a.email.localeCompare(b.email);
        if (!nameA) return 1;
        if (!nameB) return -1;
        
        return nameA.localeCompare(nameB);
    });

    const getRoleColor = (user: UserData) => {
        // Coordinator logic: role='faculty' + isCoordinator=true
        if (user.role === 'faculty' && user.isCoordinator) {
            return 'bg-chart-4/10 text-chart-4 border-chart-4/20';
        }

        switch (user.role) {
            case 'admin': return 'bg-chart-5/10 text-chart-5 border-chart-5/20';
            case 'faculty': return 'bg-chart-2/10 text-chart-2 border-chart-2/20';
            // Student role (single role since P1; tracks come from enrollments)
            case 'student': return 'bg-chart-1/10 text-chart-1 border-chart-1/20';
            case 'view-only': return 'bg-chart-3/10 text-chart-3 border-chart-3/20';
            default: return 'bg-surfaceAlt text-textSecondary border-border';
        }
    };

    // Helper for proper casing
    const formatRole = (role: string) => {
        if (!role) return '';
        if (role === 'view-only') return 'View-only';
        return role.charAt(0).toUpperCase() + role.slice(1);
    }

    const getDisplayRole = (user: UserData) => {
        if (user.role === 'faculty' && user.isCoordinator) return 'Coordinator';
        // MD14: dual-role institute-admin — surfaced here so the table doesn't
        // silently hide a capability the checkbox above can grant.
        if (user.role === 'institute-admin' && user.isCoordinator) return 'Institute-admin + Coordinator';
        return formatRole(user.role);
    };

    const getDisplayName = (user: UserData) => {
        const base = user.name || 'Unknown User';
        return user._id === viewer?.id ? `${base} (You)` : base;
    };

    return (
        <div className="flex h-full min-h-0 flex-col">
            <StickyModuleHeader offset={stickyOffset}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2 flex-shrink-0">
                        <h2 className="text-xl font-bold text-text">System Users</h2>
                        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold">
                            {filteredUsers.length}
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative flex-1 min-w-0 xl:flex-initial">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                            <Input
                                placeholder="Filter list..."
                                value={localSearch}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLocalSearch(e.target.value)}
                                className="pl-9 w-full xl:w-64 h-10 bg-surface"
                            />
                        </div>
                        <Select value={selectedRole} onValueChange={setSelectedRole}>
                            <SelectTrigger className="hidden xl:flex w-[160px] h-10 bg-surface flex-shrink-0">
                                <div className="flex items-center gap-2">
                                    <Filter className="w-4 h-4 text-textSecondary" />
                                    <SelectValue placeholder="Role" />
                                </div>
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Roles</SelectItem>
                                <SelectItem value="student">Student</SelectItem>
                                <SelectItem value="faculty">Faculty</SelectItem>
                                <SelectItem value="coordinator">Coordinator</SelectItem>
                                <SelectItem value="admin">Admin</SelectItem>
                                <SelectItem value="view-only">View-only</SelectItem>
                                <SelectItem value="institute-admin">Institute-admin</SelectItem>
                            </SelectContent>
                        </Select>
                        <Button
                            variant="outline"
                            className="xl:hidden h-10 px-3 flex-shrink-0 relative"
                            onClick={() => setMobileFiltersOpen(true)}
                            aria-label="Open filters"
                        >
                            <Filter className="w-4 h-4" />
                            {selectedRole !== 'all' && (
                                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                                    1
                                </span>
                            )}
                        </Button>
                        {!readOnly && (
                            <Button variant="primary" className="h-10 px-3 sm:px-4 flex-shrink-0 gap-2" onClick={() => setIsAddUserOpen(true)}>
                                <UserPlus className="w-4 h-4" /> <span className="hidden sm:inline">Add User</span>
                            </Button>
                        )}
                    </div>
                </div>
            </StickyModuleHeader>

            <MobileFilterSheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
                title="Filter Users"
                onApply={() => setMobileFiltersOpen(false)}
                onClear={() => setSelectedRole('all')}
                categories={[
                    {
                        id: 'role',
                        label: 'Role',
                        type: 'radio',
                        value: selectedRole,
                        onChange: setSelectedRole,
                        options: [
                            { value: 'all', label: 'All Roles' },
                            { value: 'student', label: 'Student' },
                            { value: 'faculty', label: 'Faculty' },
                            { value: 'coordinator', label: 'Coordinator' },
                            { value: 'admin', label: 'Admin' },
                            { value: 'view-only', label: 'View-only' },
                            { value: 'institute-admin', label: 'Institute-admin' },
                        ],
                    },
                ]}
            />

            <ModuleScrollTable
                state={
                    loading ? 'loading'
                        : usersQuery.isError ? 'error'
                            : filteredUsers.length === 0 ? 'empty'
                                : 'ready'
                }
                emptyVariant={localSearch || selectedRole !== 'all' ? 'filtered-out' : 'empty'}
                emptyTitle="No users found"
                emptyDescription="No users match your current filters."
                onRetry={() => usersQuery.refetch()}
                header={(
                    <TableRow>
                        <TableHead className="w-[26%]">User</TableHead>
                        <TableHead className="w-[14%]">Role</TableHead>
                        <TableHead className="w-[24%]">Email</TableHead>
                        <TableHead className="w-[12%]">Verified</TableHead>
                        <TableHead className="w-[14%]">Joined</TableHead>
                        <TableHead className="w-[10%] text-right">Actions</TableHead>
                    </TableRow>
                )}
            >
                {filteredUsers.map((user) => (
                    <TableRow key={user._id} className="group hover:bg-surfaceAlt/50 transition-colors">
                        <TableCell>
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surfaceAlt text-base font-semibold text-textSecondary">
                                    {user.name?.charAt(0) || <User className="w-5 h-5" />}
                                </div>
                                <div className="font-bold text-text">{getDisplayName(user)}</div>
                            </div>
                        </TableCell>
                        <TableCell>
                            <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${getRoleColor(user)}`}>
                                {getDisplayRole(user)}
                            </span>
                        </TableCell>
                        <TableCell className="text-sm text-textSecondary">
                            {user.email}
                        </TableCell>
                        <TableCell>
                            <div className="flex w-fit items-center gap-1.5 text-xs font-medium text-success">
                                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                                Verified
                            </div>
                        </TableCell>
                        <TableCell className="text-sm text-textSecondary">
                            {user.name ? (
                                user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'
                            ) : (
                                <span className="text-warning italic text-xs">Yet to finish onboarding</span>
                            )}
                        </TableCell>
                        <TableCell className="text-right">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" className="h-8 w-8 p-0 text-textSecondary hover:text-text">
                                        <MoreHorizontal className="w-4 h-4" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                    {!readOnly && (
                                        <DropdownMenuItem onClick={() => { setCurrentUser(user); setNewRole(user.role); setGrantCoordinator(!!user.isCoordinator); setIsEditModalOpen(true); }}>
                                            <Shield className="mr-2 h-4 w-4" /> Manage Role
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem onClick={() => navigator.clipboard.writeText(user.email)}>
                                        <Mail className="mr-2 h-4 w-4" /> Copy Email
                                    </DropdownMenuItem>
                                    {!readOnly && (
                                        <>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem className="text-error focus:bg-error/10" onClick={() => handleDeleteUserClick(user._id)}>
                                                <Trash2 className="mr-2 h-4 w-4" /> Delete User
                                            </DropdownMenuItem>
                                        </>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </TableCell>
                    </TableRow>
                ))}
            </ModuleScrollTable>

            <div className="min-h-0 flex-1 space-y-3 overflow-auto md:hidden">
                {loading ? (
                    <div className="h-32 flex items-center justify-center gap-2 text-textSecondary">
                        <Loader2 className="w-5 h-5 animate-spin text-primary" /> Loading users...
                    </div>
                ) : usersQuery.isError ? (
                    <EmptyState variant="error" size="sm" title="Couldn't load users"
                        description="Something went wrong while fetching the user list."
                        action={<Button size="sm" onClick={() => usersQuery.refetch()}>Retry</Button>} />
                ) : filteredUsers.length === 0 ? (
                    <EmptyState variant={localSearch || selectedRole !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                        title="No users found" description="No users match your current filters." />
                ) : (
                    filteredUsers.map((user) => (
                        // Tapping the row opens the full-detail sheet (D9) — the "..."
                        // menu's actions live in that sheet's footer instead of being
                        // duplicated here, so there's one tap target per row, not two
                        // overlapping ones.
                        <button
                            key={user._id}
                            onClick={() => setDetailUser(user)}
                            className="w-full text-left rounded-xl border border-border bg-surface p-4 shadow-sm active:bg-surfaceAlt/50 transition-colors"
                        >
                            {/* Compact = identity only (D9) — role, verified status, and
                                onboarding date are all in the detail sheet; showing them
                                here too just made the row noisy for information already
                                one tap away. */}
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surfaceAlt text-base font-semibold text-textSecondary">
                                        {user.name?.charAt(0) || <User className="w-5 h-5" />}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-text truncate">{getDisplayName(user)}</div>
                                        <div className="text-xs text-textSecondary flex items-center gap-1.5 truncate">
                                            <Mail className="w-3 h-3 flex-shrink-0" /> <span className="truncate">{user.email}</span>
                                        </div>
                                    </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            </div>
                        </button>
                    ))
                )}
            </div>

            <MobileDetailSheet
                open={!!detailUser}
                onOpenChange={(o) => !o && setDetailUser(null)}
                title="User Details"
                footer={detailUser && (
                    <>
                        {!readOnly && (
                            <Button
                                variant="outline"
                                className="w-full justify-start gap-2 h-11"
                                onClick={() => { setCurrentUser(detailUser); setNewRole(detailUser.role); setIsEditModalOpen(true); setDetailUser(null); }}
                            >
                                <Shield className="w-4 h-4" /> Manage Role
                            </Button>
                        )}
                        <Button
                            variant="outline"
                            className="w-full justify-start gap-2 h-11"
                            onClick={() => navigator.clipboard.writeText(detailUser.email)}
                        >
                            <Mail className="w-4 h-4" /> Copy Email
                        </Button>
                        {!readOnly && (
                            <Button
                                variant="outline"
                                className="w-full justify-start gap-2 h-11 text-error border-error/30 hover:bg-error/10"
                                onClick={() => { handleDeleteUserClick(detailUser._id); setDetailUser(null); }}
                            >
                                <Trash2 className="w-4 h-4" /> Delete User
                            </Button>
                        )}
                    </>
                )}
            >
                {detailUser && (
                    <div className="space-y-5">
                        {/* Email moved to its own full-width row (D9 fix) — squeezed next
                            to a 64px avatar in the same line as the name, a long email
                            only had ~half the sheet's width to wrap into, reading cramped. */}
                        <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary font-bold text-xl flex-shrink-0">
                                {detailUser.name?.charAt(0) || <User className="w-7 h-7" />}
                            </div>
                            <div className="min-w-0 font-bold text-text text-lg break-words">{getDisplayName(detailUser)}</div>
                        </div>
                        <div className="rounded-xl border border-border p-3 flex items-center gap-2.5">
                            <Mail className="w-4 h-4 text-textSecondary flex-shrink-0" />
                            <span className="text-sm text-text break-all">{detailUser.email}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Role</div>
                                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${getRoleColor(detailUser)} capitalize shadow-sm inline-block`}>
                                    {getDisplayRole(detailUser)}
                                </span>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Email Status</div>
                                <div className="flex items-center gap-1.5 text-xs font-medium text-success bg-success/10 px-2 py-1 rounded-md border border-success/20 w-fit">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                                </div>
                            </div>
                        </div>

                        <div className="rounded-xl border border-border p-3">
                            <div className="text-[10px] font-bold text-textSecondary uppercase tracking-wider mb-1.5">Onboarding Date</div>
                            <div className="text-sm text-text">
                                {detailUser.name ? (
                                    detailUser.createdAt ? new Date(detailUser.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A'
                                ) : (
                                    <span className="text-warning italic">Yet to finish onboarding</span>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </MobileDetailSheet>

            {/* Delete Confirmation */}
            <ConfirmDialog
                open={isDeleteDialogOpen}
                onOpenChange={setIsDeleteDialogOpen}
                onConfirm={confirmDeleteUser}
                title="Confirm deletion"
                description="Are you sure you want to delete this user? This action is irreversible."
                confirmText="Delete user"
                destructive
            />

            {/* Edit Role Dialog */}
            <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit User Role</DialogTitle>
                        <DialogDescription>
                            Change access permissions for <span className="font-bold text-text">{currentUser?.name}</span>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-text">Role</label>
                            <Select value={newRole} onValueChange={setNewRole}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="student">Student</SelectItem>
                                    <SelectItem value="faculty">Faculty</SelectItem>
                                    <SelectItem value="coordinator">Coordinator</SelectItem>
                                    {/* M3/MD13: global admin only — institute-admin can't grant/revoke the
                                        platform-wide admin role via this route (server rejects it regardless). */}
                                    {!isInstituteAdminViewer && <SelectItem value="admin">Admin</SelectItem>}
                                    <SelectItem value="view-only">View-only</SelectItem>
                                    {/* M3/MD13: never offered for a student target — selecting it for anyone
                                        else routes through the atomic transfer confirmation below, not a
                                        plain role set. */}
                                    {currentUser?.role !== 'student' && (
                                        <SelectItem value="institute-admin">Institute-admin</SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                            {newRole === 'student' && (
                                <p className="text-xs text-textSecondary">
                                    Warning: Changing to 'student' will revoke all administrative privileges.
                                </p>
                            )}
                        </div>
                        {/* MD14: dual-role toggle — the global admin can grant/revoke it for
                            anyone; an institute-admin viewer only ever sees it on their own
                            row (there's no route for them to touch another institute-admin's
                            flag, and MD13 means there's normally no other institute-admin in
                            their own list anyway). Only meaningful while the base role
                            stays/becomes institute-admin. */}
                        {(!isInstituteAdminViewer || isEditingSelf) && newRole === 'institute-admin' && (
                            <div className="flex items-start gap-2.5 rounded-lg border border-border p-3">
                                <Checkbox
                                    checked={grantCoordinator}
                                    onCheckedChange={(v) => setGrantCoordinator(!!v)}
                                    className="mt-0.5"
                                />
                                <div className="space-y-0.5">
                                    <label className="text-sm font-medium text-text">
                                        {isEditingSelf ? 'Also become a Coordinator' : 'Also grant Coordinator access'}
                                    </label>
                                    <p className="text-xs text-textSecondary">
                                        {isEditingSelf
                                            ? 'Lets you switch to a Coordinator dashboard alongside your admin console.'
                                            : 'Lets this institute-admin switch to a Coordinator dashboard alongside their admin console.'}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
                        <Button
                            onClick={handleUpdateRole}
                            disabled={updateRoleMutation.isPending || coordinatorFlagMutation.isPending || selfCoordinatorFlagMutation.isPending}
                            className="bg-primary hover:bg-primary/90 text-primary-foreground"
                        >
                            {(updateRoleMutation.isPending || coordinatorFlagMutation.isPending || selfCoordinatorFlagMutation.isPending) ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                'Update Role'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* MD13 institute-admin transfer confirmation — deliberately not the generic
                ConfirmDialog (which closes unconditionally on confirm): a failed transfer must
                leave this open with the server's error visible, not silently close. Also
                deliberately not a generic "Are you sure?" — the acting institute-admin needs to
                understand this immediately demotes *them*, not just promotes the target. */}
            <Dialog open={isTransferConfirmOpen} onOpenChange={(open) => { if (!transferMutation.isPending) setIsTransferConfirmOpen(open); }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Transfer institute-admin</DialogTitle>
                        <DialogDescription>
                            You are transferring institute admin to <span className="font-bold text-text">{currentUser?.name}</span>.{' '}
                            <span className="font-bold text-text">You will immediately lose admin access and become faculty.</span>{' '}
                            This cannot be undone from your side.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsTransferConfirmOpen(false)} disabled={transferMutation.isPending}>Cancel</Button>
                        <Button variant="destructive" onClick={handleConfirmTransfer} disabled={transferMutation.isPending}>
                            {transferMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Transfer institute-admin'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add User(s) — G10/GD9: 1-5 at once, one institute/role/track per batch */}
            <AddUserDialog
                open={isAddUserOpen}
                onOpenChange={setIsAddUserOpen}
                defaultInstituteId={instituteId}
            />
        </div>
    );
};

interface AddUserResult {
    email: string;
    status: 'created' | 'updated' | 'failed';
    message: string;
}

function AddUserDialog({ open, onOpenChange, defaultInstituteId }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    defaultInstituteId?: string;
}) {
    // M3: an institute-admin has exactly one institute (defaultInstituteId, already their own —
    // MasterControlPage pins it) — GET /institutes/admin is admin-only, so skip the call entirely
    // rather than a wasted 403, same fix as MasterControlPage's own institute filter.
    const viewerRole = useAuthStore((state) => state.user?.role);
    const isInstituteAdminViewer = viewerRole === 'institute-admin';
    const { institutes } = useActiveInstitutes(!isInstituteAdminViewer);
    const [instituteId, setInstituteId] = useState('');
    const [role, setRole] = useState<'student' | 'faculty' | 'view-only'>('student');
    const [isCoordinator, setIsCoordinator] = useState(false);
    const [trackId, setTrackId] = useState('');
    const [emails, setEmails] = useState<string[]>(['']);
    const [results, setResults] = useState<AddUserResult[] | null>(null);

    const { tracks, loading: tracksLoading } = useActiveTracks(instituteId || undefined);

    // Fresh form every time the drawer opens, seeded from Master Control's
    // own institute filter if one is set (the common case: filtered to
    // institute A, adding more institute-A users).
    useEffect(() => {
        if (!open) return;
        setInstituteId(defaultInstituteId ?? '');
        setRole('student');
        setIsCoordinator(false);
        setTrackId('');
        setEmails(['']);
        setResults(null);
    }, [open, defaultInstituteId]);

    // A track only ever belongs to one institute — switching institute (or
    // away from 'student') invalidates whatever was picked.
    useEffect(() => {
        setTrackId('');
    }, [instituteId, role]);

    const addUsersMutation = useApiMutation<{ results: AddUserResult[] }, void>(
        () => apiClient.post('/admin/users/add', {
            instituteId,
            role,
            isCoordinator: role === 'faculty' ? isCoordinator : undefined,
            trackId: role === 'student' ? trackId : undefined,
            emails: emails.map((e) => e.trim()).filter(Boolean),
        }),
        {
            invalidates: [queryKeys.admin.users()],
            onSuccess: (data) => setResults(data?.results ?? []),
        }
    );

    const validEmails = emails.map((e) => e.trim()).filter(Boolean);
    const canSubmit = !!instituteId && validEmails.length > 0 && validEmails.length <= 5
        && (role !== 'student' || !!trackId) && !addUsersMutation.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Add users</DialogTitle>
                    <DialogDescription>Provision up to 5 users at once — one institute, role, and track (for students) per batch.</DialogDescription>
                </DialogHeader>

                {results ? (
                    <div className="space-y-2 py-2 max-h-80 overflow-y-auto">
                        {results.map((r, idx) => (
                            <div
                                key={`${r.email}-${idx}`}
                                className={cn(
                                    'flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm',
                                    r.status === 'failed' ? 'border-error/30 bg-error/5 text-error' : 'border-success/30 bg-success/5 text-success'
                                )}
                            >
                                <span className="font-medium truncate">{r.email}</span>
                                <span className="text-xs text-right">{r.message}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="space-y-4 py-2">
                        {/* M3: institute-admin has no picker — instituteId is already pinned to
                            their own institute (defaultInstituteId), nothing to choose. */}
                        {!isInstituteAdminViewer && (
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text">Institute</label>
                                <Select value={instituteId} onValueChange={setInstituteId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select institute" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {institutes.map((inst) => (
                                            <SelectItem key={inst._id} value={inst._id}>{inst.shortName || inst.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <div className="space-y-2">
                            <label className="text-sm font-medium text-text">Role</label>
                            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="student">Student</SelectItem>
                                    <SelectItem value="faculty">Faculty</SelectItem>
                                    <SelectItem value="view-only">View-only</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {role === 'faculty' && (
                            <label className="flex items-center gap-2.5 text-sm font-medium text-text cursor-pointer">
                                <Checkbox checked={isCoordinator} onCheckedChange={(v) => setIsCoordinator(!!v)} />
                                Coordinator
                            </label>
                        )}

                        {role === 'student' && (
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-text">Track</label>
                                <Select value={trackId} onValueChange={setTrackId} disabled={!instituteId || tracksLoading}>
                                    <SelectTrigger>
                                        <SelectValue placeholder={!instituteId ? 'Pick an institute first' : tracksLoading ? 'Loading tracks…' : 'Select track'} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {tracks.map((t) => (
                                            <SelectItem key={t.trackId} value={t.trackId}>{t.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {instituteId && !tracksLoading && tracks.length === 0 && (
                                    <p className="text-xs text-warning">No finalized tracks in this institute's active term.</p>
                                )}
                            </div>
                        )}

                        <div className="space-y-2">
                            <label className="text-sm font-medium text-text">Email{emails.length > 1 ? 's' : ''} ({validEmails.length}/5)</label>
                            <div className="space-y-2">
                                {emails.map((email, idx) => (
                                    <div key={idx} className="flex items-center gap-2">
                                        <Input
                                            type="email"
                                            value={email}
                                            placeholder="name@institute.edu"
                                            onChange={(e) => setEmails((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                                        />
                                        {emails.length > 1 && (
                                            <Button
                                                variant="ghost"
                                                className="h-9 w-9 p-0 flex-shrink-0"
                                                onClick={() => setEmails((prev) => prev.filter((_, i) => i !== idx))}
                                                aria-label="Remove email"
                                            >
                                                <X className="w-4 h-4" />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {emails.length < 5 && (
                                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEmails((prev) => [...prev, ''])}>
                                    <Plus className="w-3.5 h-3.5" /> Add another
                                </Button>
                            )}
                        </div>
                    </div>
                )}

                <DialogFooter>
                    {results ? (
                        <Button onClick={() => onOpenChange(false)}>Done</Button>
                    ) : (
                        <>
                            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                            <Button onClick={() => addUsersMutation.mutate()} disabled={!canSubmit}>
                                {addUsersMutation.isPending
                                    ? 'Adding…'
                                    : `Add ${validEmails.length || ''} user${validEmails.length === 1 ? '' : 's'}`}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default UserManagementModule;
