import { useQuery } from '@tanstack/react-query';
import { CreditCard, Users, RotateCw } from 'lucide-react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { TrackCard } from './trackCard/TrackCard';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Badge } from '../../components/ui/Badge';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { formatPlanSeatLabel } from '../../utils/pricing';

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
 * Institute-admin home — the same institute-wide track card a coordinator
 * sees (no scope toggle; an institute admin isn't a supervising faculty
 * member), plus the two things only they can act on.
 */
export function InstituteAdminDashboard() {
    const { data, isLoading, isError, refetch } = useTrackHealth(true, 'total');

    if (isLoading) {
        return <SkeletonStatRow count={4} />;
    }

    if (isError) {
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
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <BillingSummaryCard />
                <RecentActivityCard />
            </div>
            <TrackCard data={data ?? null} scope="total" />
        </div>
    );
}

function BillingSummaryCard() {
    const { data: billing, isLoading } = useApiQuery<BillingStatusSummary>(
        queryKeys.billing.status(),
        () => api.get('/billing/status'),
        { staleTime: staleTimes.standard }
    );

    if (isLoading || !billing) return null;

    // /billing/status exposes the licensed seat limit and the expected student
    // count, but no actual seats-in-use figure — so this must never imply one.
    const seatLabel = formatPlanSeatLabel({
        plan: billing.plan,
        seatLimit: billing.seatLimit,
        expectedStudentCount: billing.expectedStudentCount,
    });
    const accessState = billing.accessState ?? 'active';
    const meta = ACCESS_STATE_META[accessState] ?? { label: accessState, variant: 'default' as const };

    return (
        <SurfaceCard static className="flex items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <CreditCard className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text">
                        {billing.plan === 'institution' ? 'Institution plan' : 'Standard plan'} · {seatLabel}
                    </p>
                    <p className="text-xs text-textSecondary">
                        {billing.nextBillingDate
                            ? `Renews ${new Date(billing.nextBillingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                            : 'No renewal date set'}
                    </p>
                </div>
            </div>
            <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
        </SurfaceCard>
    );
}

function RecentActivityCard() {
    // /control/users/stats returns its fields directly, without the usual
    // {success, data} envelope, so this bypasses useApiQuery's unwrap.
    const { data, isLoading } = useQuery<{ recentSignups: number }>({
        queryKey: queryKeys.control.userStats(),
        queryFn: async () => (await api.get('/control/users/stats')) as unknown as { recentSignups: number },
        staleTime: staleTimes.standard,
    });

    if (isLoading || !data) return null;

    return (
        <SurfaceCard static className="flex items-center gap-3 p-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Users className="h-4 w-4" />
            </div>
            <div>
                <p className="text-sm font-semibold text-text">
                    {data.recentSignups} new {data.recentSignups === 1 ? 'account' : 'accounts'} this week
                </p>
                <p className="text-xs text-textSecondary">Across your institute</p>
            </div>
        </SurfaceCard>
    );
}
