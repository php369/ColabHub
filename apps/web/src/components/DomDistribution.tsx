import { PieChart } from 'lucide-react';
import { GlassCard, Badge, Progress } from './ui';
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
}

/**
 * Read-only distribution-of-marks (DOM) summary — what students and faculty
 * actually need on the home page day-to-day: which components make up the
 * grade and how the weight is split, not the grading rubric text. DOM-driven,
 * no hardcoded component names (mirrors RubricsViewer's approach).
 */
export function DomDistribution({ dom, className }: DomDistributionProps) {
  const components = dom.components.slice().sort((a, b) => a.order - b.order);
  if (components.length === 0) return null;

  const totalWeight = components.reduce((sum, c) => sum + c.convertedWeight, 0);

  return (
    <div className={className}>
      <div className="flex items-center gap-2 mb-3">
        <PieChart className="w-4 h-4 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Mark Distribution</h3>
        {dom.gradingMode === 'internal-external' && (
          <span className="text-xs text-slate-500 dark:text-slate-400 ml-auto">
            Internal {dom.internalSplit ?? 0}% · External {dom.externalSplit ?? 0}%
          </span>
        )}
      </div>
      <GlassCard variant="subtle" className="p-4" hoverEffect={false}>
        <div className="space-y-3">
          {components.map(component => {
            const share = totalWeight > 0 ? (component.convertedWeight / totalWeight) * 100 : 0;
            return (
              <div key={component.key}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-sm text-slate-800 dark:text-slate-200 truncate">{component.name}</span>
                    <Badge size="sm" className="text-[10px] capitalize shrink-0">{component.kind}</Badge>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    {component.conductedMarks} marks · {component.convertedWeight}% weight
                  </span>
                </div>
                <Progress value={share} max={100} className="h-1.5" />
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}
