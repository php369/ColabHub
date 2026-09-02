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
import { Label } from "./label"
import { cn } from "../../lib/utils"
import { useIsMobile } from "../../hooks/useIsMobile"
import { TOUCH_TARGET_CLASS } from "./responsive"

interface CompactDatePickerProps {
    label: string
    value?: string | null
    onChange: (value: string) => void
    className?: string
    errorMessage?: string
    isRequired?: boolean
    /** ISO date/date-time strings (only the date portion is read) — inclusive
     * cross-field bounds, e.g. an end-date picker bounded by the selected
     * start date. */
    minValue?: string
    maxValue?: string
    /** Term/track dates are legitimately backdated by an admin — past dates
     * are allowed unless a caller opts into disabling them. */
    disablePast?: boolean
}

const pad2 = (n: number) => String(n).padStart(2, "0")

function isoToDate(iso?: string | null): Date | undefined {
    if (!iso) return undefined
    const datePart = iso.slice(0, 10)
    const [y, m, d] = datePart.split("-").map(Number)
    if (!y || !m || !d) return undefined
    return new Date(y, m - 1, d)
}

function dateToIso(d: Date): string {
    // Local midnight, no timezone suffix — matches the previous
    // HeroUI-based implementation's output format. A bare `YYYY-MM-DD`
    // would parse as UTC midnight on the backend (`z.coerce.date()`), which
    // is safe for this institute's positive UTC offset but not worth
    // risking for others.
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T00:00:00`
}

function dateToText(d?: Date): string {
    if (!d) return ""
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

/**
 * Rebuilt on the app's own date-picker primitives (D9 fix — the previous
 * version wrapped `@heroui/date-picker` directly: hardcoded light-only
 * `slate`/`white` colors with no dark-mode variant, no mobile Sheet path
 * (popover-only, same class of bug `MeetingDateTimePicker`/
 * `CompactDateRangePicker` had before their own D9 fixes), and a visually
 * distinct calendar from every other date field in the app since it didn't
 * share `CustomCalendar`. Typing a mask-formatted ddmmyyyy commits directly,
 * or the calendar-icon button opens the same `CustomCalendar` used by
 * `MeetingDateTimePicker`, as a bottom `Sheet` below 1024px and a `Popover`
 * above it — matching the rest of the app's picker responsiveness (R42).
 */
export function CompactDatePicker({
    label,
    value,
    onChange,
    className,
    errorMessage,
    isRequired,
    minValue,
    maxValue,
    disablePast = false,
}: CompactDatePickerProps) {
    const selectedDate = isoToDate(value)
    const [open, setOpen] = useState(false)
    const [text, setText] = useState(() => dateToText(selectedDate))
    const [error, setError] = useState<string>()
    // Same breakpoint MeetingDateTimePicker/CompactDateRangePicker use —
    // matches AppLayout's own mobile-chrome switch (R42).
    const isMobile = useIsMobile(1024)

    useEffect(() => {
        setText(dateToText(selectedDate))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value])

    const commitFromPicker = (d: Date) => {
        onChange(dateToIso(d))
        setText(dateToText(d))
        setError(undefined)
        setOpen(false)
    }

    const handleText = (raw: string) => {
        const digits = raw.replace(/\D/g, "").slice(0, 8)
        let formatted = digits
        if (digits.length > 4) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
        } else if (digits.length > 2) {
            formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`
        }
        setText(formatted)

        if (digits.length === 8) {
            const day = Number(digits.slice(0, 2))
            const month = Number(digits.slice(2, 4))
            const year = Number(digits.slice(4, 8))
            const d = new Date(year, month - 1, day)
            const valid = d.getDate() === day && d.getMonth() === month - 1 && d.getFullYear() === year
            if (valid) {
                setError(undefined)
                onChange(dateToIso(d))
                return
            }
            setError("Enter a valid date")
        } else {
            setError(undefined)
        }
    }

    const minDate = isoToDate(minValue)
    const maxDate = isoToDate(maxValue)
    const calendar = (
        <CustomCalendar
            value={selectedDate ?? new Date()}
            onChange={commitFromPicker}
            disablePast={disablePast}
            minDate={minDate}
            maxDate={maxDate}
        />
    )

    return (
        <div className={cn("relative", className)}>
            <Label>{label}{isRequired && <span className="text-destructive"> *</span>}</Label>
            <div className="relative mt-1">
                <input
                    autoComplete="off"
                    data-1p-ignore=""
                    data-lpignore="true"
                    value={text}
                    onChange={(e) => handleText(e.target.value)}
                    onBlur={() => {
                        const digits = text.replace(/\D/g, "")
                        if (digits.length > 0 && digits.length < 8) {
                            setError("Enter a complete date (dd/mm/yyyy)")
                        }
                    }}
                    placeholder="dd/mm/yyyy"
                    inputMode="numeric"
                    className={cn(
                        "w-full rounded-xl bg-muted/40 px-4 py-3 pr-11 text-sm font-medium outline-none transition hover:bg-muted focus:bg-muted",
                        (error || errorMessage) && "ring-1 ring-destructive"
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
                        >
                            <div className="flex items-center justify-between border-b border-border px-5 py-4">
                                <SheetTitle className="text-base font-bold text-text">{label}</SheetTitle>
                                <button
                                    onClick={() => setOpen(false)}
                                    className={cn("flex items-center justify-center rounded-full text-textSecondary hover:bg-black/5 dark:hover:bg-white/10", TOUCH_TARGET_CLASS)}
                                    aria-label="Close"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
                                {calendar}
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
                            align="start"
                            collisionPadding={16}
                        >
                            {calendar}
                        </PopoverContent>
                    </Popover>
                )}
            </div>
            {(error || errorMessage) && <p className="mt-1 text-xs font-medium text-destructive">{error || errorMessage}</p>}
        </div>
    )
}
