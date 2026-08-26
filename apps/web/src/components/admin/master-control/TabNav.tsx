import { useEffect, useRef, useState } from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';

/**
 * Shared between Master Control (admin) and Institute Registry (view-only,
 * G11) — the same physics-based scrollable tab row and animated count-up
 * stat number, extracted here so the second consumer doesn't duplicate the
 * scroll-snap/fade math (D9's several rounds of real-bug fixes below).
 */

export const CountUp = ({ value, prefix = "", suffix = "" }: { value: string | number, prefix?: string, suffix?: string }) => {
    const [count, setCount] = useState(0);
    const numericValue = parseInt(value.toString().replace(/[^0-9]/g, '')) || 0;

    useEffect(() => {
        let start = 0;
        const end = numericValue;
        const duration = 2000;
        const incrementTime = 20; // 50fps
        const totalSteps = duration / incrementTime;
        const increment = end / totalSteps;

        const timer = setInterval(() => {
            start += increment;
            if (start >= end) {
                setCount(end);
                clearInterval(timer);
            } else {
                setCount(Math.floor(start));
            }
        }, incrementTime);

        return () => clearInterval(timer);
    }, [numericValue]);

    return <span>{prefix}{count}{suffix}</span>;
}

export interface ModuleTab {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
}

/**
 * Unified nav (D9 fix round 2): one implementation for every viewport, not a
 * mobile-carousel/desktop-static-pill-row split — the split was the actual
 * cause of two bugs (desktop's active pill stayed blue/shadowed while mobile
 * was grey/flat; tablet/small-laptop widths where 6 pills don't fit had no
 * scroll affordance at all since the desktop TabsList was never wrapped in a
 * scroll container). Center-snap/fade physics only kick in when the row
 * actually overflows its container (`anyOverflow` below) — on a wide desktop
 * where all 6 tabs fit, this renders as a plain flat left-aligned pill row,
 * identical in spirit to the pre-D9 desktop treatment, just reachable by
 * scroll+fade instead of clipping if the viewport narrows.
 */
export function TabNav({ tabs, activeTab, onSelect }: { tabs: ModuleTab[]; activeTab: string; onSelect: (id: string) => void }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const hasInteractedRef = useRef(false);
    const [edgeFade, setEdgeFade] = useState({ left: false, right: false });

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const updateFadeAndGetNearest = () => {
            const containerRect = container.getBoundingClientRect();
            const containerCenter = containerRect.left + containerRect.width / 2;
            const maxDist = containerRect.width / 2;
            const overflowing = container.scrollWidth > container.clientWidth + 1;
            const mobileLike = container.clientWidth < 640;

            setEdgeFade({
                left: overflowing && container.scrollLeft > 4,
                right: overflowing && container.scrollLeft + container.clientWidth < container.scrollWidth - 4,
            });

            let nearestId: string | undefined;
            let nearestDist = Infinity;
            tabs.forEach((tab) => {
                const el = itemRefs.current[tab.id];
                if (!el) return;
                const rect = el.getBoundingClientRect();
                const itemCenter = rect.left + rect.width / 2;
                const dist = Math.abs(itemCenter - containerCenter);

                if (overflowing) {
                    const clippedLeft = rect.left < containerRect.left + 6;
                    const clippedRight = rect.right > containerRect.right - 6;
                    if (clippedLeft || clippedRight) {
                        el.style.opacity = '0.42';
                        el.style.transform = '';
                    } else if (mobileLike) {
                        const t = Math.min(dist / maxDist, 1);
                        el.style.opacity = String(1 - t * 0.65);
                        el.style.transform = `scale(${1 - t * 0.15})`;
                    } else {
                        el.style.opacity = '';
                        el.style.transform = '';
                    }
                } else {
                    el.style.opacity = '';
                    el.style.transform = '';
                }

                if (dist < nearestDist) { nearestDist = dist; nearestId = tab.id; }
            });
            return nearestId;
        };

        let raf = 0;
        let idleTimer: ReturnType<typeof setTimeout>;
        const onScroll = () => {
            hasInteractedRef.current = true;
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(updateFadeAndGetNearest);
            clearTimeout(idleTimer);
            // D9 fix (real bug, not cosmetic): auto-selecting "whatever's nearest
            // center" on scroll-settle only makes sense in mobile single-tab-
            // at-a-time mode. Once several tabs are simultaneously visible
            // (tablet/small-laptop widths), the tab geometrically closest to the
            // container's center is essentially arbitrary and has nothing to do
            // with what the user tapped — this was overriding an explicit tap on
            // Meetings/Audit Logs a few hundred ms later, snapping back to
            // whichever tab (e.g. Groups) happened to sit nearest center, and
            // also fighting a manual scroll-left attempt to reveal the first tab.
            // Below `sm` (640px), only ~1 tab fits — that's the only regime
            // where "nearest center" and "the tab the user is looking at" are
            // the same thing, so idle-auto-select is scoped to it.
            const mobileLike = container.clientWidth < 640;
            if (!mobileLike) return;
            idleTimer = setTimeout(() => {
                const nearest = updateFadeAndGetNearest();
                if (nearest && nearest !== activeTabRef.current) onSelect(nearest);
            }, 120);
        };
        updateFadeAndGetNearest();
        container.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            container.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            cancelAnimationFrame(raf);
            clearTimeout(idleTimer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tabs, onSelect]);

    useEffect(() => {
        const el = itemRefs.current[activeTab];
        const container = containerRef.current;
        if (!el || !container) return;
        const mobileLike = container.clientWidth < 640;
        const overflowing = container.scrollWidth > container.clientWidth + 1;

        if (mobileLike && !hasInteractedRef.current && tabs[0]?.id === activeTab) {
            container.scrollTo({ left: 0, behavior: 'auto' });
            return;
        }

        // Desktop: never re-center on tab change — it shifts the whole module laterally.
        if (!mobileLike || !overflowing) return;

        const containerRect = container.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const dist = Math.abs((rect.left + rect.width / 2) - (containerRect.left + containerRect.width / 2));
        if (dist > 4) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, [activeTab, tabs]);

    return (
        <div className="relative min-w-0">
            {edgeFade.left && (
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-surface via-surface/80 to-transparent"
                />
            )}
            {edgeFade.right && (
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-surface via-surface/80 to-transparent"
                />
            )}
            <TabsList
                ref={containerRef}
                className="flex h-auto min-h-10 w-full max-w-full items-center justify-start sm:justify-start gap-2 overflow-x-auto overflow-y-visible scrollbar-hide rounded-none border-none bg-transparent p-0 snap-x snap-mandatory sm:snap-none scroll-smooth px-[32%] sm:px-0 md:px-0 lg:px-0"
            >
                {tabs.map((tab) => (
                    <TabsTrigger
                        key={tab.id}
                        ref={(el) => { itemRefs.current[tab.id] = el; }}
                        value={tab.id}
                        onClick={() => { hasInteractedRef.current = true; onSelect(tab.id); }}
                        className="relative flex flex-shrink-0 snap-center items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-[color,background-color] duration-150 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=inactive]:bg-transparent data-[state=inactive]:text-textSecondary data-[state=inactive]:hover:bg-surfaceAlt data-[state=inactive]:hover:text-text border-0 shadow-none"
                    >
                        {activeTab === tab.id && (
                            <span className="sr-only">Current tab</span>
                        )}
                        <tab.icon className="w-4 h-4 relative z-10 flex-shrink-0" />
                        <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                    </TabsTrigger>
                ))}
            </TabsList>
        </div>
    );
}
