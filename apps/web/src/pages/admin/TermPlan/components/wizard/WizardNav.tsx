import { cn } from '../../../../../lib/utils';
import { TOUCH_TARGET_CLASS } from '../../../../../components/ui/responsive';

export interface WizardStepDef {
  id: string;
  label: string;
}

interface WizardNavProps {
  steps: WizardStepDef[];
  current: string;
  onSelect: (id: string) => void;
}

export function WizardNav({ steps, current, onSelect }: WizardNavProps) {
  return (
    <nav className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible pb-2 md:pb-0 scrollbar-hide">
      {steps.map((step, idx) => (
        <button
          key={step.id}
          type="button"
          onClick={() => onSelect(step.id)}
          className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap text-left transition-colors shrink-0',
            TOUCH_TARGET_CLASS,
            current === step.id ? 'bg-primary/10 text-primary' : 'text-textSecondary hover:bg-surfaceAlt'
          )}
        >
          <span className={cn(
            'flex items-center justify-center w-5 h-5 rounded-full text-xs shrink-0',
            current === step.id ? 'bg-primary text-primary-foreground' : 'bg-surfaceAlt text-textSecondary'
          )}>
            {idx + 1}
          </span>
          {step.label}
        </button>
      ))}
    </nav>
  );
}
