import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, Inbox } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Reveal } from '../../../components/ui/Reveal';
import { cn } from '../../../utils/cn';

interface Application {
    _id: string;
    status: string;
    createdAt?: string;
    projectId?: { title?: string; facultyName?: string; projectId?: string };
}

const STATUS_STYLE: Record<string, { dot: string; pill: string; label: string }> = {
    pending: { dot: 'bg-warning', pill: 'bg-warning/10 text-warning', label: 'Pending' },
    approved: { dot: 'bg-success', pill: 'bg-success/10 text-success', label: 'Approved' },
    rejected: { dot: 'bg-error', pill: 'bg-error/10 text-error', label: 'Rejected' },
    released: { dot: 'bg-muted-foreground', pill: 'bg-surfaceAlt text-muted-foreground', label: 'Released' },
};

interface ApplicationsSectionProps {
    applications: Application[];
}

export function ApplicationsSection({ applications }: ApplicationsSectionProps) {
    const navigate = useNavigate();
    const [expandedId, setExpandedId] = useState<string | null>(null);

    return (
        <Reveal delay={120}>
            <section>
                {applications.length > 0 ? (
                    <>
                        <div className="mb-3 flex items-center justify-between gap-3">
                            <h2 className="font-heading text-lg font-bold tracking-tight text-text">
                                Recent applications
                            </h2>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate('/dashboard/application')}
                                className="shrink-0 gap-1 text-xs text-textSecondary hover:text-text"
                            >
                                View all
                                <ArrowUpRight className="h-3.5 w-3.5" />
                            </Button>
                        </div>

                        <div className="overflow-hidden rounded-lg border border-border bg-surface">
                            {applications.map((app, i) => {
                                const style = STATUS_STYLE[app.status] ?? STATUS_STYLE.pending;
                                const expanded = expandedId === app._id;
                                const title = app.projectId?.title ?? 'Untitled project';

                                return (
                                    <div
                                        key={app._id}
                                        className={cn(i > 0 && 'border-t border-border')}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(expanded ? null : app._id)}
                                            className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surfaceAlt/50 sm:px-4"
                                            aria-expanded={expanded}
                                        >
                                            <span className={cn('h-2 w-2 shrink-0 rounded-full', style.dot)} />
                                            <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">
                                                {title}
                                            </span>
                                            <span className={cn(
                                                'hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide sm:inline',
                                                style.pill
                                            )}>
                                                {style.label}
                                            </span>
                                            <ChevronDown
                                                className={cn(
                                                    'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                                                    expanded && 'rotate-180'
                                                )}
                                            />
                                        </button>

                                        {expanded && (
                                            <div className="border-t border-border/60 bg-surfaceAlt/30 px-3 py-3 sm:px-4">
                                                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                                                    <span className={cn(
                                                        'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide sm:hidden',
                                                        style.pill
                                                    )}>
                                                        {style.label}
                                                    </span>
                                                    {app.projectId?.facultyName && (
                                                        <p className="text-xs text-textSecondary">
                                                            Mentor: <span className="font-medium text-text">{app.projectId.facultyName}</span>
                                                        </p>
                                                    )}
                                                    {app.projectId?.projectId && (
                                                        <p className="font-mono text-[10px] text-muted-foreground">
                                                            {app.projectId.projectId}
                                                        </p>
                                                    )}
                                                </div>
                                                <p className="mt-2 text-xs text-muted-foreground">
                                                    Applied{' '}
                                                    {new Date(app.createdAt || Date.now()).toLocaleDateString('en-GB', {
                                                        day: 'numeric',
                                                        month: 'short',
                                                        year: 'numeric',
                                                    })}
                                                </p>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => navigate('/dashboard/application')}
                                                    className="mt-2 h-8 gap-1 px-0 text-xs text-primary hover:bg-transparent"
                                                >
                                                    Open application
                                                    <ArrowUpRight className="h-3 w-3" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </>
                ) : (
                    /* Full-bleed dashed section — no side/top title; empty content centred inside. */
                    <div className="flex min-h-[280px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10 sm:min-h-[320px]">
                        <EmptyState
                            variant="empty"
                            size="sm"
                            icon={Inbox}
                            title="No applications yet"
                            description="Browse open projects and apply to get started."
                            action={
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => navigate('/dashboard/application')}
                                    className="gap-1.5"
                                >
                                    Browse projects
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                </Button>
                            }
                        />
                    </div>
                )}
            </section>
        </Reveal>
    );
}
