import { useState } from 'react';
import { toast } from 'sonner';
import {
    MoreHorizontal,
    Search,
    Shield,
    User,
    Mail,
    Check,
    Loader2,
    Trash2,
    Filter,
    UserPlus
} from 'lucide-react';
import AddUserDrawer from './AddUserDrawer';
import { apiClient } from '@/utils/api';
import { useApiQuery, useApiMutation } from '@/hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '@/lib/queryKeys';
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
    searchQuery: string;
}

const UserManagementModule = ({ searchQuery }: UserManagementModuleProps) => {
    const [localSearch, setLocalSearch] = useState('');
    const [selectedRole, setSelectedRole] = useState<string>('all');
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [currentUser, setCurrentUser] = useState<UserData | null>(null);
    const [newRole, setNewRole] = useState('');
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [userToDelete, setUserToDelete] = useState<string | null>(null);
    const [isAddDrawerOpen, setIsAddDrawerOpen] = useState(false);

    // P9A.7: shared with MasterControlPage's stats/global-search and
    // ProjectRegistryModule's faculty-name enrichment — one fetch of the full
    // user list serves all three via the same cache key.
    const usersQuery = useApiQuery<{ users: UserData[] }>(
        queryKeys.admin.users(),
        () => apiClient.get('/users'),
        { staleTime: staleTimes.standard }
    );
    const users: UserData[] = Array.isArray(usersQuery.data?.users)
        ? usersQuery.data.users
        : Array.isArray(usersQuery.data)
            ? (usersQuery.data as any)
            : [];
    const loading = usersQuery.isLoading;

    const updateRoleMutation = useApiMutation<unknown, { userId: string; role: string }>(
        ({ userId, role }) => apiClient.patch(`/admin/users/${userId}/role`, { role }),
        { invalidates: [queryKeys.admin.users()] }
    );

    const handleUpdateRole = async () => {
        if (!currentUser || !newRole) return;
        try {
            await updateRoleMutation.mutateAsync({ userId: currentUser._id, role: newRole });
            setIsEditModalOpen(false);
        } catch (error: any) {
            toast.error(error.message || 'Failed to update user role.');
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
        const query = searchQuery || localSearch;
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
        return formatRole(user.role);
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-text">System Users</h2>
                        <Badge variant="secondary" className="bg-surfaceAlt text-textSecondary">
                            {filteredUsers.length} Total
                        </Badge>
                    </div>
                    <Button
                        onClick={() => setIsAddDrawerOpen(true)}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold h-9 px-4 rounded-xl flex items-center gap-1.5 shadow-sm text-xs"
                    >
                        <UserPlus className="w-3.5 h-3.5" />
                        Add User
                    </Button>
                </div>

                <div className="flex items-center gap-3">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textSecondary" />
                        <Input
                            placeholder="Filter list..."
                            value={localSearch}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setLocalSearch(e.target.value)}
                            className="pl-9 w-64 h-10 bg-surface"
                        />
                    </div>
                    <Select value={selectedRole} onValueChange={setSelectedRole}>
                        <SelectTrigger className="w-[160px] h-10 bg-surface">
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
                        </SelectContent>
                    </Select>
                </div>
            </div>

            <div className="rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
                <Table>
                    <TableHeader className="bg-surfaceAlt/50">
                        <TableRow>
                            <TableHead className="w-[30%]">User Profile</TableHead>
                            <TableHead className="w-[20%] text-center">Role</TableHead>
                            <TableHead className="w-[20%] text-center">Email Status</TableHead>
                            <TableHead className="w-[15%] text-center">Onboarding Date</TableHead>
                            <TableHead className="w-[15%] text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-48 text-center">
                                    <div className="flex flex-col items-center gap-2 text-textSecondary">
                                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                                        <p>Loading users...</p>
                                    </div>
                                </TableCell>
                            </TableRow>
                        ) : usersQuery.isError ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant="error" size="sm" title="Couldn't load users"
                                        description="Something went wrong while fetching the user list."
                                        action={<Button size="sm" onClick={() => usersQuery.refetch()}>Retry</Button>} />
                                </TableCell>
                            </TableRow>
                        ) : filteredUsers.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5}>
                                    <EmptyState variant={searchQuery || localSearch || selectedRole !== 'all' ? 'filtered-out' : 'empty'} size="sm"
                                        title="No users found" description="No users match your current filters." />
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredUsers.map((user) => (
                                <TableRow key={user._id} className="group hover:bg-surfaceAlt/50 transition-colors">
                                    <TableCell>
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-surfaceAlt flex items-center justify-center text-textSecondary font-bold text-sm">
                                                {user.name?.charAt(0) || <User className="w-5 h-5" />}
                                            </div>
                                            <div>
                                                <div className="font-bold text-text">{user.name || 'Unknown User'}</div>
                                                <div className="text-xs text-textSecondary flex items-center gap-1.5">
                                                    <Mail className="w-3 h-3" /> {user.email}
                                                </div>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center">
                                        <div className="flex justify-center">
                                            <span className={`w-[140px] px-3 py-1.5 rounded-lg text-xs font-bold border ${getRoleColor(user)} capitalize shadow-sm inline-block text-center`}>
                                                {getDisplayRole(user)}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-center">
                                        <div className="flex justify-center">
                                            <div className="flex items-center gap-1.5 text-xs font-medium text-success bg-success/10 px-2 py-1 rounded-md w-fit border border-success/20">
                                                <Check className="w-3.5 h-3.5" /> Verified
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-textSecondary text-sm font-medium text-center">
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
                                                <DropdownMenuItem onClick={() => { setCurrentUser(user); setNewRole(user.role); setIsEditModalOpen(true); }}>
                                                    <Shield className="mr-2 h-4 w-4" /> Manage Role
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => navigator.clipboard.writeText(user.email)}>
                                                    <Mail className="mr-2 h-4 w-4" /> Copy Email
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem className="text-error focus:bg-error/10" onClick={() => handleDeleteUserClick(user._id)}>
                                                    <Trash2 className="mr-2 h-4 w-4" /> Delete User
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
                                    <SelectItem value="admin">Admin</SelectItem>
                                    <SelectItem value="view-only">View-only</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-textSecondary">
                                Warning: Changing to 'student' will revoke all administrative privileges.
                            </p>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
                        <Button onClick={handleUpdateRole} className="bg-primary hover:bg-primary/90 text-primary-foreground">
                            Update Role
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add User Drawer */}
            <AddUserDrawer
                open={isAddDrawerOpen}
                onClose={() => setIsAddDrawerOpen(false)}
                existingUsers={users.map(u => ({ email: u.email, role: u.role, isCoordinator: u.isCoordinator }))}
            />
        </div>
    );
};

export default UserManagementModule;
