import { useState } from 'react';
import { ClipboardList, ChevronRight } from 'lucide-react';
import { RubricsViewer } from '../RubricsViewer';
import { DomDistribution } from '../DomDistribution';
import { Modal } from '../ui/Modal';
import { MobileDetailSheet } from '../ui/MobileDetailSheet';
import { useIsMobile } from '../../hooks/useIsMobile';
import { DomComponent } from '../../types/track';

interface GradingReferenceTriggerProps {
  components: DomComponent[];
  dom: {
    components: DomComponent[];
    gradingMode: 'internal-only' | 'internal-external';
    internalSplit?: number;
    externalSplit?: number;
  };
  className?: string;
}

/**
 * D9.2 — compact single-button entry point for the grading rubrics + mark
 * distribution, replacing the always-expanded `RubricsViewer` stack that
 * used to sit above the timeline on the student Assessment page (pushing it
 * off-center and out of the first viewport at every width). Same content as
 * before, just deferred behind a tap: a `Modal` at `lg:`+ (matches the app's
 * date-picker responsiveness breakpoint, R42) and a bottom `MobileDetailSheet`
 * drawer below it — never both mounted open at once.
 */
export function GradingReferenceTrigger({ components, dom, className }: GradingReferenceTriggerProps) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile(1024);

  const hasRubrics = components.some(c => c.rubricText?.trim() || c.rubricUrl?.trim());
  const hasDom = dom.components.length > 0;
  if (!hasRubrics && !hasDom) return null;

  const content = (
    <div className="space-y-6">
      {hasRubrics && <RubricsViewer components={components} />}
      {hasDom && <DomDistribution dom={dom} />}
    </div>
  );

  return (
    <div className={className}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left shadow-sm transition-colors hover:border-warning/40 hover:bg-surfaceAlt"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <ClipboardList className="w-4 h-4 text-warning shrink-0" />
          <span className="text-sm font-semibold text-text truncate">Grading rubrics &amp; mark distribution</span>
        </span>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>

      {isMobile ? (
        <MobileDetailSheet open={open} onOpenChange={setOpen} title="Grading rubrics & mark distribution">
          {content}
        </MobileDetailSheet>
      ) : (
        <Modal isOpen={open} onClose={() => setOpen(false)} title="Grading rubrics & mark distribution" size="lg">
          {content}
        </Modal>
      )}
    </div>
  );
}
