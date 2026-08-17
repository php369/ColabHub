import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, MapPin, RotateCw, Users } from 'lucide-react';
import { api } from '../../utils/api';
import { Button } from '../../components/ui/Button';
import { Reveal } from '../../components/ui/Reveal';
import { cn } from '../../utils/cn';

/**
 * External evaluation panel assignment — featured when published.
 * Renders nothing until the coordinator/admin publishes panels.
 */

type Status = 'loading' | 'ready' | 'empty' | 'error';

interface StudentPanelView {
    project?: { title?: string; projectId?: string };
    panelNumber: number;
    panelists: Array<{ _id: string; name?: string; designation?: string; department?: string; cabinLocation?: string }>;
    date: string;
    slot: 'forenoon' | 'afternoon';
}

export function StudentPanelCard() {
    const [status, setStatus] = useState<Status>('loading');
    const [view, setView] = useState<StudentPanelView | null>(null);

    const load = useCallback(() => {
        setStatus('loading');
        api.get<StudentPanelView | null>('/panels/my-assignment')
            .then(res => {
                if (!res.success) { setStatus('error'); return; }
                setView(res.data ?? null);
                setStatus(res.data ? 'ready' : 'empty');
            })
            .catch(() => setStatus('error'));
    }, []);

    useEffect(() => { load(); }, [load]);

    if (status === 'loading' || status === 'empty') return null;

    if (status === 'error') {
        return (
            <Reveal>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-surface p-4">
                    <p className="text-sm text-textSecondary">
                        Couldn&apos;t check your external evaluation panel assignment.
                    </p>
                    <Button variant="ghost" size="sm" onClick={load} className="shrink-0 gap-1.5">
                        <RotateCw className="h-3.5 w-3.5" /> Retry
                    </Button>
                </div>
            </Reveal>
        );
    }

    const dateLabel = new Date(view!.date).toLocaleDateString('en-GB', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    });

    return (
        <Reveal>
            <section
                className="overflow-hidden rounded-lg border border-primary/25"
                style={{
                    background: 'linear-gradient(160deg, color-mix(in oklch, var(--primary) 8%, var(--surface)) 0%, var(--surface) 50%)',
                }}
            >
                <div className="border-b border-primary/15 px-5 py-4 sm:px-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                                <Users className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                                    External evaluation
                                </p>
                                <h2 className="mt-0.5 font-heading text-lg font-bold tracking-tight text-text sm:text-xl">
                                    Panel {view!.panelNumber}
                                </h2>
                            </div>
                        </div>
                        <div className="inline-flex items-center gap-2 self-start rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1.5 text-sm font-semibold text-primary sm:self-auto">
                            <CalendarDays className="h-4 w-4 shrink-0" />
                            <span>{dateLabel}</span>
                            <span className="opacity-60">·</span>
                            <span>{view!.slot === 'forenoon' ? 'Forenoon' : 'Afternoon'}</span>
                        </div>
                    </div>

                    {view!.project?.title && (
                        <p className="mt-3 text-sm text-textSecondary">
                            Project: <span className="font-semibold text-text">{view!.project.title}</span>
                            {view!.project.projectId && (
                                <span className="ml-2 font-mono text-xs text-muted-foreground">
                                    {view!.project.projectId}
                                </span>
                            )}
                        </p>
                    )}
                </div>

                <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-3 sm:p-6">
                    {view!.panelists.map((p, i) => (
                        <div
                            key={p._id}
                            className={cn(
                                'rounded-lg border border-border bg-surface p-4',
                                'transition-[border-color,transform] duration-200',
                                'hover:border-primary/25 hover:-translate-y-0.5'
                            )}
                            style={{ transitionDelay: `${i * 30}ms` }}
                        >
                            <p className="text-sm font-semibold text-text">{p.name}</p>
                            <p className="mt-0.5 text-xs text-textSecondary">
                                {[p.designation, p.department].filter(Boolean).join(' · ')}
                            </p>
                            {p.cabinLocation && (
                                <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                                    <MapPin className="h-3 w-3 shrink-0" />
                                    {p.cabinLocation}
                                </p>
                            )}
                        </div>
                    ))}
                </div>
            </section>
        </Reveal>
    );
}
