import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Building2, ChevronRight, RotateCw, TrendingUp,
    AlertTriangle, CalendarRange, GraduationCap, FolderKanban, CreditCard, Users,
} from 'lucide-react';
import { api } from '../../utils/api';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { useApiQuery } from '../../hooks/api/useApiQuery';
import { useTrackHealth } from '../../hooks/api/useTrackHealth';
import { useInstituteFleetStats } from '../../hooks/useInstituteFleetStats';
import { TrackCard } from './trackCard/TrackCard';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { Badge } from '../../components/ui/Badge';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';
import { InstituteSelect } from '../../components/admin/InstituteSelect';
import { formatPlanSeatLabel } from '../../utils/pricing';
import { AdminHomeSkeleton, AdminInstituteDetailSkeleton, TrackCardSkeleton } from './homeSkeletons';
import { Skeleton } from '../../components/ui/skeleton';
import { AdminPlatformHero, InstituteMetricGrid } from './adminHome';

interface PlatformOverview {
    revenue: { thisMonth: number; lastMonth: number };
    institutes: { active: number; newThisMonth: number };
    activeUsers: { weekly: number; monthly: number };
    needsAttention: Array<{ instituteId: string; name: string; accessState: string; label: string }>;
    onboardingFunnel: Array<{ stage: string; label: string; count: number }>;
}

const ACCESS_STATE_LABELS: Record<string, string> = {
    active: 'Active',
    'frozen-pending-dns': 'Awaiting DNS',
    overdue: 'Overdue',
    'suspended-non-payment': 'Suspended',
    cancelled: 'Cancelled',
};

/** Paise → a compact rupee string. */
function formatRupees(paise: number): string {
    const rupees = paise / 100;
    if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
    if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1)}k`;
    return `₹${Math.round(rupees)}`;
}

/**
 * Global admin home — platform overview hero, then per-institute detail.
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

    const selectedInstituteId = instituteId ?? fleet[0]?.instituteId;
    const selected = fleet.find(f => f.instituteId === selectedInstituteId);
    const trackHealth = useTrackHealth(!!selectedInstituteId, 'total', selectedInstituteId);

    if (overviewQuery.isLoading && !overviewQuery.data) {
        return <AdminHomeSkeleton />;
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

    const planLabel = selected
        ? formatPlanSeatLabel({ plan: selected.plan, seatLimit: selected.seatLimit })
        : '';
    const planName = selected?.plan === 'institution' ? 'Institution' : selected?.plan === 'standard' ? 'Standard' : 'No plan';

    return (
        <div className="space-y-8 animate-in fade-in duration-500 motion-reduce:animate-none">
            <AdminPlatformHero overview={overview} formatRupees={formatRupees} />

            {overview.needsAttention.length > 0 && (
                <section>
                    <h2 className="mb-3 flex items-center gap-2 font-heading text-base font-bold tracking-tight text-text">
                        <AlertTriangle className="h-4 w-4 text-warning" />
                        Needs attention
                    </h2>
                    <div className="space-y-2">
                        {overview.needsAttention.map(item => (
                            <SurfaceCard
                                key={item.instituteId}
                                className="flex cursor-pointer items-center justify-between gap-4 p-3.5"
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

            <section>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-heading text-lg font-bold tracking-tight text-text">
                        Institute detail
                    </h2>
                    {!fleetLoading && fleet.length > 0 ? (
                        <InstituteSelect
                            institutes={fleet.map(f => ({
                                _id: f.instituteId,
                                name: f.name,
                                shortName: f.shortName,
                                emailDomains: [],
                            }))}
                            value={selectedInstituteId ?? null}
                            onChange={setInstituteId}
                            className="h-9 w-[min(100%,240px)] bg-surface"
                        />
                    ) : fleetLoading ? (
                        <Skeleton className="h-9 w-[min(100%,240px)] rounded-lg" />
                    ) : null}
                </div>

                {fleetLoading ? (
                    <AdminInstituteDetailSkeleton includeHeader={false} />
                ) : fleet.length === 0 ? (
                    <DashedEmptyRegion
                        icon={Building2}
                        title="No institutes yet"
                        description="Once an institute completes onboarding, its track timeline and progress will show here."
                    />
                ) : selected ? (
                    <>
                        <InstituteMetricGrid
                            className="mb-5"
                            metrics={[
                                { icon: Users, value: selected.userCount, label: 'Users' },
                                { icon: CalendarRange, value: selected.activeTermCount, label: 'Active terms' },
                                { icon: GraduationCap, value: selected.activeTrackCount, label: 'Active tracks' },
                                { icon: FolderKanban, value: selected.projectCount, label: 'Total projects' },
                                { icon: TrendingUp, value: selected.recentSignups, label: 'New this week' },
                                {
                                    icon: CreditCard,
                                    value: planName,
                                    label: planLabel || 'No seat cap set',
                                    hint: selected.accessState
                                        ? ACCESS_STATE_LABELS[selected.accessState] ?? selected.accessState
                                        : undefined,
                                },
                            ]}
                        />

                        {trackHealth.isLoading
                            ? <TrackCardSkeleton />
                            : trackHealth.isError
                                ? (
                                    <DashedEmptyRegion
                                        variant="error"
                                        title="Couldn't load track data"
                                        description="Try refreshing — the institute overview above is still available."
                                        action={
                                            <Button variant="secondary" size="sm" onClick={() => trackHealth.refetch()} className="gap-2">
                                                <RotateCw className="h-3.5 w-3.5" /> Retry
                                            </Button>
                                        }
                                    />
                                )
                                : <TrackCard data={trackHealth.data ?? null} scope="total" />}
                    </>
                ) : null}
            </section>
        </div>
    );
}
