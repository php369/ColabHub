import { type ReactNode } from 'react';
import { Mail, Check } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from './popover';
import { useCopyEmailPopover } from '../../hooks/ui/useCopyEmailPopover';
import { SUPPORT_EMAIL } from '../../utils/contact';
import { cn } from '../../utils/cn';

interface ContactPopoverButtonProps {
  children: ReactNode;
  className?: string;
}

/** How long the "Email copied" confirmation stays up before dismissing. */
const AUTO_HIDE_MS = 1000;

/**
 * VD9: the support-email confirmation lives in a popover anchored to the
 * trigger, not a corner toast — the trigger itself carries the answer to
 * "did that work" instead of sending the user's eyes elsewhere.
 *
 * Success is a single line that dismisses itself: the address is already on
 * the clipboard, so printing it again is noise. Failure is the one case that
 * still needs the address on screen, so that state persists.
 */
export function ContactPopoverButton({ children, className }: ContactPopoverButtonProps) {
  const { open, copyFailed, onOpenChange } = useCopyEmailPopover(AUTO_HIDE_MS);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" className={className}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        sideOffset={8}
        className={cn(
          'w-auto min-w-0 rounded-xl border-border bg-surface px-3 py-2 text-center shadow-lg',
          copyFailed && 'max-w-[220px] p-3'
        )}
      >
        <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-text">
          {copyFailed ? <Mail className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
          <span>{copyFailed ? 'Reach us at' : 'Email copied'}</span>
        </div>
        {copyFailed && <p className="mt-1 break-all font-mono text-[11px] text-textSecondary">{SUPPORT_EMAIL}</p>}
      </PopoverContent>
    </Popover>
  );
}
