"use client"

import { useEffect, useState } from "react"
import { CalendarDays } from "lucide-react"

import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "./popover"
import { CustomCalendar } from "./CustomCalendar"
import { TimeScroller } from "./TimeScroller"
import { cn } from "../../utils/cn"

interface MeetingDateTimePickerProps {
    value?: Date
    onChange: (date: Date) => void
    placeholder?: string
    className?: string
}

const pad2 = (n: number) => String(n).padStart(2, "0")

function dateToText(d?: Date): string {
    if (!d || Number.isNaN(d.getTime())) return ""
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * Compact date+time field: typing a 12-digit ddmmyyyyHHMM mask commits directly,
 * or the calendar-icon button opens the same CustomCalendar + TimeScroller popover
 * as before for click-to-pick. Both paths write through the same onChange(Date).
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
                    className="w-[320px] rounded-xl p-4"
                    align="end"
                    onWheel={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                >
                    <CustomCalendar value={displayDate} onChange={commitFromPicker} />
                    <TimeScroller value={displayDate} onChange={commitFromPicker} />
                </PopoverContent>
            </Popover>
            {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
        </div>
    )
}
