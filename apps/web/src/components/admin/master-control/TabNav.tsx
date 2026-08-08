import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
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
    // D9 fix: a dead-centered first tab gives no visual hint there's anything
    // to scroll to — bias it left-of-center on initial mount only (revealing
    // the second tab's edge) so the carousel reads as scrollable. Any real
    // interaction (tap or scroll-settle) clears this so returning to the
    // first tab later centers it normally.
    const hasInteractedRef = useRef(false);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        // Updates the fade/scale falloff for every item AND returns whichever
        // is currently nearest the container's center — used both by the
        // continuous scroll handler (fade only) and the idle-debounced one
        // (which also selects, so a slide-and-release lands on whatever's
        // centered when the user lets go, not just a tap). No-ops (full
        // opacity/scale, no centering) when the row doesn't actually overflow
        // — a wide desktop with room for all 6 tabs shouldn't fade edges that
        // aren't hiding anything.
        const updateFadeAndGetNearest = () => {
            const containerRect = container.getBoundingClientRect();
            const containerCenter = containerRect.left + containerRect.width / 2;
            const maxDist = containerRect.width / 2;
            const overflowing = container.scrollWidth > container.clientWidth + 1;
            // D9 fix (round 4, real bug): this "nearest-center" fade/scale is a
            // mobile single-tab-carousel affordance — it's meant to read as
            // "this is the one you're looking at." At tablet/small-laptop
            // widths several tabs are visible at once, so "nearest geometric
            // center" is essentially arbitrary (usually just whichever tab
            // happens to sit in the middle of the row, e.g. Applications/
            // Groups) and has nothing to do with which tab is actually
            // *selected* — the selection pill (`motion.div` below, keyed off
            // `activeTab === tab.id`) is the real, scroll-position-independent
            // signal. Live-reported: tapping User Management/Audit Logs did
            // select them (pill moved, content changed) and did scroll them
            // into view, but the fade/scale kept the visual "focus" look on
            // whatever stayed centered, so the actually-active edge tab still
            // read as dim/small — a second, competing "focus" signal that
            // disagreed with the real one. Scoping this physics to mobileLike
            // (<640px, same threshold idle-auto-select already uses) removes
            // the competing signal outside the regime it was designed for;
            // wider widths render every tab at full opacity/scale and let the
            // pill alone communicate selection.
            const mobileLike = container.clientWidth < 640;
            let nearestId: string | undefined;
            let nearestDist = Infinity;
            tabs.forEach((tab) => {
                const el = itemRefs.current[tab.id];
                if (!el) return;
                const rect = el.getBoundingClientRect();
                const itemCenter = rect.left + rect.width / 2;
                const dist = Math.abs(itemCenter - containerCenter);
                if (overflowing && mobileLike) {
                    const t = Math.min(dist / maxDist, 1);
                    el.style.opacity = String(1 - t * 0.65);
                    el.style.transform = `scale(${1 - t * 0.15})`;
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

        // Left-biased initial rest position for the first tab (D9 fix #3):
        // scrolling to 0 puts the first pill near the container's own left
        // inset (the `px-[32%]` below) instead of dead-center, so the next
        // pill's edge is visible as a scroll affordance. Mobile-only (see the
        // scroll handler above for why) and one-time; a no-op anyway once the
        // row doesn't overflow (nothing to scroll to 0).
        if (mobileLike && !hasInteractedRef.current && tabs[0]?.id === activeTab) {
            container.scrollTo({ left: 0, behavior: 'auto' });
            return;
        }

        // D9 fix (round 4): center the selected tab at every width, not just
        // mobile. Round 3 special-cased `!mobileLike` to `inline: 'nearest'`
        // (only scroll if the tab is *fully* out of view) specifically to
        // stop fighting the idle-auto-select handler above — but `'nearest'`
        // also means a tab that's merely *partially* clipped or sitting in
        // the fade-dimmed edge zone (not fully hidden) never gets scrolled
        // at all, which is what "User Management/Project Registry don't move
        // in, stay faded, only Meetings/Audit Logs (fully off-screen) scroll"
        // actually was. The real fix for the original "stuck on Groups" bug
        // was scoping *idle-auto-select* to mobileLike (done above) — once
        // that's the only thing gated, `!mobileLike`'s `activeTab` only ever
        // changes from an explicit tap, so there's no competing behavior
        // left for a full re-center to fight, and centering is what actually
        // pulls a tab out of the dimmed edge zone into full visibility.
        const containerRect = container.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const dist = Math.abs((rect.left + rect.width / 2) - (containerRect.left + containerRect.width / 2));
        // Skip scrollIntoView if already centered — avoids a redundant no-op
        // scroll, and (for mobileLike specifically) avoids re-triggering the
        // idle-select handler on every settle from the scroll this itself causes.
        if (dist > 4) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, [activeTab, tabs]);

    return (
        <TabsList
            ref={containerRef}
            // D9 fix (round 4, two stacked bugs, both needed for scroll to work
            // at tablet/small-laptop widths):
            //
            // 1) The shared TabsList base (components/ui/tabs.tsx) hardcodes
            // `sm:justify-center` — tailwind-merge doesn't dedupe it against
            // this unprefixed `justify-start` (different variant scope, so
            // both survive the merge), and `sm:justify-center` wins the
            // cascade at 640px+. Explicit `sm:justify-start` (same variant
            // scope as the base class it needs to beat) is what actually
            // overrides it — real bug, correct layout needs left alignment,
            // but fixing it alone did NOT restore scrolling (see #2).
            //
            // 2) `snap-x snap-mandatory` was applied unconditionally. Native
            // CSS scroll-snap intercepts *any* scroll-position change —
            // confirmed live that even a direct `nav.scrollLeft = 60` property
            // assignment read back a different, snapped value on the very
            // next microtask, and `scrollIntoView()`/`scrollTo()` were
            // silently overridden the same way — the browser was snapping
            // back to whatever pill was already snap-aligned regardless of
            // the JS-requested target. Mandatory snap-to-each-pill only makes
            // sense in the mobile single-tab-at-a-time carousel (mobileLike,
            // <640px, matching the same threshold idle-auto-select already uses);
            // at wider widths several tabs are visible at once and this
            // component's own effect already owns centering, so native
            // snapping there only fights it. `sm:snap-none` turns snapping
            // off for exactly the regime where it was blocking every
            // programmatic scroll.
            className="flex h-auto w-full max-w-full items-center justify-start sm:justify-start gap-2 overflow-x-auto scrollbar-hide rounded-none border-none bg-transparent p-0 snap-x snap-mandatory sm:snap-none scroll-smooth px-[32%] sm:px-16 md:px-8 lg:px-2 xl:px-0"
        >
            {tabs.map((tab) => (
                <TabsTrigger
                    key={tab.id}
                    ref={(el) => { itemRefs.current[tab.id] = el; }}
                    value={tab.id}
                    onClick={() => { hasInteractedRef.current = true; onSelect(tab.id); }}
                    className="relative flex flex-shrink-0 snap-center items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition-[opacity,transform] duration-150 data-[state=active]:text-text data-[state=inactive]:text-textSecondary bg-surface/50 border border-border/60 backdrop-blur-md data-[state=active]:bg-transparent data-[state=active]:border-transparent"
                >
                    {/* Grey, shadowless highlight (D9) — used identically at every
                        viewport now; the earlier desktop-only bg-primary + shadow-lg
                        treatment read as a floating ribbon and was inconsistent with
                        mobile's flat grey pill, so it's gone. */}
                    {activeTab === tab.id && (
                        <motion.div
                            layoutId="master-control-active-tab"
                            className="absolute inset-0 z-[-1] rounded-2xl bg-surfaceAlt border border-border"
                            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                        />
                    )}
                    <tab.icon className="w-4 h-4 relative z-10 flex-shrink-0" />
                    <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                </TabsTrigger>
            ))}
        </TabsList>
    );
}
