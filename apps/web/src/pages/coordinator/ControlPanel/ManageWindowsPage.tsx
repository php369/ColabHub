import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Plus, Calendar, ChevronDown } from 'lucide-react';

// Components
import { WindowsList } from './components/WindowManagement/WindowsList';
import { WindowCreationModal } from './components/WindowManagement/WindowCreationModal';
import { DeleteConfirmationModal } from './components/Modals/DeleteConfirmationModal';

// Hooks
import { useWindowManagement } from './hooks/useWindowManagement';
import { useWindowForm } from './hooks/useWindowForm';
import { useTermTracks } from './hooks/useTermTracks';

import { useNavigate } from 'react-router-dom';

// Types
import { Window } from './types';

export function ManageWindowsPage() {
    const navigate = useNavigate();
    // State
    const [showCreationDrawer, setShowCreationDrawer] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [windowToDelete, setWindowToDelete] = useState<Window | null>(null);
    const [editingWindow, setEditingWindow] = useState<Window | null>(null);
    const [showInactiveWindows, setShowInactiveWindows] = useState(false);
    const [formLoading, setFormLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [selectedWindowIds, setSelectedWindowIds] = useState<string[]>([]);
    const [isInitialLoad, setIsInitialLoad] = useState(true);

    // Hooks
    const {
        windows,
        windowsLoading,
        fetchWindows,
        createWindow,
        deleteWindow,
        deleteMultipleWindows,
        prepareEditWindow
    } = useWindowManagement();

    const { trackOptions, fetchActiveTermTracks } = useTermTracks();

    const {
        windowForm,
        setWindowForm,
        resetForm,
        validateForm
    } = useWindowForm(windows);

    // Load initial data
    useEffect(() => {
        const load = async () => {
            await Promise.all([fetchWindows(), fetchActiveTermTracks()]);
            setIsInitialLoad(false);
        };
        load();
    }, [fetchWindows, fetchActiveTermTracks]);

    const selectedTrackComponents = useMemo(() => {
        const option = trackOptions.find(t => t.track._id === windowForm.trackId);
        return option?.track.dom.components ?? [];
    }, [trackOptions, windowForm.trackId]);

    // Handlers
    const handleCreateWindow = async () => {
        if (!validateForm(selectedTrackComponents, editingWindow)) return;

        setFormLoading(true);
        const success = await createWindow(windowForm, editingWindow);
        setFormLoading(false);

        if (success) {
            setShowCreationDrawer(false);
            setEditingWindow(null);
            resetForm();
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
        <div
            className="bg-surface shadow-xl p-4 md:p-6 rounded-xl border border-border relative"
        >
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4">
                <div>
                    <h2 className="text-xl font-bold flex items-center gap-2 text-text">
                        <Calendar className="w-6 h-6 text-textSecondary" />
                        Manage Windows
                    </h2>
                    <p className="text-sm text-textSecondary mt-1">
                        Create and monitor assessment timelines.
                    </p>
                </div>

                <div className="flex items-center gap-3 w-full md:w-auto">
                    {/* Selection Actions */}
                    {selectedWindowIds.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            className="flex items-center gap-2 bg-blue-50 border border-blue-100 px-3 py-1.5 rounded-lg mr-2"
                        >
                            <span className="text-sm font-semibold text-blue-700">
                                {selectedWindowIds.length} Selected
                            </span>
                            <div className="h-4 w-px bg-blue-200 mx-1" />
                            <button
                                onClick={() => setShowDeleteModal(true)}
                                className="text-sm font-bold text-red-600 hover:text-red-700 transition-colors"
                            >
                                Delete All
                            </button>
                            <button
                                onClick={() => setSelectedWindowIds([])}
                                className="text-sm font-medium text-slate-500 hover:text-slate-700 transition-colors"
                            >
                                Cancel
                            </button>
                        </motion.div>
                    )}

                    {/* Split CTA */}
                    {/* Combined Split Button */}
                    <div className="relative group flex items-stretch rounded-lg shadow-sm">
                        <button
                            onClick={() => navigate('../individual')}
                            className="bg-primary hover:bg-primary/90 text-white px-4 py-2 rounded-l-lg font-medium flex items-center gap-2 text-sm transition-colors border-r border-white/20"
                        >
                            <Plus className="w-4 h-4" />
                            Create Window
                        </button>

                        {/* Dropdown Trigger */}
                        <div className="relative">
                            <button
                                className="bg-primary hover:bg-primary/90 text-white px-2 py-2 rounded-r-lg h-full flex items-center justify-center transition-colors focus:outline-none border-l border-white/20"
                                id="create-dropdown-trigger"
                            >
                                <ChevronDown className="w-4 h-4" />
                            </button>

                            {/* Dropdown Menu */}
                            <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-md shadow-lg border border-slate-200 py-1 hidden group-focus-within:block focus-within:block z-50">
                                <button
                                    onClick={() => navigate('../wizard')}
                                    className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 transition-colors"
                                >
                                    Create Semester Plan
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Windows List */}
            <WindowsList
                windows={windows}
                trackOptions={trackOptions}
                windowsLoading={isInitialLoad || windowsLoading}
                showInactiveWindows={showInactiveWindows}
                onShowInactiveToggle={setShowInactiveWindows}
                onEditWindow={handleEditWindow}
                onDeleteWindow={handleDeleteWindow}
                onCreateWindow={() => navigate('../individual')}
                selectedIds={selectedWindowIds}
                onSelectChange={handleSelectWindow}
                onSelectAll={handleSelectAllInProject}
            />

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
            <DeleteConfirmationModal
                isOpen={showDeleteModal}
                window={windowToDelete}
                trackOptions={trackOptions}
                onConfirm={confirmDeleteWindow}
                onCancel={() => {
                    setShowDeleteModal(false);
                    setWindowToDelete(null);
                }}
                loading={deleteLoading}
                bulkCount={selectedWindowIds.length}
            />
        </div>
    );
}
