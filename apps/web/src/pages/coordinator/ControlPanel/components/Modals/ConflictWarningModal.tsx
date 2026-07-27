import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, XIcon, Trash2Icon } from 'lucide-react';

interface ConflictWarningModalProps {
    isOpen: boolean;
    onClose: () => void;
    trackLabel: string;
}

export function ConflictWarningModal({ isOpen, onClose, trackLabel }: ConflictWarningModalProps) {
    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                {/* Backdrop */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                    className="absolute inset-0 bg-text/60 backdrop-blur-sm transition-opacity"
                />

                {/* Modal Card */}
                <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 20 }}
                    className="relative bg-surface rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col"
                >
                    {/* Header */}
                    <div className="px-6 py-5 border-b border-error/20 bg-error/5 flex items-start gap-4">
                        <div className="p-3 bg-error/10 text-error rounded-xl flex-shrink-0">
                            <AlertTriangle className="w-6 h-6" />
                        </div>
                        <div className="flex-1">
                            <h3 className="text-lg font-bold text-text">Schedule Conflict Detected</h3>
                            <p className="text-sm text-textSecondary mt-1">
                                We found existing windows for <span className="font-bold text-text">{trackLabel}</span>.
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 text-textSecondary hover:text-text hover:bg-black/5 dark:hover:bg-white/5 rounded-lg transition-colors"
                        >
                            <XIcon className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="p-6 space-y-4">
                        <div className="p-4 bg-surfaceAlt border border-border rounded-xl text-sm text-textSecondary leading-relaxed">
                            <p>
                                To maintain data integrity, you cannot overlap or merge a new full-semester plan with existing active windows.
                            </p>
                        </div>

                        <div className="flex items-start gap-3 p-4 bg-warning/10 border border-warning/20 rounded-xl">
                            <Trash2Icon className="w-5 h-5 text-warning mt-0.5 flex-shrink-0" />
                            <div className="text-sm">
                                <p className="font-semibold text-warning">Action Required</p>
                                <p className="text-warning/90 mt-1">
                                    Please go to <span className="font-semibold">Manage Windows</span> and delete the existing schedule for {trackLabel} before creating a new one.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="px-6 py-4 bg-surfaceAlt border-t border-border flex justify-end gap-3">
                        <button
                            onClick={onClose}
                            className="px-4 py-2 bg-surface border border-border text-text font-medium rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors shadow-sm"
                        >
                            Understood, I'll check
                        </button>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
