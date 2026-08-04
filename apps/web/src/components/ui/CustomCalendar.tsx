"use client"

import { useEffect, useState } from "react"
import {
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    addDays,
    addMonths,
    subMonths,
    isSameMonth,
    isSameDay,
    format,
} from "date-fns"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "./Button"

interface CalendarProps {
    value: Date
    onChange: (date: Date) => void
    /** Disables every date before today (start of day). Default true — the
     * original, meeting-scheduling-only behavior. `CompactDatePicker` (term
     * creation etc., where past/backdated dates are legitimate) opts out. */
    disablePast?: boolean
    /** Additional inclusive lower/upper bounds, e.g. cross-field validation
     * (a term's end date picker bounding by the selected start date). Applied
     * on top of, not instead of, `disablePast`. */
    minDate?: Date
    maxDate?: Date
}

export function CustomCalendar({ value, onChange, disablePast = true, minDate, maxDate }: CalendarProps) {
    // Fallback if value is undefined (though prop says Date)
    const safeValue = value || new Date();

    // D9 fix: the displayed month used to be hard-locked to `value` (or
    // "today" once one existed), making it impossible to navigate to a
    // different month/year to pick a future date — there was no calendar
    // header UI for it at all. `viewMonth` is separate, local navigation
    // state; it only re-syncs to `value`'s month when they genuinely differ
    // (e.g. a date typed directly into the field), never fighting the
    // user's own in-progress prev/next navigation.
    const [viewMonth, setViewMonth] = useState(() => startOfMonth(safeValue));

    useEffect(() => {
        if (!isSameMonth(viewMonth, safeValue)) setViewMonth(startOfMonth(safeValue));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const monthStart = startOfMonth(viewMonth)
    const monthEnd = endOfMonth(monthStart)
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 })
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 })

    const days = []
    let day = startDate

    while (day <= endDate) {
        days.push(day)
        day = addDays(day, 1)
    }

    // Disable dates before today (start of day) — only when disablePast is
    // set (default) — plus any explicit min/max bounds, both inclusive.
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const minBound = minDate ? new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate()) : null;
    const maxBound = maxDate ? new Date(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate()) : null;

    return (
        <div className="w-full">
            {/* Month header with prev/next navigation (D9 fix) — matches
                RangeCalendarUI's chevron pattern for consistency. */}
            <div className="mb-4 flex items-center justify-between">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground"
                    onClick={() => setViewMonth((m) => subMonths(m, 1))}
                    aria-label="Previous month"
                >
                    <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm font-medium">{format(viewMonth, "MMMM yyyy")}</span>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground"
                    onClick={() => setViewMonth((m) => addMonths(m, 1))}
                    aria-label="Next month"
                >
                    <ChevronRight className="w-4 h-4" />
                </Button>
            </div>

            {/* Week labels */}
            <div className="grid grid-cols-7 text-xs text-muted-foreground mb-2">
                {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(d => (
                    <div key={d} className="text-center">{d}</div>
                ))}
            </div>

            {/* Days */}
            <div className="grid grid-cols-7 gap-1">
                {days.map(d => {
                    const isPast = (disablePast && d < today) || (minBound !== null && d < minBound) || (maxBound !== null && d > maxBound);
                    return (
                        <button
                            key={d.toISOString()}
                            disabled={isPast}
                            onClick={() =>
                                onChange(
                                    new Date(
                                        d.getFullYear(),
                                        d.getMonth(),
                                        d.getDate(),
                                        safeValue.getHours(),
                                        safeValue.getMinutes()
                                    )
                                )
                            }
                            type="button"
                            className={[
                                "h-8 w-8 rounded-lg text-sm transition flex items-center justify-center mx-auto",
                                isSameMonth(d, viewMonth)
                                    ? "text-foreground"
                                    : "text-muted-foreground/40",
                                isSameDay(d, safeValue)
                                    ? "bg-primary text-primary-foreground"
                                    : isPast
                                        ? "opacity-30 cursor-not-allowed"
                                        : "hover:bg-muted",
                            ].join(" ")}
                        >
                            {format(d, "d")}
                        </button>
                    )
                })}
            </div>
        </div>
    )
}
