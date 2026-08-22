import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../../../../../components/ui/dialog';
import { WindowForm } from './WindowForm';
import { WindowForm as WindowFormType, Window, TrackOption } from '../../types';

interface WindowCreationModalProps {
    isOpen: boolean;
    onClose: () => void;
    windowForm: WindowFormType;
    setWindowForm: (form: WindowFormType) => void;
    editingWindow: Window | null;
    trackOptions: TrackOption[];
    onSubmit: () => Promise<void>;
    loading: boolean;
    onReset: () => void;
}

const pickerGuard = (e: Event) => {
    const target = e.target as Element;
    if (
        target.closest('.heroui-datepicker-popover-content')
        || target.closest('.heroui-datepicker-popup')
        || target.closest('[data-type="popover"]')
    ) {
        e.preventDefault();
    }
};

export function WindowCreationModal({
    isOpen,
    onClose,
    windowForm,
    setWindowForm,
    editingWindow,
    trackOptions,
    onSubmit,
    loading,
}: WindowCreationModalProps) {
    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                className="max-w-2xl gap-0 p-0"
                onInteractOutside={pickerGuard}
                onPointerDownOutside={pickerGuard}
                onFocusOutside={pickerGuard}
            >
                <DialogHeader className="border-b border-border px-6 py-4">
                    <DialogTitle>
                        {editingWindow ? 'Edit window' : 'Create window'}
                    </DialogTitle>
                    <DialogDescription>
                        {editingWindow
                            ? 'Update the schedule for this window.'
                            : 'Choose the track, window type, and dates.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="px-6 py-4">
                    <WindowForm
                        windowForm={windowForm}
                        setWindowForm={setWindowForm}
                        editingWindow={editingWindow}
                        trackOptions={trackOptions}
                        onSubmit={onSubmit}
                        onCancel={onClose}
                        loading={loading}
                    />
                </div>
            </DialogContent>
        </Dialog>
    );
}
