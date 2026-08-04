import { ReactNode } from 'react';

interface StickyModuleHeaderProps {
    /** Live measured page-header height (see `useElementHeight` in MasterControlPage) — not a
     * hardcoded pixel guess, since header height varies by breakpoint and content. */
    offset: number;
    children: ReactNode;
}

/**
 * D9 sticky-scroll layering: each module's own title+toolbar row sticks just
 * below the (sticky) page header, while the module's list/table content
 * scrolls underneath and disappears behind it — physically inside the
 * module's own card, never moved to a page-level header.
 *
 * The negative x/top margins cancel the parent `GlassCard`'s padding, so this
 * cap reaches the card's true edges. It owns the curved top edge and continues
 * the side strokes down to its bottom edge. The parent side strokes are behind
 * it and appear only below the header, keeping the frame continuous without a
 * second line crossing the curve. */
const CARD_CORNER_RADIUS_PX = 12;

export function StickyModuleHeader({ offset, children }: StickyModuleHeaderProps) {
    return (
        <div
            className="sticky z-10 -mx-4 md:-mx-8 -mt-4 md:-mt-8 px-4 md:px-8 pt-3 md:pt-5 pb-3 md:pb-4 rounded-t-xl border-x border-t border-border/40 bg-surface/80 backdrop-blur-xl"
            style={{ top: Math.max(offset - CARD_CORNER_RADIUS_PX, 0) }}
        >
            {children}
        </div>
    );
}
