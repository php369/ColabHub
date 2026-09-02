import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../utils/cn';

interface FrozenRegionProps {
  /** When true the wrapped content is blurred + made inert, and `overlay` is shown on top. */
  active: boolean;
  /** Message rendered — un-blurred and interactive — centred over the frozen content. */
  overlay: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Nearest scrollable ancestor, or null when the page scrolls on the window. */
function nearestScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body) {
    const oy = getComputedStyle(node).overflowY;
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Freezes a page's content region once an action window has ended: the content
 * behind is blurred and made `inert` (no pointer/keyboard reach, hidden from
 * assistive tech), with `overlay` centred on top.
 *
 * The overlay is a *sibling* of the blurred node, never a child — `filter:
 * blur()` blurs descendants and turns the element into a containing block for
 * `position: fixed`, so any dialog/modal must stay mounted outside this
 * component. When inactive it renders `children` untouched (no extra wrapper,
 * no stacking context).
 *
 * While active the wrapper is pinned to an explicit pixel height equal to the
 * visible pane below its own top edge (measured against the nearest scroll
 * ancestor) and clips its overflow. Page content — however tall, and whether it
 * arrives before or after this mounts — can't grow the flex chain or hand the
 * app card a scrollbar; the backdrop stays static and the overlay stays centred
 * in the visible area, not in a virtual full-content-height box.
 */
export function FrozenRegion({ active, overlay, children, className }: FrozenRegionProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.inert = active;
  }, [active]);

  useLayoutEffect(() => {
    if (!active) {
      setHeight(null);
      return;
    }
    const wrap = wrapRef.current;
    if (!wrap) return;
    const scroller = nearestScrollParent(wrap);

    const measure = () => {
      const el = wrapRef.current;
      if (!el) return;
      const scRect = scroller ? scroller.getBoundingClientRect() : null;
      const scrollTop = scroller ? scroller.scrollTop : window.scrollY;
      const viewportH = scroller ? scroller.clientHeight : window.innerHeight;
      // Our top offset within the scroll *content* — scroll-position
      // independent, so it's correct even before Lenis settles scrollTop.
      const top = el.getBoundingClientRect().top - (scRect ? scRect.top : 0) + scrollTop;
      // Bottom padding of our positioned container sits below us in the same
      // scroll viewport — subtract it so nothing is left to scroll (best
      // effort; the rAF pass below is the exact correction).
      const op = el.offsetParent as HTMLElement | null;
      const padBottom = op ? parseFloat(getComputedStyle(op).paddingBottom) || 0 : 0;
      const next = Math.max(viewportH - top - padBottom, 240);
      // Guard the ResizeObserver feedback loop: our height change is what makes
      // the scrollbar (and thus clientHeight) change.
      setHeight(prev => (prev != null && Math.abs(prev - next) <= 1 ? prev : next));

      requestAnimationFrame(() => {
        const s = scroller;
        if (!s || !wrapRef.current) return;
        // By now the clamp has committed and the scroll range is gone — safe to
        // pin to the top without Lenis restoring a stale target.
        s.scrollTop = 0;
        const over = s.scrollHeight - s.clientHeight;
        if (over > 1) setHeight(prev => (prev == null ? prev : Math.max(prev - over, 240)));
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    if (scroller) ro.observe(scroller);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active]);

  if (!active) return <>{children}</>;

  return (
    <div
      ref={wrapRef}
      className={cn('relative flex flex-col overflow-hidden', className)}
      style={height != null ? { height } : undefined}
    >
      <div
        ref={contentRef}
        aria-hidden
        className="flex min-h-0 flex-1 flex-col select-none overflow-hidden opacity-60 blur-sm pointer-events-none"
      >
        {children}
      </div>
      <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto p-4 sm:p-6">
        {overlay}
      </div>
    </div>
  );
}
