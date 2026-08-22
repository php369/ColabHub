import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { cn } from '../../../utils/cn';
import type { TrackPathStep } from './types';
import { buildTrackPathSteps } from './utils';

const STATE_META = {
    open: { label: 'Active', timing: (step: TrackPathStep) => `Closes ${formatBoundary(step.endDate!, step.state)}` },
    upcoming: { label: 'Upcoming', timing: (step: TrackPathStep) => `Opens ${formatBoundary(step.startDate!, step.state)}` },
    closed: { label: 'Ended', timing: (step: TrackPathStep) => `Closed ${formatBoundary(step.endDate!, step.state)}` },
    unscheduled: { label: 'Not scheduled', timing: () => 'Dates to be announced' },
} as const;

const STEPS_PER_PAGE = 3;
const MOBILE_MAX_WIDTH = 767;
const SCROLL_EDGE_EPS = 4;

function getStepScrollLeft(step: HTMLElement, scrollEl: HTMLElement) {
    const containerLeft = scrollEl.getBoundingClientRect().left;
    const stepLeft = step.getBoundingClientRect().left;
    return scrollEl.scrollLeft + (stepLeft - containerLeft);
}

function getAnchorStepIndex(stepRefs: (HTMLLIElement | null)[], scrollEl: HTMLDivElement) {
    const scrollLeft = scrollEl.scrollLeft;
    let anchor = 0;

    for (let i = 0; i < stepRefs.length; i++) {
        const step = stepRefs[i];
        if (!step) continue;
        if (getStepScrollLeft(step, scrollEl) <= scrollLeft + SCROLL_EDGE_EPS) {
            anchor = i;
        } else {
            break;
        }
    }

    return anchor;
}

function formatBoundary(date: string, state: TrackPathStep['state']) {
    const d = new Date(date);
    if (state === 'closed') return format(d, 'd MMM');
    return format(d, 'd MMM, h:mm a');
}

function getFocusStepIndex(steps: TrackPathStep[]) {
    const openIdx = steps.findIndex(s => s.state === 'open');
    if (openIdx >= 0) return openIdx;

    const upcomingIdx = steps.findIndex(s => s.state === 'upcoming');
    if (upcomingIdx >= 0) return upcomingIdx;

    const lastClosedIdx = steps.reduce((acc, s, i) => (s.state === 'closed' ? i : acc), -1);
    if (lastClosedIdx >= 0) {
        const nextIdx = steps.findIndex((s, i) => i > lastClosedIdx && s.state !== 'closed');
        return nextIdx >= 0 ? nextIdx : lastClosedIdx;
    }

    return 0;
}

function useIsMobile() {
    const [isMobile, setIsMobile] = useState(
        () => typeof window !== 'undefined' && window.innerWidth <= MOBILE_MAX_WIDTH
    );

    useEffect(() => {
        const mq = window.matchMedia(`(max-width: ${MOBILE_MAX_WIDTH}px)`);
        const update = () => setIsMobile(mq.matches);
        update();
        mq.addEventListener('change', update);
        return () => mq.removeEventListener('change', update);
    }, []);

    return isMobile;
}

interface TrackPathTimelineProps {
    windows: Parameters<typeof buildTrackPathSteps>[0]['windows'];
    dom: Parameters<typeof buildTrackPathSteps>[0]['dom'];
}

/** Term-plan stepper — touch scroll on mobile, arrow paging on desktop. */
export function TrackPathTimeline({ windows, dom }: TrackPathTimelineProps) {
    const steps = useMemo(() => buildTrackPathSteps({ windows, dom }), [windows, dom]);
    const scrollRef = useRef<HTMLDivElement>(null);
    const stepRefs = useRef<(HTMLLIElement | null)[]>([]);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [hasOverflow, setHasOverflow] = useState(false);
    const isMobile = useIsMobile();

    const updateScrollHints = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        const overflow = el.scrollWidth - el.clientWidth > SCROLL_EDGE_EPS;
        setHasOverflow(overflow);
        setCanScrollLeft(el.scrollLeft > SCROLL_EDGE_EPS);
        setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > SCROLL_EDGE_EPS);
    }, []);

    useEffect(() => {
        stepRefs.current = stepRefs.current.slice(0, steps.length);
    }, [steps.length]);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el || steps.length === 0) return;

        updateScrollHints();

        const focusIdx = getFocusStepIndex(steps);
        const focusEl = stepRefs.current[focusIdx];
        if (focusEl) {
            focusEl.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
        }

        updateScrollHints();
        el.addEventListener('scroll', updateScrollHints, { passive: true });
        window.addEventListener('resize', updateScrollHints);
        return () => {
            el.removeEventListener('scroll', updateScrollHints);
            window.removeEventListener('resize', updateScrollHints);
        };
    }, [steps, updateScrollHints]);

    const scrollBySteps = (direction: -1 | 1) => {
        const el = scrollRef.current;
        if (!el) return;

        const anchor = getAnchorStepIndex(stepRefs.current, el);
        const targetIdx = direction === 1
            ? Math.min(anchor + STEPS_PER_PAGE, steps.length - 1)
            : Math.max(anchor - STEPS_PER_PAGE, 0);

        const targetEl = stepRefs.current[targetIdx];
        if (!targetEl) return;

        el.scrollTo({
            left: getStepScrollLeft(targetEl, el),
            behavior: 'smooth',
        });
    };

    if (steps.length === 0) return null;

    const showArrows = !isMobile && hasOverflow;

    return (
        <div className="relative">
            {canScrollLeft && (
                <div
                    className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-14 bg-gradient-to-r from-surface from-40% via-surface/95 to-transparent md:w-16"
                    aria-hidden
                />
            )}

            {canScrollRight && (
                <div
                    className="pointer-events-none absolute inset-y-0 right-0 z-[1] w-14 bg-gradient-to-l from-surface from-40% via-surface/95 to-transparent md:w-16"
                    aria-hidden
                />
            )}

            {showArrows && canScrollLeft && (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => scrollBySteps(-1)}
                    className="absolute left-1 top-1/2 z-[2] hidden h-8 w-8 -translate-y-1/2 rounded-full border-0 bg-surface/90 p-0 shadow-sm backdrop-blur-sm hover:rounded-full hover:bg-surfaceAlt hover:text-primary md:inline-flex"
                    aria-label="View previous steps"
                >
                    <ChevronLeft className="h-5 w-5" />
                </Button>
            )}

            {showArrows && canScrollRight && (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => scrollBySteps(1)}
                    className="absolute right-1 top-1/2 z-[2] hidden h-8 w-8 -translate-y-1/2 rounded-full border-0 bg-surface/90 p-0 shadow-sm backdrop-blur-sm hover:rounded-full hover:bg-surfaceAlt hover:text-primary md:inline-flex"
                    aria-label="View next steps"
                >
                    <ChevronRight className="h-5 w-5" />
                </Button>
            )}

            <div
                ref={scrollRef}
                className={cn(
                    'scrollbar-hide',
                    isMobile ? 'overflow-x-auto' : 'overflow-x-hidden',
                    showArrows && 'md:pl-12 md:pr-12'
                )}
            >
                <ol className="flex items-center gap-0 px-1 pb-1">
                    {steps.map((step, idx) => {
                        const meta = STATE_META[step.state];
                        const done = step.state === 'closed';
                        const active = step.state === 'open';
                        const upcoming = step.state === 'upcoming';
                        const unscheduled = step.state === 'unscheduled';

                        return (
                            <li
                                key={`${step.id}-${idx}`}
                                ref={el => { stepRefs.current[idx] = el; }}
                                className="flex shrink-0 items-center"
                            >
                                <div className="flex w-[108px] min-w-[108px] flex-col items-center gap-1.5 text-center">
                                    <div
                                        className={cn(
                                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold',
                                            done && 'border-primary bg-primary text-primary-foreground',
                                            active && 'border-primary bg-primary/10 text-primary shadow-[0_0_0_3px] shadow-primary/15',
                                            upcoming && 'border-warning/60 bg-warning/10 text-warning',
                                            unscheduled && 'border-dashed border-border bg-surfaceAlt text-muted-foreground'
                                        )}
                                    >
                                        {done ? (
                                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                                        ) : (
                                            idx + 1
                                        )}
                                    </div>

                                    <div className="w-full space-y-0.5 px-0.5">
                                        <p
                                            className={cn(
                                                'text-[10px] font-bold uppercase tracking-wide',
                                                active && 'text-primary',
                                                done && 'text-textSecondary',
                                                upcoming && 'text-warning',
                                                unscheduled && 'text-muted-foreground'
                                            )}
                                        >
                                            {meta.label}
                                        </p>
                                        <p className="text-xs font-semibold leading-snug text-text line-clamp-2">
                                            {step.label}
                                        </p>
                                        <p className="text-[10px] text-textSecondary">
                                            {meta.timing(step)}
                                        </p>
                                    </div>
                                </div>

                                {idx < steps.length - 1 && (
                                    <div
                                        className={cn(
                                            'mx-2 h-0.5 w-8 shrink-0 rounded-full sm:w-10',
                                            done ? 'bg-primary/50' : 'bg-border'
                                        )}
                                        aria-hidden
                                    />
                                )}
                            </li>
                        );
                    })}
                </ol>
            </div>
        </div>
    );
}
