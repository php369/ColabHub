
import { Skeleton } from '@/components/ui/skeleton';

/** Control panel hub — six ops tiles in 3-column grid. */
export function ControlPanelHubSkeleton() {
    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map(i => (
                <div key={i} className="rounded-lg border border-border bg-surface p-5">
                    <div className="mb-4 flex items-start justify-between gap-3">
                        <Skeleton className="h-10 w-10 rounded-lg" />
                        <Skeleton className="h-4 w-4 rounded" />
                    </div>
                    <Skeleton className="h-6 w-36 rounded sm:h-7" />
                    <Skeleton className="mt-2 h-4 w-full max-w-[220px] rounded" />
                    {i <= 1 && (
                        <div className="mt-4 border-t border-border pt-3">
                            <Skeleton className="h-3 w-12 rounded" />
                            <Skeleton className="mt-1 h-4 w-40 rounded" />
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

export function WindowsListSkeleton() {
    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface/50 px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                    <Skeleton className="h-4 w-36 rounded" />
                    <Skeleton className="h-6 w-11 rounded-full" />
                </div>
                <Skeleton className="h-3 w-16 rounded" />
            </div>
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10">
                <Skeleton className="h-8 w-8 rounded" />
                <Skeleton className="mt-4 h-5 w-40 rounded" />
                <Skeleton className="mt-2 h-4 w-72 max-w-full rounded" />
                <Skeleton className="mt-5 h-9 w-36 rounded-md" />
            </div>
        </div>
    );
}

export function PanelsSkeleton() {
    return (
        <div className="space-y-6">
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-surface p-4 md:flex-row md:items-center">
                <div className="flex flex-wrap gap-4">
                    <Skeleton className="h-4 w-20 rounded" />
                    <Skeleton className="h-4 w-28 rounded" />
                    <Skeleton className="h-6 w-16 rounded-full" />
                </div>
                <div className="flex flex-wrap gap-2">
                    {[1, 2, 3, 4].map(i => (
                        <Skeleton key={i} className="h-8 w-24 rounded-md" />
                    ))}
                </div>
            </div>
            <div className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 px-6 py-10">
                <Skeleton className="h-8 w-8 rounded" />
                <Skeleton className="mt-4 h-5 w-32 rounded" />
                <Skeleton className="mt-2 h-4 w-80 max-w-full rounded" />
            </div>
        </div>
    );
}

export function ExtensionsSkeleton() {
    return (
        <div className="space-y-4">
            {[1, 2].map(i => (
                <div key={i} className="rounded-lg border border-border bg-surface p-4">
                    <Skeleton className="h-4 w-3/4 max-w-md rounded" />
                    <Skeleton className="mt-2 h-3 w-1/2 max-w-sm rounded" />
                    <Skeleton className="mt-2 h-3 w-2/3 max-w-lg rounded" />
                </div>
            ))}
        </div>
    );
}

export function GradeReleaseSkeleton() {
    return (
        <div className="space-y-4">
            {[1, 2].map(i => (
                <div key={i} className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <div className="mb-4 flex items-start justify-between gap-3">
                        <div className="flex-1 space-y-2">
                            <Skeleton className="h-6 w-48 rounded" />
                            <Skeleton className="h-4 w-64 max-w-full rounded" />
                        </div>
                        <Skeleton className="h-6 w-24 rounded-full" />
                    </div>
                    <div className="space-y-3 rounded-lg border border-border px-4 py-2">
                        {[1, 2, 3, 4].map(row => (
                            <div key={row} className="flex items-center justify-between gap-4 border-b border-border py-3 last:border-b-0">
                                <Skeleton className="h-4 w-24 rounded" />
                                <Skeleton className="h-4 w-20 rounded" />
                                <Skeleton className="h-4 w-20 rounded" />
                            </div>
                        ))}
                    </div>
                    <div className="mt-5 flex justify-end">
                        <Skeleton className="h-10 w-40 rounded-md" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function AnalyticsPageSkeleton() {
    return (
        <div className="max-w-5xl space-y-8">
            <div className="max-w-md space-y-2">
                <Skeleton className="h-4 w-12 rounded" />
                <Skeleton className="h-11 w-full rounded-xl" />
            </div>
            {[1, 2, 3].map(i => (
                <div key={i} className="space-y-4 rounded-xl border border-border bg-surface p-5">
                    <Skeleton className="h-5 w-40 rounded" />
                    <div className="space-y-2">
                        {[1, 2, 3].map(row => (
                            <Skeleton key={row} className="h-10 w-full rounded" />
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

export function ExportsPageSkeleton() {
    return (
        <div className="mx-auto max-w-6xl space-y-10">
            <section>
                <Skeleton className="h-3 w-16 rounded" />
                <Skeleton className="mt-2 h-8 w-56 rounded" />
                <Skeleton className="mt-2 h-4 w-72 max-w-full rounded" />
                <Skeleton className="mt-5 h-11 max-w-md rounded-md" />
                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="space-y-3 rounded-lg border border-border bg-surface p-5">
                            <Skeleton className="h-5 w-24 rounded" />
                            <Skeleton className="h-4 w-full rounded" />
                            <div className="flex gap-2">
                                <Skeleton className="h-9 flex-1 rounded-md" />
                                <Skeleton className="h-9 flex-1 rounded-md" />
                            </div>
                        </div>
                    ))}
                </div>
            </section>
            <section>
                <Skeleton className="h-3 w-24 rounded" />
                <Skeleton className="mt-2 h-8 w-52 rounded" />
                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3, 4, 5, 6].map(i => (
                        <div key={i} className="space-y-3 rounded-lg border border-border bg-surface p-5">
                            <Skeleton className="h-5 w-28 rounded" />
                            <Skeleton className="h-4 w-full rounded" />
                            <div className="flex gap-2">
                                <Skeleton className="h-9 flex-1 rounded-md" />
                                <Skeleton className="h-9 flex-1 rounded-md" />
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}

/** Mirrors WizardShell layout — fixed height, mobile strip + desktop rail + panel. */
export function WizardSkeleton({ stepCount = 4 }: { stepCount?: number }) {
    return (
        <div className="mx-auto flex h-[min(720px,calc(100dvh-12rem))] min-h-[600px] w-full max-w-7xl flex-col px-4 pb-8 sm:px-6 lg:px-6">
            <div className="mb-4 shrink-0 lg:hidden">
                <div className="flex gap-2 overflow-hidden">
                    {Array.from({ length: stepCount }, (_, i) => (
                        <Skeleton key={i} className="h-9 w-28 shrink-0 rounded-full" />
                    ))}
                </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-5 lg:flex-row lg:gap-6">
                <aside className="hidden h-full w-64 shrink-0 flex-col gap-4 border-r border-border pr-5 lg:flex xl:w-72">
                    <Skeleton className="h-14 rounded-lg" />
                    <div className="space-y-2">
                        {Array.from({ length: stepCount }, (_, i) => (
                            <Skeleton key={i} className="h-12 rounded-lg" />
                        ))}
                    </div>
                </aside>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface">
                    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-32 rounded" />
                            <Skeleton className="h-4 w-20 rounded" />
                        </div>
                        <Skeleton className="hidden h-8 w-48 rounded-md sm:block" />
                    </div>
                    <div className="min-h-0 flex-1 space-y-4 px-5 py-5">
                        <div className="grid gap-4 md:grid-cols-3">
                            {[1, 2, 3].map(i => (
                                <Skeleton key={i} className="h-36 rounded-xl" />
                            ))}
                        </div>
                        <Skeleton className="h-24 w-full rounded-lg" />
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-4">
                        <Skeleton className="h-10 w-16 rounded-md" />
                        <Skeleton className="h-10 w-28 rounded-md" />
                    </div>
                </div>
            </div>
        </div>
    );
}
