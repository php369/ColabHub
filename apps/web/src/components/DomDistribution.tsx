import { PieChart } from 'lucide-react';
import { Badge } from './ui/Badge';
import { Progress } from './ui/Progress';
import { SurfaceCard } from './ui/SurfaceCard';
import { DomComponent } from '../types/track';

interface DomDistributionProps {
  /** Full track DOM — components plus the internal/external grading split */
  dom: {
    components: DomComponent[];
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  className?: string;
  /** Shorter per-row detail text (`{weight}%` instead of `{marks} marks ·
   * {weight}% weight`) — for placement inside a narrower grid column (e.g.
   * beside the Home page's team card). Card padding/border stay the same
   * either way, matching whatever sibling card this sits next to. */
  compact?: boolean;
}

/**
 * Read-only distribution-of-marks (DOM) summary — what students and faculty
 * actually need on the home page day-to-day: which components make up the
 * grade and how the weight is split, not the grading rubric text. DOM-driven,
 * no hardcoded component names (mirrors RubricsViewer's approach). Single
 * `SurfaceCard` with the icon+title row inside it (matching the Home page's
 * other cards — Team/Faculty/Project — rather than a heading floating above
 * a separate card).
 */
export function DomDistribution({ dom, className, compact }: DomDistributionProps) {
  const components = dom.components.slice().sort((a, b) => a.order - b.order);
  if (components.length === 0) return null;

  const totalWeight = components.reduce((sum, c) => sum + c.convertedWeight, 0);

  return (
    <SurfaceCard static className={className ? `p-6 ${className}` : 'p-6'}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-4">
        <PieChart className="w-4 h-4 text-primary shrink-0" />
        <h3 className="text-sm font-semibold text-text">Mark Distribution</h3>
        {dom.gradingMode === 'internal-external' && (
          <span className="text-xs text-textSecondary sm:ml-auto">
            Internal {dom.internalSplit ?? 0}% · External {dom.externalSplit ?? 0}%
          </span>
        )}
      </div>
      <div className="space-y-3">
        {components.map(component => {
          const share = totalWeight > 0 ? (component.convertedWeight / totalWeight) * 100 : 0;
          return (
            <div key={component.key}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-sm text-text truncate">{component.name}</span>
                  <Badge size="sm" className="text-[10px] capitalize shrink-0">{component.kind}</Badge>
                </div>
                <span className="text-xs text-textSecondary shrink-0">
                  {compact
                    ? `${component.convertedWeight}%`
                    : `${component.conductedMarks} marks · ${component.convertedWeight}% weight`}
                </span>
              </div>
              <Progress value={share} max={100} className="h-1.5" variant="primary" />
            </div>
          );
        })}
      </div>
    </SurfaceCard>
  );
}
