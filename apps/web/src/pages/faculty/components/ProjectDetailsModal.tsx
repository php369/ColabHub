import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '../../../components/ui/dialog';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Building2, Calendar, Code, Clock } from 'lucide-react';
import { ProjectLineage } from '../../../components/common/ProjectLineage';
import { Project, projectTypeLabel } from '../types';

interface ProjectDetailsModalProps {
    project: Project | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function ProjectDetailsModal({ project, open, onOpenChange }: ProjectDetailsModalProps) {
    if (!project) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[600px] border-none shadow-2xl bg-white dark:bg-slate-900 p-0 overflow-hidden">
                {/* Header Decoration */}
                <div className="h-2 w-full bg-gradient-to-r from-orange-400 to-orange-600" />

                <div className="p-6 space-y-6">
                    {/* Header Section */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <Badge variant="outline" className="bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/20 dark:text-orange-400 dark:border-orange-900/50 px-3 py-1 text-sm font-medium border">
                                {projectTypeLabel(project)}
                            </Badge>
                            <span className="text-xs text-slate-400 font-mono">
                                {new Date(project.createdAt).toLocaleDateString(undefined, {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}
                            </span>
                        </div>

                        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100 leading-tight">
                            {project.title}
                        </h2>

                        <div className="flex flex-wrap gap-4 text-sm text-slate-600 dark:text-slate-400">
                            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded-full">
                                <Building2 className="w-4 h-4 text-orange-500" />
                                <span>{project.department}</span>
                            </div>
                            {project.prerequisites && (
                                <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded-full">
                                    <Code className="w-4 h-4 text-blue-500" />
                                    <span>{project.prerequisites}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="w-full h-px bg-slate-100 dark:bg-slate-800" />

                    {/* Description */}
                    <div className="space-y-3">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-200 uppercase tracking-wider">
                            Project Description
                        </h3>
                        <div className="text-slate-600 dark:text-slate-400 leading-relaxed text-sm md:text-base max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                            {project.brief}
                        </div>
                    </div>

                    <ProjectLineage projectId={project._id} />

                    {/* Footer */}
                    <div className="pt-4 flex justify-end">
                        <Button
                            onClick={() => onOpenChange(false)}
                            className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                        >
                            Close Details
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
