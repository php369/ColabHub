import { ReactNode } from 'react';
import { Button } from '../../../../../components/ui/Button';
import { GlassCard } from '../../../../../components/ui/GlassCard';
import { ChevronLeft, ChevronRight, Loader2, Lock } from 'lucide-react';

interface StepShellProps {
  title: string;
  description?: string;
  children: ReactNode;
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  saving?: boolean;
  readOnly?: boolean;
  readOnlyNote?: string;
  hideFooter?: boolean;
}

export function StepShell({
  title,
  description,
  children,
  onBack,
  onNext,
  nextLabel = 'Save & continue',
  saving,
  readOnly,
  readOnlyNote,
  hideFooter,
}: StepShellProps) {
  return (
    <GlassCard className="p-4 md:p-6 space-y-4 md:space-y-5" hoverEffect={false}>
      <div>
        <h3 className="text-base md:text-lg font-bold text-text">{title}</h3>
        {description && <p className="text-sm text-textSecondary mt-1">{description}</p>}
        {readOnly && (
          <div className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-textSecondary bg-surfaceAlt border border-border rounded-full px-3 py-1">
            <Lock className="w-3.5 h-3.5" />
            {readOnlyNote || 'Read-only'}
          </div>
        )}
      </div>

      <div>{children}</div>

      {!hideFooter && (
        <div className="flex items-center justify-between pt-4 border-t border-border">
          <div>
            {onBack && (
              <Button variant="ghost" onClick={onBack} type="button">
                <ChevronLeft className="w-4 h-4 mr-1" /> Back
              </Button>
            )}
          </div>
          {!readOnly && onNext && (
            <Button variant="primary" onClick={onNext} type="button" disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              {nextLabel}
              {!saving && <ChevronRight className="w-4 h-4 ml-1" />}
            </Button>
          )}
          {readOnly && onNext && (
            <Button variant="outline" onClick={onNext} type="button">
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          )}
        </div>
      )}
    </GlassCard>
  );
}
