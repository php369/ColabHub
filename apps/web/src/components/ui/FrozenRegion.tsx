import { ReactNode, useEffect, useRef } from 'react';
import { cn } from '../../utils/cn';

interface FrozenRegionProps {
  /** When true the wrapped content is blurred + made inert, and `overlay` is shown on top. */
  active: boolean;
  /** Message rendered — un-blurred and interactive — centred over the frozen content. */
  overlay: ReactNode;
  children: ReactNode;
  className?: string;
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
 * The blurred subtree is `overflow-hidden` + `min-h-0` so tall page content
 * can't grow the flex chain and hand the app card a scrollbar — it stays
 * clamped to the visible area, frozen and static, and the overlay centres in
 * that visible box (below the sticky page header), not in a virtual full-
 * content-height box that needs scrolling to reach.
 */
export function FrozenRegion({ active, overlay, children, className }: FrozenRegionProps) {
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = contentRef.current;
    if (node) node.inert = active;
  }, [active]);

  if (!active) return <>{children}</>;

  return (
    <div className={cn('relative flex min-h-0 flex-1 flex-col overflow-hidden', className)}>
      <div
        ref={contentRef}
        aria-hidden
        className="flex min-h-0 flex-1 flex-col select-none overflow-hidden opacity-60 blur-sm pointer-events-none motion-safe:transition-[filter,opacity] motion-safe:duration-300"
      >
        {children}
      </div>
      <div className="absolute inset-0 z-10 flex items-center justify-center overflow-y-auto p-4 sm:p-6">
        {overlay}
      </div>
    </div>
  );
}
