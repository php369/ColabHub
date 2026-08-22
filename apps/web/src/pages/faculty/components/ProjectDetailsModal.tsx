import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '../../../components/ui/dialog';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Building2, Code } from 'lucide-react';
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
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
                <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="outline" className="border-primary/20 bg-primary/10 text-primary">
                            {projectTypeLabel(project)}
                        </Badge>
                        <span className="text-xs text-textSecondary">
                            Created {new Date(project.createdAt).toLocaleDateString('en-GB', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                            })}
                        </span>
                    </div>
                    <DialogTitle className="pt-2 font-heading text-xl font-semibold leading-tight text-text">
                        {project.title}
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-6">
                    <div className="flex flex-wrap gap-3 text-sm text-textSecondary">
                        <div className="flex items-center gap-2">
                            <Building2 className="h-4 w-4 text-primary" />
                            <span>{project.department}</span>
                        </div>
                        {project.prerequisites && (
                            <div className="flex items-center gap-2">
                                <Code className="h-4 w-4 text-info" />
                                <span>{project.prerequisites}</span>
                            </div>
                        )}
                    </div>

                    <SurfaceCard static className="space-y-3 p-4">
                        <h3 className="text-sm font-semibold text-text">Project description</h3>
                        <p className="max-h-[280px] overflow-y-auto text-sm leading-relaxed text-textSecondary">
                            {project.brief}
                        </p>
                    </SurfaceCard>

                    <ProjectLineage projectId={project._id} />

                    <div className="flex justify-end">
                        <Button variant="outline" onClick={() => onOpenChange(false)}>
                            Close
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
