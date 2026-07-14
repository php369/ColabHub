import { useState } from 'react';
import { FileText, ExternalLink, ChevronDown, ChevronUp, ClipboardList } from 'lucide-react';
import { GlassCard, Badge } from './ui';
import { DomComponent } from '../types/track';

interface RubricsViewerProps {
  /** DOM components to show rubrics for — pass the full track DOM (sorted by order) or a single-item array */
  components: DomComponent[];
  /** Pre-expand this component's rubric (e.g. the one currently being graded) */
  defaultOpenKey?: string;
  className?: string;
}

/**
 * Read-only rubric viewer (P5, item 25). DOM-driven: renders whatever
 * components the track defines, with their admin-authored rubricText/
 * rubricUrl — no hardcoded component names. Used on the student home page
 * (visible from day one of term) and in the faculty grading modal.
 */
export function RubricsViewer({ components, defaultOpenKey, className }: RubricsViewerProps) {
  const [openKey, setOpenKey] = useState<string | undefined>(defaultOpenKey);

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
        <ClipboardList className="w-4 h-4 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Grading Rubrics</h3>
      </div>
      <div className="space-y-2">
        {withRubrics.map(component => {
          const isOpen = openKey === component.key;
          return (
            <GlassCard key={component.key} variant="subtle" className="p-4" hoverEffect={false}>
              <button
                type="button"
                onClick={() => setOpenKey(isOpen ? undefined : component.key)}
                className="w-full flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm text-slate-800 dark:text-slate-200">{component.name}</span>
                  <Badge className="text-[10px] capitalize">{component.kind}</Badge>
                </div>
                {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </button>
              {isOpen && (
                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                  {component.rubricText?.trim() && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{component.rubricText}</p>
                  )}
                  {component.rubricUrl?.trim() && (
                    <a
                      href={component.rubricUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <FileText className="w-3.5 h-3.5" /> View full rubric <ExternalLink className="w-3 h-3 opacity-60" />
                    </a>
                  )}
                </div>
              )}
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}
