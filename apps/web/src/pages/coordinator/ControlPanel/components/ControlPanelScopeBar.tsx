import type { ReactNode } from 'react';
import { cn } from '../../../../utils/cn';

/** Horizontal institute + filter controls for Control Panel sub-pages. */
export function ControlPanelScopeBar({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className={cn('flex flex-nowrap items-center justify-end gap-2', className)}>
            {children}
        </div>
    );
}
