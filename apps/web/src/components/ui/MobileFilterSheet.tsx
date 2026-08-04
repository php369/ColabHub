import { ReactNode, useState } from "react"
import { Check, X } from "lucide-react"
import { Sheet, SheetContent, SheetTitle } from "./Sheet"
import { Button } from "./Button"
import { TOUCH_TARGET_CLASS } from "./responsive"
import { cn } from "../../lib/utils"

export interface FilterOption {
  value: string
  label: string
}

export type FilterCategory =
  | { id: string; label: string; type: "radio"; value: string; onChange: (value: string) => void; options: FilterOption[] }
  | { id: string; label: string; type: "pill"; value: string[]; onChange: (value: string[]) => void; options: FilterOption[] }
  | { id: string; label: string; type: "custom"; render: () => ReactNode }

interface MobileFilterSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  categories: FilterCategory[]
  onApply?: () => void
  onClear?: () => void
  applyLabel?: string
  clearLabel?: string
}

/**
 * Two-column split-view filter drawer (D9): left sidebar lists filter
 * categories (Sort/Status/Role/etc.), right pane shows the active
 * category's options — not the desktop dropdowns re-rendered inside a
 * sheet (the earlier version of this component did that; replaced because
 * it was still "shrink until it fits," not a real interaction-model change).
 */
export function MobileFilterSheet({
  open,
  onOpenChange,
  title = "Filter",
  categories,
  onApply,
  onClear,
  applyLabel = "Apply Filters",
  clearLabel = "Clear Filters",
}: MobileFilterSheetProps) {
  const [activeCategoryId, setActiveCategoryId] = useState(categories[0]?.id)
  const activeCategory = categories.find((c) => c.id === activeCategoryId) ?? categories[0]

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        hideClose
        className="flex h-[70vh] flex-col gap-0 rounded-t-3xl border-t border-border bg-surface p-0"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <SheetTitle className="text-base font-bold text-text">{title}</SheetTitle>
          <button
            onClick={() => onOpenChange(false)}
            className={cn("flex items-center justify-center rounded-full text-textSecondary hover:bg-black/5 dark:hover:bg-white/10", TOUCH_TARGET_CLASS)}
            aria-label="Close filters"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="w-[38%] flex-shrink-0 overflow-y-auto border-r border-border bg-surfaceAlt/40 py-2">
            {categories.map((cat) => {
              const isActive = cat.id === activeCategory?.id
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={cn(
                    "relative flex w-full items-center px-4 py-3.5 text-left text-sm transition-colors min-h-[44px]",
                    isActive ? "font-bold text-primary bg-surface" : "font-medium text-textSecondary"
                  )}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-primary" aria-hidden="true" />
                  )}
                  {cat.label}
                </button>
              )
            })}
          </div>

          <div className="min-w-0 flex-1 overflow-y-auto px-4 py-3">
            {activeCategory?.type === "radio" && (
              <div className="space-y-1">
                {activeCategory.options.map((opt) => {
                  const selected = activeCategory.value === opt.value
                  return (
                    <button
                      key={opt.value}
                      onClick={() => activeCategory.onChange(opt.value)}
                      className={cn(
                        "flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm transition-colors",
                        selected ? "bg-primary/10 font-bold text-primary" : "text-text hover:bg-black/5 dark:hover:bg-white/5"
                      )}
                    >
                      {opt.label}
                      {selected && <Check className="w-4 h-4 flex-shrink-0" />}
                    </button>
                  )
                })}
              </div>
            )}

            {activeCategory?.type === "pill" && (
              <div className="flex flex-wrap gap-2">
                {activeCategory.options.map((opt) => {
                  const selected = activeCategory.value.includes(opt.value)
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        const next = selected
                          ? activeCategory.value.filter((v) => v !== opt.value)
                          : [...activeCategory.value, opt.value]
                        activeCategory.onChange(next)
                      }}
                      className={cn(
                        "min-h-[40px] rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                        selected ? "border-primary bg-primary/10 text-primary" : "border-border text-textSecondary"
                      )}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            )}

            {activeCategory?.type === "custom" && activeCategory.render()}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-surface px-5 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <Button variant="ghost" className="h-11" onClick={onClear}>
            {clearLabel}
          </Button>
          <Button variant="primary" className="h-11 flex-1" onClick={onApply}>
            {applyLabel}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
