import { DatePicker } from "@heroui/date-picker";
import { I18nProvider } from "@react-aria/i18n";
import { parseZonedDateTime, ZonedDateTime, now, getLocalTimeZone } from "@internationalized/date";
import { cn } from "../../lib/utils";

interface CompactDatePickerProps {
    label: string;
    value?: string | null;
    onChange: (value: string) => void;
    className?: string;
    errorMessage?: string;
    isRequired?: boolean;
    minValue?: any;
    maxValue?: any;
    color?: string;
    hideTime?: boolean;
    disableMinValueDefault?: boolean;
}

/**
 * A styled DatePicker using HeroUI with:
 * - Editable dd/mm/yyyy segments — digits typed in flow (e.g. "08122003")
 *   auto-format and advance across day/month/year as you type
 * - Month & year dropdowns in the calendar header for direct navigation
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
    color,
    hideTime,
    disableMinValueDefault
}: CompactDatePickerProps) {

    // Convert ISO string to ZonedDateTime for the picker
    const getPickerValue = (): ZonedDateTime | null => {
        try {
            if (value) {
                const dateStr = value.replace('Z', '').replace(/\+.*$/, '');
                return parseZonedDateTime(`${dateStr}[Asia/Kolkata]`);
            }
        } catch (e) {
            console.warn("CompactDatePicker: parse error", e);
        }
        return null;
    };

    const handleChange = (val: any) => {
        if (!val) return;

        const year = val.year;
        const month = String(val.month).padStart(2, '0');
        const day = String(val.day).padStart(2, '0');

        if (hideTime) {
            onChange(`${year}-${month}-${day}T00:00:00`);
        } else {
            const hour = String(val.hour || 0).padStart(2, '0');
            const minute = String(val.minute || 0).padStart(2, '0');
            const second = String(val.second || 0).padStart(2, '0');
            onChange(`${year}-${month}-${day}T${hour}:${minute}:${second}`);
        }
    };

    // Helper to parse ISO strings or date strings into ZonedDateTime for bounds
    const parseBound = (bound?: any): ZonedDateTime | undefined => {
        if (!bound) return undefined;
        if (typeof bound === 'string') {
            try {
                const dateStr = bound.replace('Z', '').replace(/\+.*$/, '');
                const fullStr = dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`;
                return parseZonedDateTime(`${fullStr}[Asia/Kolkata]`);
            } catch (e) {
                console.warn("CompactDatePicker: parse bound error", e);
                return undefined;
            }
        }
        return bound;
    };

    // Default min value is NOW if not provided
    const rawMin = disableMinValueDefault ? minValue : (minValue || now(getLocalTimeZone()));
    const effectiveMinValue = parseBound(rawMin);
    const effectiveMaxValue = parseBound(maxValue);

    return (
        <div className="relative group">
            {/* Color Indicator Line */}
            {color && (
                <div
                    className="absolute left-0 top-8 bottom-0 w-1 rounded-l-xl z-20 pointer-events-none transition-opacity"
                    style={{ backgroundColor: color, opacity: value ? 1 : 0.3 }}
                />
            )}

            {/* en-IN locale guarantees dd/mm/yyyy segment order regardless of browser locale */}
            <I18nProvider locale="en-IN">
                <DatePicker
                    label={label}
                    value={getPickerValue()}
                    onChange={handleChange}
                    minValue={effectiveMinValue}
                    maxValue={effectiveMaxValue}
                    isRequired={isRequired}
                    errorMessage={errorMessage}
                    isInvalid={!!errorMessage}

                    // Core Settings
                    hideTimeZone
                    hourCycle={12}
                    granularity={hideTime ? "day" : "minute"}
                    shouldForceLeadingZeros
                    showMonthAndYearPickers

                    // Appearance
                    variant="bordered"
                    labelPlacement="outside"

                    // Popover styling
                    popoverProps={{
                        placement: "bottom",
                        shouldFlip: false,
                        classNames: {
                            base: "z-[9999]"
                        }
                    }}

                    // Calendar styling
                    calendarProps={{
                        classNames: {
                            base: "bg-white shadow-xl rounded-xl border border-slate-200",
                            headerWrapper: "pt-4 bg-white",
                            header: "text-slate-700 font-semibold",
                            prevButton: "text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-full",
                            nextButton: "text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-full",
                            gridWrapper: "pb-4",
                            gridHeader: "bg-slate-50/50",
                            gridHeaderCell: "text-slate-500 text-xs font-semibold",
                            cellButton: [
                                "hover:bg-slate-100 rounded-full",
                                "data-[selected=true]:bg-primary-600 data-[selected=true]:text-white data-[selected=true]:shadow-md",
                            ].join(" "),
                        }
                    }}

                    // Styling for the picker - similar to CompactDateRangePicker
                    classNames={{
                        base: cn("w-full max-w-lg", className),
                        label: "text-slate-700 font-semibold text-sm",
                        inputWrapper: cn(
                            "bg-white shadow-sm rounded-xl h-12 border-slate-200",
                            "hover:border-slate-300 focus-within:border-primary-500",
                            errorMessage && "border-red-300",
                            color && "pl-3"
                        ),
                        // Editable segments: typed digits flow across dd/mm/yyyy
                        segment: "text-sm font-medium text-slate-700 data-[placeholder=true]:text-slate-400 data-[editable=true]:text-slate-700",
                        // Time input styling
                        timeInputLabel: "text-slate-600 font-medium text-xs uppercase tracking-wide mb-1",
                    }}
                />
            </I18nProvider>
        </div>
    );
}
