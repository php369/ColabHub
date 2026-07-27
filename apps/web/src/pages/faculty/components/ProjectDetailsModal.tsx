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
            <DialogContent className="sm:max-w-[600px] border-none shadow-2xl bg-surface p-0 overflow-hidden">
                {/* Header Decoration */}
                <div className="h-2 w-full bg-gradient-to-r from-primary to-primary/60" />

                <div className="p-6 space-y-6">
                    {/* Header Section */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 px-3 py-1 text-sm font-medium border">
                                {projectTypeLabel(project)}
                            </Badge>
                            <span className="text-xs text-textSecondary font-mono">
                                {new Date(project.createdAt).toLocaleDateString(undefined, {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}
                            </span>
                        </div>

                        <h2 className="text-2xl font-bold text-text leading-tight">
                            {project.title}
                        </h2>

                        <div className="flex flex-wrap gap-4 text-sm text-textSecondary">
                            <div className="flex items-center gap-2 bg-surfaceAlt px-3 py-1.5 rounded-full">
                                <Building2 className="w-4 h-4 text-primary" />
                                <span>{project.department}</span>
                            </div>
                            {project.prerequisites && (
                                <div className="flex items-center gap-2 bg-surfaceAlt px-3 py-1.5 rounded-full">
                                    <Code className="w-4 h-4 text-info" />
                                    <span>{project.prerequisites}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="w-full h-px bg-border" />

                    {/* Description */}
                    <div className="space-y-3">
                        <h3 className="text-sm font-semibold text-text uppercase tracking-wider">
                            Project Description
                        </h3>
                        <div className="text-textSecondary leading-relaxed text-sm md:text-base max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                            {project.brief}
                        </div>
                    </div>

                    <ProjectLineage projectId={project._id} />

                    {/* Footer */}
                    <div className="pt-4 flex justify-end">
                        <Button variant="outline" onClick={() => onOpenChange(false)}>
                            Close Details
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
