import { ReactNode } from 'react';

interface StickyModuleHeaderProps {
    /** Kept for callers that still pass a measured page-header offset. */
    offset: number;
    children: ReactNode;
}

/** Module title + toolbar. Parent fill-height layout freezes this above the scrolling table. */
export function StickyModuleHeader({ children }: StickyModuleHeaderProps) {
    return (
        <div className="shrink-0 bg-surface pb-3">
            {children}
        </div>
    );
}
