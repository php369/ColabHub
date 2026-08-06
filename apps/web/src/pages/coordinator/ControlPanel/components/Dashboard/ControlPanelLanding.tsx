import { motion } from 'framer-motion';
import { Maximize2, Download, BarChart3, Award } from 'lucide-react';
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
    /** Dedicated Grade Release sub-page — moved off the home page (was an always-visible card up top). */
    onManageGrades?: () => void;
    windows: Window[];
}

export function ControlPanelLanding({
    onManageWindows,
    onManagePanels,
    onManageExtensions,
    onManageExports,
    onManageAnalytics,
    onManageGrades,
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
        >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Manage Windows Card */}
                <div
                    onClick={onManageWindows}
                    className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-chart-1/30 transition-all duration-200 overflow-hidden isolate"
                >
                    <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                        <CalendarIcon className="w-32 h-32 text-chart-1" />
                    </div>

                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-4">
                            <div className="p-3 bg-chart-1/10 rounded-lg group-hover:bg-chart-1/15 transition-colors">
                                <CalendarIcon className="w-8 h-8 text-chart-1" />
                            </div>
                            {activeWindowsCount > 0 && (
                                <span className="px-3 py-1 bg-success/10 text-success text-xs font-bold uppercase tracking-wider rounded-full">
                                    {activeWindowsCount} Active
                                </span>
                            )}
                        </div>

                        <h3 className="text-lg font-semibold text-text mb-2 group-hover:text-chart-1 transition-colors">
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
                            <div className="p-2 bg-background rounded-full group-hover:bg-chart-1 group-hover:text-white transition-all text-textSecondary">
                                <ChevronRightIcon className="w-5 h-5" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Evaluation Panels Card (P6) */}
                <div
                    onClick={onManagePanels}
                    className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-chart-4/30 transition-all duration-200 overflow-hidden isolate"
                >
                    <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                        <UserCheckIcon className="w-32 h-32 text-chart-4" />
                    </div>

                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-4">
                            <div className="p-3 rounded-lg transition-colors bg-chart-4/10 group-hover:bg-chart-4/15">
                                <UserCheckIcon className="w-8 h-8 text-chart-4" />
                            </div>
                        </div>

                        <h3 className="text-lg font-semibold mb-2 transition-colors text-text group-hover:text-chart-4">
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
                            <div className="p-2 bg-background rounded-full group-hover:bg-chart-4 group-hover:text-white transition-all text-textSecondary">
                                <ChevronRightIcon className="w-5 h-5" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Group-size Extension Approvals Card (P3) */}
                {onManageExtensions && (
                    <div
                        onClick={onManageExtensions}
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-chart-2/30 transition-all duration-200 overflow-hidden isolate"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <Maximize2 className="w-32 h-32 text-chart-2" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-chart-2/10 rounded-lg group-hover:bg-chart-2/15 transition-colors">
                                    <Maximize2 className="w-8 h-8 text-chart-2" />
                                </div>
                            </div>

                            <h3 className="text-lg font-semibold text-text mb-2 group-hover:text-chart-2 transition-colors">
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
                                <div className="p-2 bg-background rounded-full group-hover:bg-chart-2 group-hover:text-white transition-all text-textSecondary">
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
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-chart-3/30 transition-all duration-200 overflow-hidden isolate"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <Download className="w-32 h-32 text-chart-3" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-chart-3/10 rounded-lg group-hover:bg-chart-3/15 transition-colors">
                                    <Download className="w-8 h-8 text-chart-3" />
                                </div>
                            </div>

                            <h3 className="text-lg font-semibold text-text mb-2 group-hover:text-chart-3 transition-colors">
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
                                <div className="p-2 bg-background rounded-full group-hover:bg-chart-3 group-hover:text-white transition-all text-textSecondary">
                                    <ChevronRightIcon className="w-5 h-5" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Grade Release Card — moved off the home page into its own sub-page */}
                {onManageGrades && (
                    <div
                        onClick={onManageGrades}
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-success/30 transition-all duration-200 overflow-hidden isolate"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <Award className="w-32 h-32 text-success" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-success/10 rounded-lg group-hover:bg-success/15 transition-colors">
                                    <Award className="w-8 h-8 text-success" />
                                </div>
                            </div>

                            <h3 className="text-lg font-semibold text-text mb-2 group-hover:text-success transition-colors">
                                Grade Release
                            </h3>
                            <p className="text-textSecondary text-sm mb-6 max-w-xs">
                                Release final grades once a track's whole assessment cycle is complete.
                            </p>

                            <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                                <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-textSecondary/70 uppercase tracking-wider">Action</span>
                                    <span className="text-sm font-medium text-text">Manage Release</span>
                                </div>
                                <div className="p-2 bg-background rounded-full group-hover:bg-success group-hover:text-white transition-all text-textSecondary">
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
                        className="group relative bg-surface rounded-xl shadow-sm border border-border p-6 cursor-pointer hover:shadow-md hover:border-info/30 transition-all duration-200 overflow-hidden isolate"
                    >
                        <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity transform group-hover:scale-110 duration-500">
                            <BarChart3 className="w-32 h-32 text-info" />
                        </div>

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className="p-3 bg-info/10 rounded-lg group-hover:bg-info/15 transition-colors">
                                    <BarChart3 className="w-8 h-8 text-info" />
                                </div>
                            </div>

                            <h3 className="text-lg font-semibold text-text mb-2 group-hover:text-info transition-colors">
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
                                <div className="p-2 bg-background rounded-full group-hover:bg-info group-hover:text-white transition-all text-textSecondary">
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
