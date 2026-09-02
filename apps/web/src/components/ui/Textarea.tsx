import * as React from "react"
import { cn } from "../../lib/utils"
import { Label } from "./label"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
  helperText?: string
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, ...props }, ref) => {

    // Base Shadcn Textarea Styles
    const textareaClasses = cn(
      "flex min-h-[80px] w-full rounded-md border border-input bg-surface px-3 py-2 text-sm placeholder:text-muted-foreground outline-none transition-colors focus:outline-none focus:ring-0 focus:ring-offset-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40 focus-visible:ring-offset-0 focus-visible:border-primary disabled:cursor-not-allowed disabled:opacity-50",
      error && "border-error focus-visible:ring-error",
      className
    )

    if (!label && !error && !helperText) {
      return (
        <textarea
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          data-form-type="other"
          className={textareaClasses}
          ref={ref}
          {...props}
        />
      )
    }

    return (
      <div className="space-y-2">
        {label && <Label>{label}</Label>}
        <textarea
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          data-form-type="other"
          className={textareaClasses}
          ref={ref}
          {...props}
        />
        {error && (
          <p className="text-sm font-medium text-error">{error}</p>
        )}
        {helperText && !error && (
          <p className="text-sm text-textSecondary">{helperText}</p>
        )}
      </div>
    )
  }
)
Textarea.displayName = "Textarea"

export { Textarea }
