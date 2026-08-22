import {
    Edit2,
    Trash2,
    Clock,
    Eye,
    CheckCircle,
    Building2,
    Calendar,
    Code
} from 'lucide-react';
import { Project, projectTypeLabel } from '../types';
import { SurfaceCard } from '../../../components/ui/SurfaceCard';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';

interface ProjectCardProps {
    project: Project;
    onEdit: (project: Project) => void;
    onDelete: (projectId: string) => void;
    onView: (project: Project) => void;
    isProposalOpen: boolean;
}

export function ProjectCard({ project, onEdit, onDelete, onView, isProposalOpen }: ProjectCardProps) {
    const getStatusBadge = (status: string) => {
        const config = {
            draft: {
                icon: Clock,
                className: 'bg-surfaceAlt text-textSecondary hover:bg-surfaceAlt border-border',
                label: 'Draft'
            },
            published: {
                icon: Eye,
                className: 'bg-info/10 text-info hover:bg-info/20 border-info/20',
                label: 'Published'
            },
            frozen: {
                icon: Clock,
                className: 'bg-warning/10 text-warning hover:bg-warning/20 border-warning/20',
                label: 'Frozen'
            },
            assigned: {
                icon: CheckCircle,
                className: 'bg-success/10 text-success hover:bg-success/20 border-success/20',
                label: 'Assigned'
            }
        };

        const style = config[status as keyof typeof config] || config.draft;
        const Icon = style.icon;

        return (
            <Badge variant="outline" className={`${style.className} gap-1.5 px-2.5 py-1 transition-colors`}>
                <Icon className="h-3.5 w-3.5" />
                {style.label}
            </Badge>
        );
    };

    const isEditable = true;
    const isDeletable = project.status !== 'assigned' && isProposalOpen;

    return (
        <SurfaceCard static className="group flex h-full flex-col p-0">
            <div className="space-y-2 border-b border-border p-5 pb-4">
                <div className="flex items-center justify-between gap-2">
                    <span className="rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {projectTypeLabel(project)}
                    </span>
                    {getStatusBadge(project.status)}
                </div>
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
