import { ReactNode } from "react"
import { X } from "lucide-react"
import { Sheet, SheetContent, SheetTitle } from "./Sheet"
import { TOUCH_TARGET_CLASS } from "./responsive"
import { cn } from "../../lib/utils"

interface MobileDetailSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  children: ReactNode
  footer?: ReactNode
}

/**
 * Full-detail bottom sheet for tapping a compact mobile list row (D9) —
 * these rows only have room for a few key fields, so anything that got
 * ellipsis-truncated to fit needs somewhere to be shown in full. Dumb
 * children-slot wrapper on purpose: each module's "what counts as complete
 * information" differs, so the layout stays a per-module concern instead of
 * living inside this shared shell.
 */
export function MobileDetailSheet({ open, onOpenChange, title, children, footer }: MobileDetailSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        hideClose
        className="flex h-[85vh] flex-col gap-0 rounded-t-3xl border-t border-border bg-surface p-0"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          {title ? <SheetTitle className="text-base font-bold text-text truncate pr-3">{title}</SheetTitle> : <span />}
          <button
            onClick={() => onOpenChange(false)}
            className={cn("flex flex-shrink-0 items-center justify-center rounded-full text-textSecondary hover:bg-black/5 dark:hover:bg-white/10", TOUCH_TARGET_CLASS)}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface px-5 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
