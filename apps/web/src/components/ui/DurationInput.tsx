import { useState } from "react"
import { Input } from "./Input"
import { cn } from "../../utils/cn"

interface DurationInputProps {
  /** Total duration in minutes — the single source of truth passed back on every change. */
  value: number
  onChange: (minutes: number) => void
  className?: string
  min?: number
  max?: number
}

const MIN_MINUTES = 5
const MAX_MINUTES = 480

/** Compact duration field: a number input plus a minutes/hours unit toggle, always emitting total minutes. */
export function DurationInput({ value, onChange, className, min = MIN_MINUTES, max = MAX_MINUTES }: DurationInputProps) {
  const [unit, setUnit] = useState<"min" | "hr">(value % 60 === 0 && value >= 60 ? "hr" : "min")

  const displayValue = unit === "hr" ? value / 60 : value

  const commit = (raw: string, nextUnit: "min" | "hr") => {
    const parsed = Number(raw)
    if (!Number.isFinite(parsed) || parsed <= 0) return
    const minutes = Math.round(nextUnit === "hr" ? parsed * 60 : parsed)
    onChange(Math.min(max, Math.max(min, minutes)))
  }

  return (
    <div className={cn("flex gap-2", className)}>
      <Input
        type="number"
        min={unit === "hr" ? Math.ceil(min / 60) : min}
        max={unit === "hr" ? Math.floor(max / 60) : max}
        value={displayValue}
        onChange={(e) => commit(e.target.value, unit)}
        className="flex-1"
      />
      <div className="flex rounded-md border border-input p-0.5">
        {(["min", "hr"] as const).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => {
              setUnit(u)
              commit(String(u === "hr" ? value / 60 : value), u)
            }}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              unit === u ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
            )}
          >
            {u === "min" ? "min" : "hr"}
          </button>
        ))}
      </div>
    </div>
  )
}
