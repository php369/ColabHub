import { ReactNode, HTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

interface SurfaceCardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    children: ReactNode;
    className?: string;
    /** When true, skip hover lift — for static info blocks. */
    static?: boolean;
}

/** Hairline surface card — guide-compliant, no glass. */
export function SurfaceCard({ children, className, static: isStatic, ...props }: SurfaceCardProps) {
    return (
        <div
            className={cn(
                'rounded-lg border border-border bg-surface p-5 sm:p-6',
                !isStatic && [
                    'transition-[transform,border-color,box-shadow] duration-200 ease-out',
                    'hover:border-primary/30 hover:-translate-y-0.5',
                    'hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.35)]',
                    'dark:hover:shadow-[0_16px_48px_-32px_rgba(0,0,0,0.6)]',
                ],
                className
            )}
            {...props}
        >
            {children}
        </div>
    );
}
