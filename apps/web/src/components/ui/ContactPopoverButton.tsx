import { useState, type ReactNode } from 'react';
import { Mail, Check } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from './popover';
import { SUPPORT_EMAIL } from '../../utils/contact';
import { cn } from '../../utils/cn';

interface ContactPopoverButtonProps {
  children: ReactNode;
  className?: string;
}

/**
 * VD9: the support-email confirmation lives in a popover anchored to the
 * trigger, not a corner toast — the trigger itself carries the answer to
 * "did that work" instead of sending the user's eyes elsewhere.
 */
export function ContactPopoverButton({ children, className }: ContactPopoverButtonProps) {
  const [open, setOpen] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    navigator.clipboard.writeText(SUPPORT_EMAIL).then(
      () => setCopyFailed(false),
      () => setCopyFailed(true)
    );
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" className={className}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        sideOffset={8}
        className="w-auto min-w-0 max-w-[220px] rounded-xl border-border bg-surface p-3 text-center shadow-lg"
      >
        <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-text">
          {copyFailed ? <Mail className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
          <span>{copyFailed ? 'Reach us at' : 'Copied to clipboard'}</span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-textSecondary break-all">{SUPPORT_EMAIL}</p>
      </PopoverContent>
    </Popover>
  );
}
