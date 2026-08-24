import type { ComponentType } from 'react';
import { Reveal } from './Reveal';

interface MetricTileProps {
    icon: ComponentType<{ className?: string }>;
    label: string;
    value: number | string;
    /** Omit for a tile that expands in place instead of navigating. */
    onClick?: () => void;
    delay?: number;
}

/** Dashboard home stat tile — a number/label pair, optionally a link to a filtered queue. */
export function MetricTile({ icon: Icon, label, value, onClick, delay = 0 }: MetricTileProps) {
    const inner = (
        <div className="relative">
            <div className="mb-3 flex items-center justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                </div>
                <span className="font-heading text-2xl font-bold tabular-nums leading-none text-text sm:text-3xl">
                    {value}
                </span>
            </div>
            <p className="text-xs font-medium text-textSecondary">{label}</p>
        </div>
    );
    const glow = (
        <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            style={{
                background: 'radial-gradient(circle at 100% 0%, color-mix(in oklch, var(--primary) 8%, transparent) 0%, transparent 55%)',
            }}
        />
    );
    const className = 'group relative w-full overflow-hidden rounded-lg border border-border bg-surface p-4 text-left transition-[border-color] duration-200 hover:border-primary/30 sm:p-5';

    return (
        <Reveal delay={delay}>
            {onClick ? (
                <button type="button" onClick={onClick} className={className}>
                    {glow}
                    {inner}
                </button>
            ) : (
                <div className={className}>
                    {glow}
                    {inner}
                </div>
            )}
        </Reveal>
    );
}
