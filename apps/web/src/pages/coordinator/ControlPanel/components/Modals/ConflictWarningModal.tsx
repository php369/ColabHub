import { AlertTriangle, Trash2, X } from 'lucide-react';
import { Button } from '../../../../../components/ui/Button';

interface ConflictWarningModalProps {
    isOpen: boolean;
    onClose: () => void;
    trackLabel: string;
}

export function ConflictWarningModal({ isOpen, onClose, trackLabel }: ConflictWarningModalProps) {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <div
                className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
                data-lenis-prevent
            >
                <div className="flex items-start gap-3 border-b border-error/20 bg-error/5 px-5 py-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-error/10 text-error">
                        <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-text">Schedule conflict</h3>
                        <p className="mt-1 text-sm text-textSecondary">
                            Existing windows were found for <span className="font-medium text-text">{trackLabel}</span>.
                        </p>
                    </div>
                    <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <div className="space-y-4 overflow-y-auto p-5">
                    <p className="rounded-lg border border-border bg-surfaceAlt p-4 text-sm leading-relaxed text-textSecondary">
                        You cannot overlap a new full-semester plan with existing active windows. Delete the current schedule first, then try again.
                    </p>
                    <div className="flex items-start gap-3 rounded-lg border border-warning/20 bg-warning/10 p-4">
                        <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                        <div className="text-sm">
                            <p className="font-semibold text-warning">What to do</p>
                            <p className="mt-1 text-warning/90">
                                Open <span className="font-medium">Manage windows</span> and remove the existing schedule for {trackLabel} before creating a new one.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex justify-end border-t border-border px-5 py-3">
                    <Button type="button" variant="outline" onClick={onClose}>
                        Got it
                    </Button>
                </div>
            </div>
        </div>
    );
}
