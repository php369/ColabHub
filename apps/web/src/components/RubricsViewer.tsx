import { FileText, ExternalLink, ClipboardList } from 'lucide-react';
import { Badge } from './ui/Badge';
import { SurfaceCard } from './ui/SurfaceCard';
import { DomComponent } from '../types/track';

interface RubricsViewerProps {
  /** DOM components to show rubrics for — pass the full track DOM (sorted by order) or a single-item array */
  components: DomComponent[];
  className?: string;
}

/**
 * Read-only rubric viewer (P5, item 25). DOM-driven: renders whatever
 * components the track defines, with their admin-authored rubricText/
 * rubricUrl — no hardcoded component names. Used on the student home page
 * (visible from day one of term) and in the faculty grading modal.
 *
 * Every component's rubric is listed out directly (no per-item
 * expand/collapse) — a rubric is exactly the kind of content a student or
 * faculty member is here to read, so hiding it behind a click added friction
 * without saving meaningful space.
 */
export function RubricsViewer({ components, className }: RubricsViewerProps) {
  const withRubrics = components
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter(c => c.rubricText?.trim() || c.rubricUrl?.trim());

  if (withRubrics.length === 0) {
    return null;
  }

  return (
    <div className={className}>
      <div className="flex items-center gap-2 mb-3">
        <ClipboardList className="w-4 h-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold text-text">Grading Rubrics</h3>
      </div>
      <div className="space-y-3">
        {withRubrics.map(component => (
          <SurfaceCard key={component.key} static className="bg-surfaceAlt p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="font-medium text-sm text-text">{component.name}</span>
              <Badge className="text-[10px] capitalize">{component.kind}</Badge>
            </div>
            <div className="space-y-2">
              {component.rubricText?.trim() && (
                <p className="text-sm text-textSecondary whitespace-pre-wrap">{component.rubricText}</p>
              )}
              {component.rubricUrl?.trim() && (
                <a
                  href={component.rubricUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <FileText className="w-3.5 h-3.5" /> View full rubric <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              )}
            </div>
          </SurfaceCard>
        ))}
      </div>
    </div>
  );
}
