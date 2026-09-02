"use client"

import { useEffect, useState } from "react"
import { CalendarDays, X } from "lucide-react"

import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "./popover"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "./Sheet"
import { CustomCalendar } from "./CustomCalendar"
import { cn } from "../../utils/cn"
import { useIsMobile } from "../../hooks/useIsMobile"
import { TOUCH_TARGET_CLASS } from "./responsive"

interface MeetingDateTimePickerProps {
    value?: Date
    onChange: (date: Date) => void
    placeholder?: string
    className?: string
}

const pad2 = (n: number) => String(n).padStart(2, "0")

/**
 * Minimal manual time field — a native `time` input, themed to match. Replaces
 * the old scroll-wheel picker: typing "0930" or clicking the native stepper is
 * far less friction than dragging three snap columns.
 */
function TimeField({ value, onChange }: { value: Date; onChange: (date: Date) => void }) {
    return (
        <div className="mt-4 border-t border-border/50 pt-4">
            <label className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Time
            </label>
            <input
                type="time"
                value={`${pad2(value.getHours())}:${pad2(value.getMinutes())}`}
                onChange={(e) => {
                    const [h, m] = e.target.value.split(":").map(Number)
                    if (Number.isNaN(h) || Number.isNaN(m)) return
                    const d = new Date(value)
                    d.setHours(h, m, 0, 0)
                    onChange(d)
                }}
                className="w-full rounded-lg bg-muted/40 px-3 py-2 text-sm font-medium outline-none transition hover:bg-muted focus:bg-muted [color-scheme:light] dark:[color-scheme:dark]"
            />
        </div>
    )
}

function dateToText(d?: Date): string {
    if (!d || Number.isNaN(d.getTime())) return ""
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * Compact date+time field: typing a 12-digit ddmmyyyyHHMM mask commits directly,
 * or the calendar-icon button opens a CustomCalendar + manual time input popover
 * for click-to-pick. Both paths write through the same onChange(Date).
 */
export function MeetingDateTimePicker({
    value,
    onChange,
    placeholder = "dd/mm/yyyy hh:mm",
    className,
}: MeetingDateTimePickerProps) {
    const displayDate = value || new Date()
    const [open, setOpen] = useState(false)
    const [text, setText] = useState(() => dateToText(value))
    const [error, setError] = useState<string>()
    // D9 fix: this popover was a fixed 320px, `align="end"` — fine on a
    // desktop-width window, but on a phone/tablet a 320px popover trying to
    // align its right edge to a trigger near the card's own edge routinely
    // clipped or spilled outside the card's own border. Below 1024px (the
    // same breakpoint AppLayout itself switches to mobile chrome at) this
    // opens as a bottom sheet instead — full device width, no alignment
    // math needed at all.
    const isMobile = useIsMobile(1024)

    // External updates (e.g. a restored draft) — sync only complete values so
    // partial typing is never clobbered.
    useEffect(() => {
        const t = dateToText(value)
        if (t) setText(t)
    }, [value])

    const commitFromPicker = (d: Date) => {
        onChange(d)
        setText(dateToText(d))
        setError(undefined)
    }

    const handleText = (raw: string) => {
        const digits = raw.replace(/\D/g, "").slice(0, 12)
        let formatted = digits
        if (digits.length > 10) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)} ${digits.slice(8, 10)}:${digits.slice(10)}`
        } else if (digits.length > 8) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)} ${digits.slice(8)}`
        } else if (digits.length > 4) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
        } else if (digits.length > 2) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`
        }
        setText(formatted)

        if (digits.length === 12) {
            const day = Number(digits.slice(0, 2))
            const month = Number(digits.slice(2, 4))
            const year = Number(digits.slice(4, 8))
            const hour = Number(digits.slice(8, 10))
            const minute = Number(digits.slice(10, 12))
            const d = new Date(year, month - 1, day, hour, minute)
            const valid =
                d.getDate() === day && d.getMonth() === month - 1 && d.getFullYear() === year &&
                hour < 24 && minute < 60
            if (valid) {
                setError(undefined)
                onChange(d)
                return
            }
            setError("Enter a valid date & time")
        } else {
            setError(undefined)
        }
    }

    return (
        <div className={cn("relative", className)}>
            <input
                autoComplete="off"
                data-1p-ignore=""
                data-lpignore="true"
                value={text}
                onChange={(e) => handleText(e.target.value)}
                onBlur={() => {
                    const digits = text.replace(/\D/g, "")
                    if (digits.length > 0 && digits.length < 12) {
                        setError("Enter a complete date & time (dd/mm/yyyy hh:mm)")
                    }
                }}
                placeholder={placeholder}
                inputMode="numeric"
                className={cn(
                    "w-full rounded-xl bg-muted/40 px-4 py-3 pr-11 text-sm font-medium outline-none transition hover:bg-muted focus:bg-muted",
                    error && "ring-1 ring-destructive"
                )}
            />
            {isMobile ? (
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger asChild>
                        <button
                            type="button"
                            aria-label="Open calendar"
                            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                        >
                            <CalendarDays className="h-4 w-4" />
                        </button>
                    </SheetTrigger>
                    <SheetContent
                        side="bottom"
                        hideClose
                        className="flex max-h-[85vh] flex-col gap-0 rounded-t-3xl border-t border-border bg-surface p-0"
                        onWheel={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between border-b border-border px-5 py-4">
                            <SheetTitle className="text-base font-bold text-text">Pick date &amp; time</SheetTitle>
                            <button
                                onClick={() => setOpen(false)}
                                className={cn("flex items-center justify-center rounded-full text-textSecondary hover:bg-black/5 dark:hover:bg-white/10", TOUCH_TARGET_CLASS)}
                                aria-label="Close"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
                            <CustomCalendar value={displayDate} onChange={commitFromPicker} />
                            <TimeField value={displayDate} onChange={commitFromPicker} />
                        </div>
                    </SheetContent>
                </Sheet>
            ) : (
                <Popover open={open} onOpenChange={setOpen}>
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            aria-label="Open calendar"
                            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                        >
                            <CalendarDays className="h-4 w-4" />
                        </button>
                    </PopoverTrigger>

                    <PopoverContent
                        className="w-[320px] max-w-[calc(100vw-2rem)] rounded-xl p-4"
                        align="end"
                        collisionPadding={16}
                        onWheel={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                    >
                        <CustomCalendar value={displayDate} onChange={commitFromPicker} />
                        <TimeField value={displayDate} onChange={commitFromPicker} />
                    </PopoverContent>
                </Popover>
            )}
            {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
        </div>
    )
}
