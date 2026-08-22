import { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';

export function ISTClock({ compact = false }: { compact?: boolean }) {
    const [timeString, setTimeString] = useState('');
    const [dateString, setDateString] = useState('');
    const [dayString, setDayString] = useState('');

    useEffect(() => {
        const updateClock = () => {
            const now = new Date();
            
            // Format time strictly in Indian Standard Time (IST)
            const timeOptions: Intl.DateTimeFormatOptions = {
                timeZone: 'Asia/Kolkata',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true
            };
            
            const dateOptions: Intl.DateTimeFormatOptions = {
                timeZone: 'Asia/Kolkata',
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            };
            
            const dayOptions: Intl.DateTimeFormatOptions = {
                timeZone: 'Asia/Kolkata',
                weekday: 'long'
            };

            const timeFormatter = new Intl.DateTimeFormat('en-IN', timeOptions);
            const dateFormatter = new Intl.DateTimeFormat('en-IN', dateOptions);
            const dayFormatter = new Intl.DateTimeFormat('en-IN', dayOptions);

            setTimeString(timeFormatter.format(now));
            setDateString(dateFormatter.format(now));
            setDayString(dayFormatter.format(now));
        };

        updateClock();
        const interval = setInterval(updateClock, 1000);
        return () => clearInterval(interval);
    }, []);

    if (compact) {
        return (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surfaceAlt px-2.5 py-2">
                <Clock className="h-3.5 w-3.5 shrink-0 text-warning" />
                <div className="min-w-0">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-textSecondary">IST</p>
                    <p className="font-mono text-xs font-semibold tabular-nums text-text">{timeString || '—'}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-surfaceAlt border border-border rounded-2xl p-4 shadow-sm relative overflow-hidden flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-warning/10 text-warning shrink-0">
                <Clock className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-textSecondary uppercase tracking-wider">Indian Standard Time</span>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-warning/10 text-warning border border-warning/20">
                        IST
                    </span>
                </div>
                <div className="text-xl font-black text-text font-mono tracking-tight tabular-nums mt-0.5 select-all">
                    {timeString || '00:00:00 AM'}
                </div>
                <div className="text-xs font-semibold text-textSecondary mt-0.5">
                    {dayString ? `${dayString}, ${dateString}` : 'Loading...'}
                </div>
            </div>
        </div>
    );
}
