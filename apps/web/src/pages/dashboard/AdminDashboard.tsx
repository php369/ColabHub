import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    IndianRupee, Building2, Users, ChevronRight, RotateCw, TrendingUp, TrendingDown,
    AlertTriangle, CalendarRange,
} from 'lucide-react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { useInstituteFleetStats } from '../../hooks/useInstituteFleetStats';
import { TrackCard } from './trackCard/TrackCard';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Badge } from '../../components/ui/Badge';
import { Reveal } from '../../components/ui/Reveal';
import { SkeletonStatRow } from '../../components/ui/skeletons';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { InstituteSelect } from '../../components/admin/InstituteSelect';

interface PlatformOverview {
    revenue: { thisMonth: number; lastMonth: number };
    institutes: { active: number; newThisMonth: number };
    activeUsers: { weekly: number; monthly: number };
    needsAttention: Array<{ instituteId: string; name: string; accessState: string; label: string }>;
    onboardingFunnel: Array<{ stage: string; label: string; count: number }>;
}

/** Paise → a compact rupee string. */
function formatRupees(paise: number): string {
    const rupees = paise / 100;
    if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
    if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1)}k`;
    return `₹${Math.round(rupees)}`;
}

/**
 * Global admin home — the platform as a business: money, growth, which
 * institutes need attention, and where new ones are stuck. Per-institute
 * detail sits below behind a picker.
 */
export function AdminDashboard() {
    const navigate = useNavigate();
    const [instituteId, setInstituteId] = useState<string | undefined>(undefined);

    const overviewQuery = useApiQuery<PlatformOverview>(
        queryKeys.admin.platformOverview(),
        () => api.get('/institutes/admin/platform-overview'),
        { staleTime: staleTimes.standard }
    );
    const { stats: fleet, loading: fleetLoading } = useInstituteFleetStats();

    // The page-level picker drives the institute card; default to the first.
    const selectedInstituteId = instituteId ?? fleet[0]?.instituteId;
    const selected = fleet.find(f => f.instituteId === selectedInstituteId);
    const trackHealth = useTrackHealth(!!selectedInstituteId, 'total', selectedInstituteId);

    if (overviewQuery.isLoading || fleetLoading) {
        return <SkeletonStatRow count={3} />;
    }

    if (overviewQuery.isError) {
        return (
            <EmptyState
                variant="error"
                title="Couldn't load platform data"
                description="We couldn't reach the data server."
                action={
                    <Button onClick={() => overviewQuery.refetch()} className="gap-2">
                        <RotateCw className="w-4 h-4" /> Retry
                    </Button>
                }
            />
        );
    }

    const overview = overviewQuery.data;
    if (!overview) return null;

    const revenueDelta = overview.revenue.thisMonth - overview.revenue.lastMonth;
    const revenueUp = revenueDelta >= 0;

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {/* Money and growth */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                <Reveal>
                    <SurfaceCard static className="p-5">
                        <div className="mb-3 flex items-center justify-between">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <IndianRupee className="h-4 w-4" />
                            </div>
                            <span className={`inline-flex items-center gap-1 text-xs font-medium ${revenueUp ? 'text-success' : 'text-error'}`}>
                                {revenueUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                                {formatRupees(Math.abs(revenueDelta))}
                            </span>
                        </div>
                        <p className="font-heading text-2xl font-bold tabular-nums text-text sm:text-3xl">
                            {formatRupees(overview.revenue.thisMonth)}
                        </p>
                        <p className="mt-1 text-xs text-textSecondary">
                            Collected this month · {formatRupees(overview.revenue.lastMonth)} last month
                        </p>
                    </SurfaceCard>
                </Reveal>

                <Reveal delay={50}>
                    <SurfaceCard static className="p-5">
                        <div className="mb-3 flex items-center justify-between">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Building2 className="h-4 w-4" />
                            </div>
                            {overview.institutes.newThisMonth > 0 && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                                    <TrendingUp className="h-3.5 w-3.5" />
                                    +{overview.institutes.newThisMonth}
                                </span>
                            )}
                        </div>
                        <p className="font-heading text-2xl font-bold tabular-nums text-text sm:text-3xl">
                            {overview.institutes.active}
                        </p>
                        <p className="mt-1 text-xs text-textSecondary">
                            Live institutes · {overview.institutes.newThisMonth} joined in 30 days
                        </p>
                    </SurfaceCard>
                </Reveal>

                <Reveal delay={100}>
                    <SurfaceCard static className="p-5">
                        <div className="mb-3 flex items-center justify-between">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Users className="h-4 w-4" />
                            </div>
                        </div>
                        <p className="font-heading text-2xl font-bold tabular-nums text-text sm:text-3xl">
                            {overview.activeUsers.weekly}
                        </p>
                        {/* lastSeen is written at login, so this is sign-ins, not sessions. */}
                        <p className="mt-1 text-xs text-textSecondary">
                            Signed in this week · {overview.activeUsers.monthly} this month
                        </p>
                    </SurfaceCard>
                </Reveal>
            </div>

            {/* Institutes needing attention */}
            {overview.needsAttention.length > 0 && (
                <section>
                    <h2 className="mb-3 flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-text">
                        <AlertTriangle className="h-4 w-4 text-warning" />
                        Needs attention
                    </h2>
                    <div className="space-y-2">
                        {overview.needsAttention.map(item => (
                            <SurfaceCard
                                key={item.instituteId}
                                className="flex cursor-pointer items-center justify-between gap-4 p-4"
                                onClick={() => navigate('/dashboard/admin/institutes')}
                            >
                                <div className="flex min-w-0 items-center gap-3">
                                    <Building2 className="h-4 w-4 shrink-0 text-textSecondary" />
                                    <p className="truncate text-sm font-medium text-text">{item.name}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <Badge
                                        variant={item.accessState === 'suspended-non-payment' ? 'error' : 'warning'}
                                        size="sm"
                                    >
                                        {item.label}
                                    </Badge>
                                    <ChevronRight className="h-4 w-4 text-textSecondary" />
                                </div>
                            </SurfaceCard>
                        ))}
                    </div>
                </section>
            )}

            {/* Sign-up funnel */}
            <section>
                <h2 className="mb-3 font-heading text-lg font-bold tracking-tight text-text">Sign-up pipeline</h2>
                <SurfaceCard static className="p-5">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        {overview.onboardingFunnel.map((stage, i) => (
                            <div key={stage.stage} className="flex items-center gap-2 sm:gap-3">
                                <div className="text-center">
                                    <p className="font-heading text-xl font-bold tabular-nums text-text">{stage.count}</p>
                                    <p className="text-[11px] text-textSecondary">{stage.label}</p>
                                </div>
                                {i < overview.onboardingFunnel.length - 1 && (
                                    <ChevronRight className="h-4 w-4 shrink-0 text-textSecondary/50" />
                                )}
                            </div>
                        ))}
                    </div>
                </SurfaceCard>
            </section>

            {/* Per-institute detail */}
            <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-heading text-lg font-bold tracking-tight text-text">Institute detail</h2>
                    <div className="flex items-center gap-2">
                        <InstituteSelect
                            institutes={fleet.map(f => ({
                                _id: f.instituteId,
                                name: f.name,
                                shortName: f.shortName,
                                emailDomains: [],
                            }))}
                            value={selectedInstituteId ?? null}
                            onChange={setInstituteId}
                            className="h-9 w-[200px] bg-surface"
                        />
                        <button
                            onClick={() => navigate('/dashboard/admin/institutes')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                            Manage <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>

                {selected && (
                    <div className="mb-4 grid grid-cols-3 gap-3">
                        <SurfaceCard static className="p-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 font-semibold text-text">
                                <Users className="h-3.5 w-3.5 text-textSecondary" />
                                {selected.userCount}
                            </div>
                            <p className="mt-0.5 text-[11px] text-textSecondary">Users</p>
                        </SurfaceCard>
                        <SurfaceCard static className="p-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 font-semibold text-text">
                                <CalendarRange className="h-3.5 w-3.5 text-textSecondary" />
                                {selected.activeTermCount}
                            </div>
                            <p className="mt-0.5 text-[11px] text-textSecondary">Active terms</p>
                        </SurfaceCard>
                        <SurfaceCard static className="p-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 font-semibold text-text">
                                <TrendingUp className="h-3.5 w-3.5 text-textSecondary" />
                                {selected.recentSignups}
                            </div>
                            <p className="mt-0.5 text-[11px] text-textSecondary">New this week</p>
                        </SurfaceCard>
                    </div>
                )}

                {trackHealth.isLoading
                    ? <SkeletonStatRow count={2} />
                    : <TrackCard data={trackHealth.data ?? null} scope="total" />}
            </section>
        </div>
    );
}
