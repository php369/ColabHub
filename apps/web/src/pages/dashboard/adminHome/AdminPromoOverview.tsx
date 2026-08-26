import { ArrowRight, Percent, Ticket } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../utils/api';
import { useApiQuery } from '../../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../../lib/queryKeys';
import { ROUTES } from '../../../utils/constants';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/skeleton';
import { DashedEmptyRegion } from '../../../components/ui/DashedEmptyRegion';
import { cn } from '../../../utils/cn';

interface PromoCodeRow {
    _id: string;
    code: string;
    discountType: 'percent' | 'flat';
    discountValue: number;
    maxUses?: number;
    usedCount: number;
    expiresAt?: string;
    active: boolean;
    closedToNew?: boolean;
}

function formatDiscount(code: PromoCodeRow): string {
    return code.discountType === 'percent'
        ? `${code.discountValue}% off`
        : `₹${(code.discountValue / 100).toLocaleString('en-IN')} off`;
}

function isOpenPromo(code: PromoCodeRow): boolean {
    if (!code.active) return false;
    if (code.closedToNew) return false;
    if (code.expiresAt && new Date(code.expiresAt).getTime() < Date.now()) return false;
    if (code.maxUses !== undefined && code.usedCount >= code.maxUses) return false;
    return true;
}

function PromoOverviewSkeleton() {
    return (
        <div className="space-y-2">
            {[1, 2].map(i => (
                <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
        </div>
    );
}

/** Active promo codes strip for global admin home. */
export function AdminPromoOverview({ className }: { className?: string }) {
    const navigate = useNavigate();
    const query = useApiQuery<{ promoCodes: PromoCodeRow[] }>(
        queryKeys.admin.promoCodes(),
        () => api.get('/promo-codes'),
        { staleTime: staleTimes.standard }
    );

    const active = (query.data?.promoCodes ?? []).filter(isOpenPromo).slice(0, 3);

    return (
        <div className={cn('flex h-full w-full flex-col rounded-xl border border-border bg-surface p-4 sm:p-5', className)}>
            <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warning/12 text-warning">
                        <Percent className="h-4 w-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-text">Active promo codes</h3>
                        <p className="text-xs text-textSecondary">
                            {query.isLoading ? 'Loading…' : `${active.length} open for redemption`}
                        </p>
                    </div>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 shrink-0 gap-1 text-xs"
                    onClick={() => navigate(ROUTES.ADMIN_PROMO_CODES)}
                >
                    Manage
                    <ArrowRight className="h-3.5 w-3.5" />
                </Button>
            </div>

            <div className="min-h-0 flex-1">
            {query.isLoading ? (
                <PromoOverviewSkeleton />
            ) : active.length === 0 ? (
                <DashedEmptyRegion
                    className="min-h-[140px] border-0 bg-transparent py-4"
                    size="md"
                    icon={Ticket}
                    title="No open promos"
                    description="Create a code on the promo codes page when you need one."
                    action={
                        <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.ADMIN_PROMO_CODES)}>
                            Go to promo codes
                        </Button>
                    }
                />
            ) : (
                <ul className="space-y-2">
                    {active.map(code => (
                        <li key={code._id}>
                            <button
                                type="button"
                                onClick={() => navigate(ROUTES.ADMIN_PROMO_CODES)}
                                className="flex w-full items-center justify-between gap-3 rounded-lg border border-border/70 bg-surfaceAlt/25 px-3 py-2.5 text-left transition-colors hover:border-warning/30 hover:bg-warning/[0.04]"
                            >
                                <div className="min-w-0">
                                    <p className="font-mono text-sm font-bold tracking-wide text-text">{code.code}</p>
                                    <p className="text-xs text-textSecondary">{formatDiscount(code)}</p>
                                </div>
                                <Badge variant="success" size="sm" className="shrink-0">
                                    {code.usedCount}{code.maxUses ? `/${code.maxUses}` : ''} used
                                </Badge>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            </div>
        </div>
    );
}
