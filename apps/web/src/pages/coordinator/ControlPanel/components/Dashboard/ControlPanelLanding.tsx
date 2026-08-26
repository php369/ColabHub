import {
    Award,
    BarChart3,
    CalendarDays,
    ChevronRight,
    Download,
    Maximize2,
    UserCheck,
    type LucideIcon,
} from 'lucide-react';
import { cn } from '../../../../../utils/cn';
import { SurfaceCard } from '../../../../../components/ui/SurfaceCard';
import { Reveal } from '../../../../../components/ui/Reveal';
import { Window } from '../../types';

interface HubTile {
    id: string;
    title: string;
    description: string;
    icon: LucideIcon;
    statusLabel?: string;
    statusValue?: string;
    onClick: () => void;
}

interface ControlPanelLandingProps {
    onManageWindows: () => void;
    onManagePanels: () => void;
    onManageExtensions?: () => void;
    onManageExports?: () => void;
    onManageAnalytics?: () => void;
    onManageGrades?: () => void;
    windows: Window[];
}

function OpsHubTile({ title, description, icon: Icon, statusLabel, statusValue, onClick }: HubTile) {
    return (
        <SurfaceCard
            static
            onClick={onClick}
            className="group flex h-full cursor-pointer flex-col p-5 transition-[border-color,background-color] duration-200 hover:border-primary/25"
        >
            <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors duration-200 group-hover:bg-primary/15">
                    <Icon className="h-5 w-5" />
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-textSecondary transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
            </div>
            <h3 className="font-heading text-lg font-bold tracking-tight text-text sm:text-xl [text-wrap:pretty]">{title}</h3>
            <p className="mt-1.5 flex-1 text-sm text-textSecondary [text-wrap:pretty]">{description}</p>
            {statusLabel && statusValue && (
                <div className="mt-4 border-t border-border pt-3">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-textSecondary">{statusLabel}</p>
                    <p className="mt-0.5 text-sm font-medium text-text">{statusValue}</p>
                </div>
            )}
        </SurfaceCard>
    );
}

export function ControlPanelLanding({
    onManageWindows,
    onManagePanels,
    onManageExtensions,
    onManageExports,
    onManageAnalytics,
    onManageGrades,
    windows,
}: ControlPanelLandingProps) {
    const now = new Date();

    const activeWindowsCount = windows.filter(w => {
        const start = new Date(w.startDate);
        const end = new Date(w.endDate);
        return now >= start && now <= end;
    }).length;

    const upcomingWindowsCount = windows.filter(w => now < new Date(w.startDate)).length;

    const openWindows = windows.filter(w => {
        const start = new Date(w.startDate);
        const end = new Date(w.endDate);
        return now >= start && now <= end;
    });

    const nextDeadline = openWindows
        .map(w => new Date(w.endDate))
        .sort((a, b) => a.getTime() - b.getTime())[0];

    const windowsStatus = nextDeadline
        ? `Next closes ${nextDeadline.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
        : upcomingWindowsCount > 0
            ? `${upcomingWindowsCount} upcoming`
            : activeWindowsCount > 0
                ? `${activeWindowsCount} active now`
                : 'No windows scheduled';

    const tiles: HubTile[] = [
        {
            id: 'windows',
            title: 'Manage windows',
            description: 'Configure proposal, application, and submission phases for each track.',
            icon: CalendarDays,
            statusLabel: 'Status',
            statusValue: windowsStatus,
            onClick: onManageWindows,
        },
        {
            id: 'panels',
            title: 'External evaluation panels',
            description: 'Form external panels, assign groups, and publish evaluation schedules.',
            icon: UserCheck,
            onClick: onManagePanels,
        },
    ];

    if (onManageExtensions) {
        tiles.push({
            id: 'extensions',
            title: 'Size extensions',
            description: 'Review faculty requests to raise a group member cap beyond track rules.',
            icon: Maximize2,
            onClick: onManageExtensions,
        });
    }
    if (onManageExports) {
        tiles.push({
            id: 'exports',
            title: 'Exports',
            description: 'Download rosters and grade sheets as CSV or XLSX.',
            icon: Download,
            onClick: onManageExports,
        });
    }
    if (onManageGrades) {
        tiles.push({
            id: 'grades',
            title: 'Grade release',
            description: 'Release final grades once a track\'s assessment cycle is complete.',
            icon: Award,
            onClick: onManageGrades,
        });
    }
    if (onManageAnalytics) {
        tiles.push({
            id: 'analytics',
            title: 'Analytics',
            description: 'Faculty and student performance, mark distributions, and term trends.',
            icon: BarChart3,
            onClick: onManageAnalytics,
        });
    }

    return (
        <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3')}>
            {tiles.map((tile, i) => (
                <Reveal key={tile.id} delay={i * 40}>
                    <OpsHubTile {...tile} />
                </Reveal>
            ))}
        </div>
    );
}
