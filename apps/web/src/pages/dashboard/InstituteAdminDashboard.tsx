import { useQuery } from '@tanstack/react-query';
import { CreditCard, Users, RotateCw } from 'lucide-react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { TrackCard } from './trackCard/TrackCard';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { formatPlanSeatLabel } from '../../utils/pricing';
import {
    CompactCardSkeleton,
    InstituteAdminHomeSkeleton,
    TrackCardSkeleton,
} from './homeSkeletons';
import { cn } from '../../utils/cn';

interface BillingStatusSummary {
    plan?: 'standard' | 'institution';
    seatLimit?: number;
    expectedStudentCount?: { min: number; max: number };
    accessState?: string;
    nextBillingDate?: string;
}

const ACCESS_STATE_META: Record<string, { label: string; variant: 'default' | 'success' | 'warning' | 'error' }> = {
    active: { label: 'Active', variant: 'success' },
    'frozen-pending-dns': { label: 'Awaiting DNS setup', variant: 'warning' },
    overdue: { label: 'Payment overdue', variant: 'warning' },
    'suspended-non-payment': { label: 'Suspended — unpaid', variant: 'error' },
    cancelled: { label: 'Cancelled', variant: 'default' },
};

/**
 * Institute-admin home — billing + activity strip, then institute-wide track card.
 */
export function InstituteAdminDashboard() {
    const { data, isLoading, isError, refetch } = useTrackHealth(true, 'total');

    if (isLoading && !data) {
        return <InstituteAdminHomeSkeleton />;
    }

    if (isError && !data) {
        return (
            <EmptyState
                variant="error"
                title="Couldn't load track health"
                description="We couldn't reach the data server."
                action={
                    <Button onClick={() => refetch()} className="gap-2">
                        <RotateCw className="w-4 h-4" /> Retry
                    </Button>
                }
            />
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500 motion-reduce:animate-none">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <BillingSummaryCard />
                <RecentActivityCard />
            </div>

            {isLoading
                ? <TrackCardSkeleton />
                : <TrackCard data={data ?? null} scope="total" />}
        </div>
    );
}

function BillingSummaryCard() {
    const { data: billing, isLoading, isError, refetch } = useApiQuery<BillingStatusSummary>(
        queryKeys.billing.status(),
        () => api.get('/billing/status'),
        { staleTime: staleTimes.standard }
    );

    if (isLoading) return <CompactCardSkeleton />;

    if (isError || !billing) {
        return (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-surface/40 px-4 py-3">
                <p className="text-xs text-textSecondary">Couldn't load billing status</p>
                <Button variant="ghost" size="sm" onClick={() => refetch()} className="h-7 gap-1 text-xs">
                    <RotateCw className="h-3 w-3" /> Retry
                </Button>
            </div>
        );
    }

    const seatLabel = formatPlanSeatLabel({
        plan: billing.plan,
        seatLimit: billing.seatLimit,
        expectedStudentCount: billing.expectedStudentCount,
    });
    const accessState = billing.accessState ?? 'active';
    const meta = ACCESS_STATE_META[accessState] ?? { label: accessState, variant: 'default' as const };

    return (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <CreditCard className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text">
                        {billing.plan === 'institution' ? 'Institution plan' : 'Standard plan'} · {seatLabel}
                    </p>
                    <p className="text-[11px] text-textSecondary">
                        {billing.nextBillingDate
                            ? `Renews ${new Date(billing.nextBillingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                            : 'No renewal date set'}
                    </p>
                </div>
            </div>
            <Badge variant={meta.variant} size="sm" className="shrink-0">{meta.label}</Badge>
        </div>
    );
}

function RecentActivityCard() {
    const { data, isLoading, isError, refetch } = useQuery<{ recentSignups: number }>({
        queryKey: queryKeys.control.userStats(),
        queryFn: async () => (await api.get('/control/users/stats')) as unknown as { recentSignups: number },
        staleTime: staleTimes.standard,
    });

    if (isLoading) return <CompactCardSkeleton />;

    if (isError || !data) {
        return (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-surface/40 px-4 py-3">
                <p className="text-xs text-textSecondary">Couldn't load recent activity</p>
                <Button variant="ghost" size="sm" onClick={() => refetch()} className="h-7 gap-1 text-xs">
                    <RotateCw className="h-3 w-3" /> Retry
                </Button>
            </div>
        );
    }

    return (
        <div className={cn('flex items-center gap-2.5 rounded-lg border border-border bg-surface px-4 py-3')}>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Users className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
                <p className="text-sm font-semibold text-text">
                    {data.recentSignups} new {data.recentSignups === 1 ? 'account' : 'accounts'} this week
                </p>
                <p className="text-[11px] text-textSecondary">Across your institute</p>
            </div>
        </div>
    );
}
