import { IndianRupee, Building2, Users } from 'lucide-react';
import { FeaturedMetricTile } from './FeaturedMetricTile';
import { AdminFeedbackOverview } from './AdminFeedbackOverview';
import { AdminPromoOverview } from './AdminPromoOverview';
import { AdminOnboardingPanel } from './AdminOnboardingPanel';

interface PlatformOverviewSlice {
    revenue: { thisMonth: number; lastMonth: number };
    institutes: { active: number; newThisMonth: number };
    activeUsers: { weekly: number; monthly: number };
    onboardingFunnel: Array<{ stage: string; label: string; count: number }>;
}

interface AdminPlatformHeroProps {
    overview: PlatformOverviewSlice;
    formatRupees: (paise: number) => string;
}

/** Top global-admin home row — lively KPI + ops cards beside a narrow pipeline. */
export function AdminPlatformHero({ overview, formatRupees }: AdminPlatformHeroProps) {
    const revenueDelta = overview.revenue.thisMonth - overview.revenue.lastMonth;
    const revenueUp = revenueDelta >= 0;

    return (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-stretch">
            <div className="flex min-h-0 flex-col gap-4 xl:h-full">
                <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
                    <FeaturedMetricTile
                        icon={IndianRupee}
                        value={formatRupees(overview.revenue.thisMonth)}
                        label="Collected this month"
                        hint={`${formatRupees(overview.revenue.lastMonth)} last month`}
                        delta={revenueDelta !== 0
                            ? { value: `${revenueUp ? '+' : '−'}${formatRupees(Math.abs(revenueDelta))}`, positive: revenueUp }
                            : undefined}
                        accent="primary"
                    />
                    <FeaturedMetricTile
                        icon={Building2}
                        value={overview.institutes.active}
                        label="Live institutes"
                        hint={overview.institutes.newThisMonth > 0
                            ? `+${overview.institutes.newThisMonth} joined in 30 days`
                            : 'No new institutes this month'}
                        accent="success"
                    />
                    <FeaturedMetricTile
                        icon={Users}
                        value={overview.activeUsers.weekly}
                        label="Active this week"
                        hint={`${overview.activeUsers.monthly} active this month`}
                        accent="neutral"
                    />
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-5 lg:items-stretch">
                    <div className="flex lg:col-span-3">
                        <AdminFeedbackOverview className="h-full" />
                    </div>
                    <div className="flex lg:col-span-2">
                        <AdminPromoOverview className="h-full" />
                    </div>
                </div>
            </div>

            <AdminOnboardingPanel stages={overview.onboardingFunnel} />
        </div>
    );
}
