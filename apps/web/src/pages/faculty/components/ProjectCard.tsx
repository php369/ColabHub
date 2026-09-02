import {
    Edit2,
    Trash2,
    Eye,
    Building2,
    Calendar,
    Code
} from 'lucide-react';
import { Project } from '../types';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';

interface ProjectCardProps {
    project: Project;
    onEdit: (project: Project) => void;
    onDelete: (projectId: string) => void;
    onView: (project: Project) => void;
    isProposalOpen: boolean;
}

export function ProjectCard({ project, onEdit, onDelete, onView, isProposalOpen }: ProjectCardProps) {
    const isEditable = true;
    const isDeletable = project.status !== 'assigned' && isProposalOpen;

    return (
        <SurfaceCard static className="group flex h-full flex-col p-0">
            <div className="border-b border-border p-5">
                <h3
                    className="line-clamp-2 min-h-[2.75rem] text-lg font-semibold leading-tight text-text"
                    title={project.title}
                >
                    {project.title}
                </h3>
            </div>

            <div className="flex flex-1 flex-col space-y-4 p-5 pt-4">
                <p className="line-clamp-3 h-[60px] overflow-hidden text-sm leading-5 text-textSecondary">
                    {project.brief}
                </p>

                <div className="flex flex-col gap-2 pt-2 text-xs text-textSecondary">
                    <div className="flex min-w-0 items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate" title={project.department}>{project.department}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                        <Code className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate" title={project.prerequisites || undefined}>
                            {project.prerequisites ? `Req: ${project.prerequisites}` : 'No prerequisites'}
                        </span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>{new Date(project.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    </div>
                </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-surfaceAlt/50 px-4 py-3">
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:bg-info/10 hover:text-info"
                    onClick={() => onView(project)}
                    title="View details"
                >
                    <Eye className="h-4 w-4" />
                </Button>
                <div className="h-4 w-px bg-border" />
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                    onClick={() => onEdit(project)}
                    disabled={!isEditable}
                    title="Edit project"
                >
                    <Edit2 className="h-4 w-4" />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:bg-error/10 hover:text-error"
                    onClick={() => onDelete(project._id)}
                    disabled={!isDeletable}
                    title={!isProposalOpen ? 'Window closed' : 'Delete project'}
                >
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>
        </SurfaceCard>
    );
}
