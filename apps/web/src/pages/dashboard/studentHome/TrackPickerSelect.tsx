import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { cn } from '../../../utils/cn';

export interface TrackPickerOption {
    value: string;
    label: string;
}

interface TrackPickerSelectProps {
    options: TrackPickerOption[];
    value: string;
    onValueChange: (value: string) => void;
    className?: string;
}

/** Top-right track switcher — always shown (even for a single track). */
export function TrackPickerSelect({ options, value, onValueChange, className }: TrackPickerSelectProps) {
    if (options.length === 0) return null;

    return (
        <Select value={value} onValueChange={onValueChange}>
            <SelectTrigger
                className={cn(
                    'h-9 w-[min(100%,240px)] shrink-0 border-border bg-surface text-xs font-medium sm:w-[220px]',
                    className
                )}
                aria-label="Select track"
            >
                <SelectValue placeholder="Select track" />
            </SelectTrigger>
            <SelectContent>
                {options.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
