import { motion } from 'framer-motion';
import { CheckCircle, Circle } from 'lucide-react';
import { cn } from '../../../utils/cn';

export interface TimelineStep {
    key: string;
    label: string;
    completed: boolean;
}

interface TimelineStatusProps {
    steps: TimelineStep[];
}

/**
 * DOM-driven assessment journey timeline (P5, item 17). Steps come from the
 * active track's dom.components (already sorted by order + labeled by name),
 * not a hardcoded CLA-1/2/3/External list.
 */
export const TimelineStatus = ({ steps }: TimelineStatusProps) => {
    if (!steps || steps.length === 0) return null;

    const completedCount = steps.filter(step => step.completed).length;
    const progressWidth = steps.length > 1 && completedCount > 0
        ? ((completedCount - 1) / (steps.length - 1)) * 100
        : 0;

    return (
        <div className="w-full pt-4 pb-12 min-h-[100px] isolate">
            <div className="relative flex items-center justify-between w-full max-w-4xl mx-auto px-6 sm:px-8">
                {/* Background Line */}
                <div className="absolute left-9 right-9 sm:left-[52px] sm:right-[52px] top-4 sm:top-5 -translate-y-1/2 h-1 bg-surfaceAlt z-10 rounded-full" />

                {/* Progress Fill Line (Framer Motion) */}
                {completedCount > 0 && (
                    <motion.div
                        className="absolute left-9 sm:left-[52px] top-4 sm:top-5 -translate-y-1/2 h-1.5 bg-success z-20 rounded-full shadow-[0_0_10px_rgba(16,185,129,0.4)]"
                        initial={{ width: 0 }}
                        animate={{ width: `calc((100% - 72px) * ${progressWidth / 100})` }}
                        transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                    />
                )}

                {steps.map((step) => (
                    <div key={step.key} className="relative flex flex-col items-center">
                        {/* Step Circle */}
                        <div
                            className={cn(
                                "w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center border-[3px] sm:border-4 transition-all duration-500 z-30 bg-surface shadow-sm",
                                step.completed
                                    ? "border-success text-success shadow-[0_0_15px_rgba(16,185,129,0.2)]"
                                    : "border-border text-muted-foreground"
                            )}
                        >
                            {step.completed ? (
                                <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 animate-in zoom-in-50 duration-500" strokeWidth={3} />
                            ) : (
                                <Circle className="w-4 h-4 sm:w-5 sm:h-5" />
                            )}
                        </div>

                        {/* Label */}
                        <div className="absolute top-10 sm:top-12 flex flex-col items-center w-16 sm:w-32 text-center pointer-events-none">
                            <span className={cn(
                                "text-[10px] sm:text-xs font-bold transition-colors tracking-tight truncate max-w-[4rem] sm:max-w-[8rem]",
                                step.completed ? "text-text" : "text-muted-foreground"
                            )}>
                                {step.label}
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};
