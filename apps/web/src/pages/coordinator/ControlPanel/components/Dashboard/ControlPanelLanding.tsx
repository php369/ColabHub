import { motion } from 'framer-motion';
import { Maximize2, Download, BarChart3 } from 'lucide-react';
import { CalendarIcon, UserCheckIcon, ChevronRightIcon } from '../../../../../components/ui/Icons';
import { Window } from '../../types';

interface ControlPanelLandingProps {
    onManageWindows: () => void;
    /** P6: tier-based external evaluation panels */
    onManagePanels: () => void;
    /** P3: group-size extension approvals */
    onManageExtensions?: () => void;
    /** P8: roster + marks CSV/XLSX exports */
    onManageExports?: () => void;
    /** P8: performance/mark-distribution/term-comparison analytics */
    onManageAnalytics?: () => void;
    windows: Window[];
}

export function ControlPanelLanding({
    onManageWindows,
    onManagePanels,
    onManageExtensions,
    onManageExports,
    onManageAnalytics,
    windows
}: ControlPanelLandingProps) {

    // Calculate Window Metrics
    const now = new Date();

    const activeWindowsCount = windows.filter(w => {
        const start = new Date(w.startDate);
        const end = new Date(w.endDate);
        return now >= start && now <= end;
    }).length;

    const upcomingWindowsCount = windows.filter(w => {
        const start = new Date(w.startDate);
        return now < start;
    }).length;

    // Find next approaching deadline (closest end date of an open window)
    const openWindows = windows.filter(w => {
        const start = new Date(w.startDate);
        const end = new Date(w.endDate);
        return now >= start && now <= end;
    });

    const nextDeadline = openWindows
        .map(w => new Date(w.endDate))
        .sort((a, b) => a.getTime() - b.getTime())[0];

    const deadlineText = nextDeadline
        ? `Next deadline: ${nextDeadline.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
        : upcomingWindowsCount > 0
            ? `${upcomingWindowsCount} upcoming windows`
            : 'No active deadlines';

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="max-w-5xl mx-auto"
        >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Manage Windows Card */}
                <div
                    onClick={onManageWindows}
                    className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-blue-500/30 transition-all duration-200 overflow-hidden"
                >
                    <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                        <CalendarIcon className="w-32 h-32 text-blue-600" />
                    </div>

                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-4">
                            <div className="p-3 bg-blue-50 rounded-lg group-hover:bg-blue-100 dark:bg-blue-900/20 dark:group-hover:bg-blue-900/30 transition-colors">
                                <CalendarIcon className="w-8 h-8 text-blue-600 dark:text-blue-400" />
                            </div>
                            {activeWindowsCount > 0 && (
                                <span className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs font-bold uppercase tracking-wider rounded-full">
                                    {activeWindowsCount} Active
                                </span>
                            )}
                        </div>

                        <h3 className="text-xl font-bold text-text mb-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            Manage Windows
                        </h3>
                        <p className="text-textSecondary text-sm mb-6 max-w-xs">
                            Configure semester phases, set timelines, and manage submission windows.
                        </p>

                        <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                            <div className="flex flex-col">
                                <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Status</span>
                                <span className="text-sm font-medium text-text">{deadlineText}</span>
                            </div>
                            <div className="p-2 bg-background rounded-full group-hover:bg-blue-600 group-hover:text-white transition-all text-textSecondary">
                                <ChevronRightIcon className="w-5 h-5" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Evaluation Panels Card (P6) */}
                <div
                    onClick={onManagePanels}
                    className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-purple-500/30 transition-all duration-200 overflow-hidden"
                >
                    <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                        <UserCheckIcon className="w-32 h-32 text-purple-600" />
                    </div>

                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-4">
                            <div className="p-3 rounded-lg transition-colors bg-purple-50 group-hover:bg-purple-100 dark:bg-purple-900/20 dark:group-hover:bg-purple-900/30">
                                <UserCheckIcon className="w-8 h-8 text-purple-600 dark:text-purple-400" />
                            </div>
                        </div>

                        <h3 className="text-xl font-bold mb-2 transition-colors text-text group-hover:text-purple-600 dark:group-hover:text-purple-400">
                            Evaluation Panels
                        </h3>
                        <p className="text-textSecondary text-sm mb-6 max-w-xs">
                            Form tier-based external evaluation panels, auto-assign groups, and publish schedules.
                        </p>

                        <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                            <div className="flex flex-col">
                                <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Action</span>
                                <span className="text-sm font-medium text-text">Manage Panels</span>
                            </div>
                            <div className="p-2 bg-background rounded-full group-hover:bg-purple-600 group-hover:text-white transition-all text-textSecondary">
                                <ChevronRightIcon className="w-5 h-5" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Group-size Extension Approvals Card (P3) */}
                {onManageExtensions && (
                    <div
                        onClick={onManageExtensions}
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-emerald-500/30 transition-all duration-200 overflow-hidden"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <Maximize2 className="w-32 h-32 text-emerald-600" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-emerald-50 rounded-lg group-hover:bg-emerald-100 dark:bg-emerald-900/20 dark:group-hover:bg-emerald-900/30 transition-colors">
                                    <Maximize2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                                </div>
                            </div>

                            <h3 className="text-xl font-bold text-text mb-2 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                                Size Extensions
                            </h3>
                            <p className="text-textSecondary text-sm mb-6 max-w-xs">
                                Review faculty requests to raise a group's member cap beyond the track rules.
                            </p>

                            <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                                <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Action</span>
                                    <span className="text-sm font-medium text-text">Review Requests</span>
                                </div>
                                <div className="p-2 bg-background rounded-full group-hover:bg-emerald-600 group-hover:text-white transition-all text-textSecondary">
                                    <ChevronRightIcon className="w-5 h-5" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Exports Card (P8) */}
                {onManageExports && (
                    <div
                        onClick={onManageExports}
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-amber-500/30 transition-all duration-200 overflow-hidden"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <Download className="w-32 h-32 text-amber-600" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-amber-50 rounded-lg group-hover:bg-amber-100 dark:bg-amber-900/20 dark:group-hover:bg-amber-900/30 transition-colors">
                                    <Download className="w-8 h-8 text-amber-600 dark:text-amber-400" />
                                </div>
                            </div>

                            <h3 className="text-xl font-bold text-text mb-2 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                                Exports
                            </h3>
                            <p className="text-textSecondary text-sm mb-6 max-w-xs">
                                Download rosters and DOM-driven grade sheets as CSV or XLSX.
                            </p>

                            <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                                <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Action</span>
                                    <span className="text-sm font-medium text-text">Download Data</span>
                                </div>
                                <div className="p-2 bg-background rounded-full group-hover:bg-amber-600 group-hover:text-white transition-all text-textSecondary">
                                    <ChevronRightIcon className="w-5 h-5" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Analytics Card (P8) */}
                {onManageAnalytics && (
                    <div
                        onClick={onManageAnalytics}
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-sky-500/30 transition-all duration-200 overflow-hidden"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <BarChart3 className="w-32 h-32 text-sky-600" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-sky-50 rounded-lg group-hover:bg-sky-100 dark:bg-sky-900/20 dark:group-hover:bg-sky-900/30 transition-colors">
                                    <BarChart3 className="w-8 h-8 text-sky-600 dark:text-sky-400" />
                                </div>
                            </div>

                            <h3 className="text-xl font-bold text-text mb-2 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                                Analytics
                            </h3>
                            <p className="text-textSecondary text-sm mb-6 max-w-xs">
                                Faculty/student performance, mark distributions, term-over-term trends.
                            </p>

                            <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                                <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Action</span>
                                    <span className="text-sm font-medium text-text">View Analytics</span>
                                </div>
                                <div className="p-2 bg-background rounded-full group-hover:bg-sky-600 group-hover:text-white transition-all text-textSecondary">
                                    <ChevronRightIcon className="w-5 h-5" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
}
