import { formatDistanceToNow } from 'date-fns';
import { ArrowRight, MessageSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../../utils/api';
import { useApiQuery } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { ROUTES } from '../../../utils/constants';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/skeleton';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { cn } from '../../../utils/cn';

interface FeedbackItem {
    _id: string;
    feedbackId: string;
    title: string;
    type: string;
    status: string;
    createdAt: string;
    user?: { name?: string };
}

const STATUS_VARIANT: Record<string, 'default' | 'warning' | 'success' | 'secondary'> = {
    New: 'warning',
    'In Review': 'default',
    Planned: 'secondary',
    Fixed: 'success',
    Closed: 'secondary',
    Duplicate: 'secondary',
};

function FeedbackOverviewSkeleton() {
    return (
        <div className="space-y-3">
            {[1, 2, 3].map(i => (
                <div key={i} className="flex gap-3 rounded-lg border border-border/60 bg-surfaceAlt/30 p-3">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-4 w-3/4 rounded" />
                        <Skeleton className="h-3 w-1/2 rounded" />
                    </div>
                </div>
            ))}
        </div>
    );
}

/** Recent feedback strip for global admin home. */
export function AdminFeedbackOverview({ className }: { className?: string }) {
    const navigate = useNavigate();
    const query = useApiQuery<FeedbackItem[]>(
        queryKeys.admin.feedback(),
        () => apiClient.get('/feedback'),
        { staleTime: staleTimes.standard }
    );

    const recent = [...(query.data ?? [])]
        .sort((a, b) => {
            const open = (s: string) => ['New', 'In Review', 'Planned'].includes(s);
            if (open(a.status) !== open(b.status)) return open(a.status) ? -1 : 1;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        })
        .slice(0, 3);

    const openCount = (query.data ?? []).filter(f => ['New', 'In Review'].includes(f.status)).length;

    return (
        <div className={cn('flex h-full w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5', className)}>
            <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <MessageSquare className="h-4 w-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-text">Recent feedback</h3>
                        <p className="text-xs text-textSecondary">
                            {query.isLoading ? 'Loading…' : openCount > 0 ? `${openCount} open item${openCount === 1 ? '' : 's'}` : 'All caught up'}
                        </p>
                    </div>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 gap-1 text-xs"
                    onClick={() => navigate(ROUTES.ADMIN_FEEDBACK)}
                >
                    View all
                    <ArrowRight className="h-3.5 w-3.5" />
                </Button>
            </div>

            <div className="min-h-0 flex-1">
            {query.isLoading ? (
                <FeedbackOverviewSkeleton />
            ) : recent.length === 0 ? (
                <DashedEmptyRegion
                    className="min-h-[140px] border-0 bg-transparent py-4"
                    size="md"
                    icon={MessageSquare}
                    title="No feedback yet"
                    description="Submissions from users across institutes will appear here."
                />
            ) : (
                <ul className="space-y-2">
                    {recent.map(item => (
                        <li key={item._id}>
                            <button
                                type="button"
                                onClick={() => navigate(ROUTES.ADMIN_FEEDBACK)}
                                className="flex w-full items-start gap-3 rounded-lg border border-border/70 bg-surfaceAlt/25 p-3 text-left transition-colors hover:border-primary/25 hover:bg-primary/[0.03]"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="truncate text-sm font-medium text-text">{item.title}</p>
                                        <Badge variant={STATUS_VARIANT[item.status] ?? 'default'} size="sm">
                                            {item.status}
                                        </Badge>
                                    </div>
                                    <p className="mt-1 text-xs text-textSecondary">
                                        {item.type}
                                        {item.user?.name ? ` · ${item.user.name}` : ''}
                                        {' · '}
                                        {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                                    </p>
                                </div>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            </div>
        </div>
    );
}
