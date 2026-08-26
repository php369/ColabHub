import { useState, useMemo, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Plus, Calendar, ChevronDown, AlertTriangle, AlertCircle, Trash2, X } from 'lucide-react';

// Components
import { WindowsList } from './components/WindowManagement/WindowsList';
import { WindowCreationModal } from './components/WindowManagement/WindowCreationModal';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Button } from '../../../components/ui/Button';
import { formatDateForDisplay, formatToLocalDateTime } from './utils/dateTimeUtils';

// Hooks
import { useWindowManagement } from './hooks/useWindowManagement';
import { useWindowForm } from './hooks/useWindowForm';
import { useTermTracks } from './hooks/useTermTracks';
import { useControlPanelBase } from './useControlPanelBase';
import { useInstituteScope } from '../../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../../components/admin/InstituteSelect';

import { useNavigate } from 'react-router-dom';

// Types
import { Window } from './types';
import { PageHeader } from '../../../components/layout/PageHeader';
import { toastAfterClose } from '../../../hooks/ui/toastAfterClose';

export function ManageWindowsPage() {
    const navigate = useNavigate();
    const { basePath, rootLabel } = useControlPanelBase();
    // State
    const [showCreationDrawer, setShowCreationDrawer] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [windowToDelete, setWindowToDelete] = useState<Window | null>(null);
    const [editingWindow, setEditingWindow] = useState<Window | null>(null);
    const [showInactiveWindows, setShowInactiveWindows] = useState(false);
    const [formLoading, setFormLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [selectedWindowIds, setSelectedWindowIds] = useState<string[]>([]);
    const [windowToEnd, setWindowToEnd] = useState<Window | null>(null);
    const [windowToReopen, setWindowToReopen] = useState<Window | null>(null);
    const [reopenEndDate, setReopenEndDate] = useState('');
    const [actionLoading, setActionLoading] = useState(false);
    const [createMenuOpen, setCreateMenuOpen] = useState(false);
    const createMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!createMenuOpen) return;
        const onPointerDown = (event: MouseEvent) => {
            if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
                setCreateMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', onPointerDown);
        return () => document.removeEventListener('mousedown', onPointerDown);
    }, [createMenuOpen]);

    const { instituteId, isAdminScope, setInstituteId } = useInstituteScope();
    // Admin-only fetch (GET /institutes/admin) — same guard as every other
    // gated Control Panel surface.
    const { institutes } = useActiveInstitutes(isAdminScope);
    const switchInstituteAction = isAdminScope ? (
        <InstituteSelect institutes={institutes} value={instituteId} onChange={setInstituteId} className="w-[180px] h-9 bg-surface" />
    ) : null;

    // Hooks — P9A.1: both are cache-backed queries that fetch themselves; no
    // fetch-on-mount effect, so revisiting this tab renders instantly from cache.
    const {
        windows,
        windowsLoading,
        createWindow,
        deleteWindow,
        deleteMultipleWindows,
        endWindowNow,
        reopenWindow,
        prepareEditWindow
    } = useWindowManagement(instituteId);

    const { trackOptions, loading: tracksLoading } = useTermTracks(instituteId);

    const {
        windowForm,
        setWindowForm,
        resetForm,
        validateForm
    } = useWindowForm(windows);

    const selectedTrackComponents = useMemo(() => {
        const option = trackOptions.find(t => t.track._id === windowForm.trackId);
        return option?.track.dom.components ?? [];
    }, [trackOptions, windowForm.trackId]);

    const isBulkDelete = selectedWindowIds.length > 0;
    const deleteTrackOption = windowToDelete
        ? trackOptions.find(option => option.track._id === windowToDelete.trackId)
        : undefined;
    const deleteComponentName = windowToDelete?.componentKey
        ? deleteTrackOption?.track.dom.components.find(c => c.key === windowToDelete.componentKey)?.name
        : undefined;

    // Handlers
    const handleCreateWindow = async () => {
        if (!validateForm(selectedTrackComponents, editingWindow)) return;

        setFormLoading(true);
        const wasEditing = !!editingWindow;
        const success = await createWindow(windowForm, editingWindow);
        setFormLoading(false);

        if (success) {
            setShowCreationDrawer(false);
            setEditingWindow(null);
            resetForm();
            toastAfterClose(wasEditing ? 'Window updated' : 'Window created');
        }
    };

    const handleEditWindow = (window: Window) => {
        const editForm = prepareEditWindow(window);
        setWindowForm(editForm);
        setEditingWindow(window);
        setShowCreationDrawer(true);
    };

    const handleDeleteWindow = (window: Window) => {
        setWindowToDelete(window);
        setShowDeleteModal(true);
    };

    const confirmDeleteWindow = async () => {
        if (selectedWindowIds.length > 0) {
            setDeleteLoading(true);
            const success = await deleteMultipleWindows(selectedWindowIds);
            setDeleteLoading(false);

            if (success) {
                setShowDeleteModal(false);
                setSelectedWindowIds([]);
            }
            return;
        }

        if (!windowToDelete) return;

        setDeleteLoading(true);
        const success = await deleteWindow(windowToDelete._id);
        setDeleteLoading(false);

        if (success) {
            setShowDeleteModal(false);
            setWindowToDelete(null);
        }
    };

    const handleEndWindow = (window: Window) => {
        setWindowToEnd(window);
    };

    const confirmEndWindow = async () => {
        if (!windowToEnd) return;
        setActionLoading(true);
        const success = await endWindowNow(windowToEnd._id);
        setActionLoading(false);
        if (success) setWindowToEnd(null);
    };

    const handleReopenWindow = (window: Window) => {
        setWindowToReopen(window);
        // Default to a week from now — the coordinator adjusts before confirming.
        setReopenEndDate(formatToLocalDateTime(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
    };

    const confirmReopenWindow = async () => {
        if (!windowToReopen || !reopenEndDate) return;
        setActionLoading(true);
        const success = await reopenWindow(windowToReopen._id, new Date(reopenEndDate).toISOString());
        setActionLoading(false);
        if (success) setWindowToReopen(null);
    };

    const handleSelectWindow = (id: string, selected: boolean) => {
        setSelectedWindowIds(prev =>
            selected ? [...prev, id] : prev.filter(windowId => windowId !== id)
        );
    };

    const handleSelectAllInProject = (ids: string[], selected: boolean) => {
        setSelectedWindowIds(prev => {
            if (selected) {
                // Add only missing IDs
                const newIds = ids.filter(id => !prev.includes(id));
                return [...prev, ...newIds];
            } else {
                // Remove all IDs in this set
                return prev.filter(id => !ids.includes(id));
            }
        });
    };

    return (
        <>
            <PageHeader
                title="Manage windows"
                icon={<Calendar className="w-6 h-6" />}
                iconVariant="bare"
                breadcrumbItems={[
                    { label: 'Dashboard', path: '/dashboard' },
                    { label: rootLabel, path: basePath },
                    { label: 'Manage windows' },
                ]}
                // On mobile: a compact icon-only cluster inline with the title (same
                // convention used across D9). The desktop split-CTA + selection pill
                // don't have a natural collapse — a labeled "Create Window" button plus
                // a dropdown chevron plus a "N Selected / Delete All / Cancel" pill all
                // stacking below the title reads as clutter. `mobileAction` swaps to
                // either a compact selection bar (count badge + delete/cancel icons) or
                // a single "+" icon button opening the same two-option menu, both
                // options still reachable, no functionality lost.
                mobileAction={
                    selectedWindowIds.length > 0 ? (
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-info bg-info/10 border border-info/20 rounded-full px-2 py-1">
                                {selectedWindowIds.length}
                            </span>
                            <Button variant="error" size="icon" aria-label="Delete selected windows" onClick={() => setShowDeleteModal(true)}>
                                <Trash2 className="w-4 h-4" />
                            </Button>
                            <Button variant="outline" size="icon" aria-label="Cancel selection" onClick={() => setSelectedWindowIds([])}>
                                <X className="w-4 h-4" />
                            </Button>
                        </div>
                    ) : (
                        <div className="relative" ref={createMenuRef}>
                            <Button variant="primary" size="icon" aria-label="Create window" onClick={() => setCreateMenuOpen(o => !o)}>
                                <Plus className="w-4 h-4" />
                            </Button>
                            {createMenuOpen && (
                                <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-md border border-border bg-surface py-1 shadow-lg">
                                    <button
                                        type="button"
                                        onClick={() => { setCreateMenuOpen(false); navigate('../individual'); }}
                                        className="w-full px-3 py-2 text-left text-sm text-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                                    >
                                        Create window
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => { setCreateMenuOpen(false); navigate('../wizard'); }}
                                        className="w-full px-3 py-2 text-left text-sm text-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                                    >
                                        Create semester plan
                                    </button>
                                </div>
                            )}
                        </div>
                    )
                }
                actions={
                    <div className="hidden md:flex items-center gap-3">
                        {/* Selection Actions */}
                        {selectedWindowIds.length > 0 && (
                            <motion.div
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                className="flex items-center gap-2 bg-info/10 border border-info/20 px-3 py-1.5 rounded-lg mr-2"
                            >
                                <span className="text-sm font-semibold text-info">
                                    {selectedWindowIds.length} Selected
                                </span>
                                <div className="h-4 w-px bg-info/20 mx-1" />
                                <button
                                    onClick={() => setShowDeleteModal(true)}
                                    className="text-sm font-bold text-error hover:text-error/80 transition-colors"
                                >
                                    Delete All
                                </button>
                                <button
                                    onClick={() => setSelectedWindowIds([])}
                                    className="text-sm font-medium text-textSecondary hover:text-text transition-colors"
                                >
                                    Cancel
                                </button>
                            </motion.div>
                        )}

                        {switchInstituteAction}

                        {/* Split CTA — main button navigates; chevron toggles menu only */}
                        <div className="relative flex items-stretch rounded-lg shadow-sm" ref={createMenuRef}>
                            <button
                                type="button"
                                onClick={() => navigate('../individual')}
                                className="flex items-center gap-2 rounded-l-lg border-r border-white/20 bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90"
                            >
                                <Plus className="h-4 w-4" />
                                Create window
                            </button>
                            <button
                                type="button"
                                aria-expanded={createMenuOpen}
                                aria-haspopup="menu"
                                onClick={() => setCreateMenuOpen(o => !o)}
                                className="flex items-center justify-center rounded-r-lg bg-primary px-2 py-2 text-white transition-colors hover:bg-primary/90 focus:outline-none"
                            >
                                <ChevronDown className="h-4 w-4" />
                            </button>
                            {createMenuOpen && (
                                <div className="absolute right-0 top-full z-50 mt-1 w-48 rounded-md border border-border bg-surface py-1 shadow-lg">
                                    <button
                                        type="button"
                                        onClick={() => { setCreateMenuOpen(false); navigate('../wizard'); }}
                                        className="w-full px-3 py-2 text-left text-sm text-text transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                                    >
                                        Create semester plan
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                }
            />

            <div className="lg:px-6 lg:pb-6">
                <div className="max-w-6xl mx-auto">
            {/* Windows List */}
            <WindowsList
                windows={windows}
                trackOptions={trackOptions}
                windowsLoading={windowsLoading || tracksLoading}
                showInactiveWindows={showInactiveWindows}
                onShowInactiveToggle={setShowInactiveWindows}
                onEditWindow={handleEditWindow}
                onDeleteWindow={handleDeleteWindow}
                onEndWindow={handleEndWindow}
                onReopenWindow={handleReopenWindow}
                onCreateWindow={() => navigate('../individual')}
                selectedIds={selectedWindowIds}
                onSelectChange={handleSelectWindow}
                onSelectAll={handleSelectAllInProject}
            />
                </div>
            </div>

            {/* Modal for Creation/Editing */}
            <WindowCreationModal
                isOpen={showCreationDrawer}
                onClose={() => {
                    setShowCreationDrawer(false);
                    setEditingWindow(null);
                    resetForm();
                }}
                windowForm={windowForm}
                setWindowForm={setWindowForm}
                editingWindow={editingWindow}
                trackOptions={trackOptions}
                onSubmit={handleCreateWindow}
                loading={formLoading}
                onReset={resetForm}
            />

            {/* Delete Confirmation */}
            <ConfirmDialog
                open={showDeleteModal}
                onOpenChange={(open) => {
                    if (deleteLoading) return;
                    setShowDeleteModal(open);
                    if (!open) setWindowToDelete(null);
                }}
                onConfirm={confirmDeleteWindow}
                title={isBulkDelete ? `Delete ${selectedWindowIds.length} Windows` : 'Delete Window'}
                confirmText={isBulkDelete ? `Delete ${selectedWindowIds.length} Windows` : 'Delete Window'}
                destructive
                description={
                    <div className="space-y-3 text-left">
                        <p>
                            This action cannot be undone. This will permanently delete the window
                            configuration{isBulkDelete ? 's' : ''} from the database.
                        </p>
                        <div className="bg-warning/10 border border-warning/20 rounded-lg p-3 flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                            <p className="text-xs text-warning leading-relaxed">
                                Deleting {isBulkDelete ? 'these windows' : 'this window'} may{' '}
                                <strong>break the sequential workflow</strong> for associated projects.
                                Future windows depending on {isBulkDelete ? 'these phases' : 'this phase'} might
                                become inconsistent or unreachable.
                            </p>
                        </div>
                        {windowToDelete && !isBulkDelete && (
                            <div className="rounded-lg border bg-muted/40 p-3 space-y-2 text-xs">
                                <div className="flex items-center justify-between border-b pb-2">
                                    <span className="text-sm font-medium text-foreground">
                                        {windowToDelete.windowType.charAt(0).toUpperCase() + windowToDelete.windowType.slice(1)}
                                        {deleteComponentName && (
                                            <span className="text-muted-foreground ml-1">({deleteComponentName})</span>
                                        )}
                                    </span>
                                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                                        {deleteTrackOption?.projectType.label ?? 'Unknown'}
                                    </span>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <span className="text-muted-foreground block mb-0.5">Start Date</span>
                                        <span className="font-mono text-foreground">{formatDateForDisplay(windowToDelete.startDate)}</span>
                                    </div>
                                    <div className="text-right">
                                        <span className="text-muted-foreground block mb-0.5">End Date</span>
                                        <span className="font-mono text-foreground">{formatDateForDisplay(windowToDelete.endDate)}</span>
                                    </div>
                                </div>
                            </div>
                        )}
                        {isBulkDelete && (
                            <div className="rounded-lg border border-info/20 bg-info/10 p-3 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 text-info shrink-0" />
                                <p className="text-sm text-info">
                                    You are about to delete <strong>{selectedWindowIds.length}</strong> assessment
                                    windows across different project types.
                                </p>
                            </div>
                        )}
                    </div>
                }
            />

            {/* End now — closes an open window at this moment so another can open. */}
            <ConfirmDialog
                open={!!windowToEnd}
                onOpenChange={(open) => {
                    if (actionLoading) return;
                    if (!open) setWindowToEnd(null);
                }}
                onConfirm={confirmEndWindow}
                title="End this window now?"
                confirmText="End window"
                description={
                    <div className="space-y-3 text-left">
                        <p>
                            This closes the window immediately, at the current time, instead of waiting
                            for its scheduled end. Anything it gates stops being available right away.
                        </p>
                        {windowToEnd && (
                            <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                                <div className="text-sm font-medium text-foreground capitalize">
                                    {windowToEnd.windowType.replace('_', ' ')}
                                </div>
                                <div className="text-muted-foreground">
                                    Was scheduled to end {formatDateForDisplay(windowToEnd.endDate)}
                                </div>
                            </div>
                        )}
                        <p className="text-xs text-textSecondary">
                            You can reopen it later — the run it just finished is kept on record.
                        </p>
                    </div>
                }
            />

            {/* Reopen — starts a fresh run on a closed window. */}
            <ConfirmDialog
                open={!!windowToReopen}
                onOpenChange={(open) => {
                    if (actionLoading) return;
                    if (!open) setWindowToReopen(null);
                }}
                onConfirm={confirmReopenWindow}
                title="Reopen this window?"
                confirmText="Reopen window"
                description={
                    <div className="space-y-3 text-left">
                        <p>
                            The window reopens now and runs until the time you choose. Its previous run
                            is kept on record rather than overwritten.
                        </p>
                        {windowToReopen && (
                            <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                                <div className="text-sm font-medium text-foreground capitalize">
                                    {windowToReopen.windowType.replace('_', ' ')}
                                </div>
                                <div className="text-muted-foreground">
                                    Previous run ended {formatDateForDisplay(windowToReopen.endDate)}
                                </div>
                            </div>
                        )}
                        <label className="block space-y-1">
                            <span className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                                New end date
                            </span>
                            <input
                                type="datetime-local"
                                value={reopenEndDate}
                                onChange={(e) => setReopenEndDate(e.target.value)}
                                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
                            />
                        </label>
                        <p className="text-xs text-textSecondary">
                            Only one window can be open per track — end the current one first if this is refused.
                        </p>
                    </div>
                }
            />
        </>
    );
}
