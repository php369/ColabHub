import { BarChart3 } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { DomComponent } from '../../../types/track';
import { SurfaceCard } from './SurfaceCard';

interface TrackDomCardProps {
    dom: {
        components: DomComponent[];
        gradingMode: 'internal-only' | 'internal-external';
        internalSplit?: number;
        externalSplit?: number;
    };
}

const SEGMENT_OPACITY = [1, 0.72, 0.52, 0.38, 0.28];

/** Dashboard mark-distribution card — stacked bar + compact component rows. */
export function TrackDomCard({ dom }: TrackDomCardProps) {
    const components = dom.components.slice().sort((a, b) => a.order - b.order);
    if (components.length === 0) return null;

    const totalWeight = components.reduce((sum, c) => sum + c.convertedWeight, 0);

    return (
        <SurfaceCard static className="flex h-full flex-col">
            <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <BarChart3 className="h-4 w-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-text">Mark distribution</h3>
                        <p className="text-xs text-textSecondary">{components.length} components · 100% weight</p>
                    </div>
                </div>
                {dom.gradingMode === 'internal-external' && (
                    <div className="shrink-0 text-right text-[10px] font-medium leading-relaxed text-textSecondary">
                        <span className="block">Int {dom.internalSplit ?? 0}%</span>
                        <span className="block">Ext {dom.externalSplit ?? 0}%</span>
                    </div>
                )}
            </div>

            <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-border">
                {components.map((component, i) => {
                    const share = totalWeight > 0 ? (component.convertedWeight / totalWeight) * 100 : 0;
                    return (
                        <div
                            key={component.key}
                            className="h-full bg-primary transition-all"
                            style={{
                                width: `${share}%`,
                                opacity: SEGMENT_OPACITY[i % SEGMENT_OPACITY.length],
                            }}
                            title={`${component.name} (${component.convertedWeight}%)`}
                        />
                    );
                })}
            </div>

            <ul className="space-y-2">
                {components.map((component, i) => (
                    <li
                        key={component.key}
                        className="flex items-center gap-2 rounded-md border border-border/60 bg-surfaceAlt/40 px-2.5 py-2"
                    >
                        <span
                            className="h-2 w-2 shrink-0 rounded-full bg-primary"
                            style={{ opacity: SEGMENT_OPACITY[i % SEGMENT_OPACITY.length] }}
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-text">
                            {component.name}
                        </span>
                        <span
                            className={cn(
                                'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                                component.kind === 'internal'
                                    ? 'bg-primary/10 text-primary'
                                    : 'bg-surfaceAlt text-textSecondary'
                            )}
                        >
                            {component.kind}
                        </span>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-text">
                            {component.convertedWeight}%
                        </span>
                    </li>
                ))}
            </ul>
        </SurfaceCard>
    );
}
