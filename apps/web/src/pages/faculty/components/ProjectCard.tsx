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
import { Card, CardContent, CardFooter, CardHeader } from '../../../components/ui/Card';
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
            <Badge variant="outline" className={`${style.className} gap-1.5 py-1 px-2.5 transition-colors`}>
                <Icon className="w-3.5 h-3.5" />
                {style.label}
            </Badge>
        );
    };

    // Editing a project's own details (title, brief, etc.) is allowed at any
    // stage of the term, proposal window open or not — faculty routinely
    // revise these after a student has already reached out to discuss the
    // project, sometimes well after the window closes. Deleting stays gated:
    // it's destructive and shouldn't be possible once a student is assigned
    // or once the proposal window (when the project can safely disappear
    // from the marketplace) has closed.
    const isEditable = true;
    const isDeletable = project.status !== 'assigned' && isProposalOpen;

    return (
        <Card className="group relative overflow-hidden border transition-colors hover:border-primary/30">
            <div className="absolute top-0 left-0 w-1 h-full bg-primary opacity-0 transition-opacity group-hover:opacity-100" />

            <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div className="flex flex-col space-y-2 w-full">
                    <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded border border-primary/20 bg-primary/10 text-primary">
                            {projectTypeLabel(project)}
                        </span>
                        {getStatusBadge(project.status)}
                    </div>
                    <h3
                        className="font-semibold text-lg leading-tight text-text line-clamp-2 min-h-[2.75rem]"
                        title={project.title}
                    >
                        {project.title}
                    </h3>
                </div>
            </CardHeader>

            <CardContent className="space-y-4 pb-4">
                <p className="text-sm text-textSecondary line-clamp-3 h-[60px] leading-[20px] overflow-hidden">
                    {project.brief}
                </p>

                <div className="flex flex-col gap-2 pt-2 text-xs text-textSecondary">
                    <div className="flex items-center gap-2 min-w-0">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate" title={project.department}>{project.department}</span>
                    </div>

                    {/* Always rendered (even when empty) so every card reserves the same
                        three metadata rows — a missing prerequisites line was the biggest
                        source of per-card height variance breaking the grid's row heights. */}
                    <div className="flex items-center gap-2 min-w-0">
                        <Code className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate" title={project.prerequisites || undefined}>
                            {project.prerequisites ? `Req: ${project.prerequisites}` : 'No prerequisites'}
                        </span>
                    </div>

                    <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>{new Date(project.createdAt).toLocaleDateString()}</span>
                    </div>
                </div>
            </CardContent>

            <div className="h-px w-full bg-border" />

            <CardFooter className="flex justify-end items-center py-3 bg-surfaceAlt/50 gap-2">
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:text-info hover:bg-info/10"
                    onClick={() => onView(project)}
                    title="View Details"
                >
                    <Eye className="w-4 h-4" />
                </Button>
                <div className="w-px h-4 bg-border" />
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:text-primary hover:bg-primary/10"
                    onClick={() => onEdit(project)}
                    disabled={!isEditable}
                    title="Edit Project"
                >
                    <Edit2 className="w-4 h-4" />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hover:text-error hover:bg-error/10"
                    onClick={() => onDelete(project._id)}
                    disabled={!isDeletable}
                    title={!isProposalOpen ? 'Window Closed' : 'Delete Project'}
                >
                    <Trash2 className="w-4 h-4" />
                </Button>
            </CardFooter>
        </Card>
    );
}
