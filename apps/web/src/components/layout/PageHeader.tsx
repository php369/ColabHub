import { ReactNode, forwardRef } from 'react';
import { Breadcrumb } from '../ui/Breadcrumb';
import { cn } from '../../utils/cn';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  /**
   * `well` — hairline bordered icon box (default).
   * `bare` — no box; icon sized to match the title (e.g. student Home greeting).
   */
  iconVariant?: 'well' | 'bare';
  breadcrumbItems?: { label: string; path?: string }[];
  actions?: ReactNode;
  /** Compact control pinned inline with the title row on mobile only (e.g. a collapsed search icon) — `actions` keeps its default stack-below-title behavior on mobile, this is for callers that need something to stay on the title's row instead. Hidden at `md:` and up (use `actions` for the desktop-visible equivalent). */
  mobileAction?: ReactNode;
  /** D9 fix: lets `actions` content (e.g. a search input) flex-grow/shrink within available
   * row space at `md:` and up, instead of sizing to its own content only. Without this, a
   * `flex-1` class on the caller's own actions content is inert — `actions` is wrapped in
   * PageHeader's own `flex-shrink-0` div, which has no `flex-grow` of its own to pass through,
   * so the inner `flex-1` has nothing to grow into. Also adds `md:justify-end` so a
   * capped-width child (e.g. `max-w-sm`) that doesn't consume all the grown space still sits
   * flush against the row's right edge instead of hugging the title's side of the gap — without
   * this a max-width child just floats at the start of its own (now oversized) growable
   * container, which reads as "next to the title" instead of "right-aligned to the row." Defaults
   * to false (current behavior, content-sized, no justify-end) for every existing caller; opt in
   * only where `actions` needs to responsively fill the row instead of wrapping to its own line
   * below the title at in-between widths. */
  actionsGrow?: boolean;
  /**
   * Fill-height pages (Master Control): no sticky bleed, symmetric vertical rhythm,
   * title aligns with the same top margin as scrolling pages without extra offset.
   */
  fillHeight?: boolean;
  className?: string;
}

/**
 * Shared page-title/breadcrumb block (D7.0 primitive — R23/R26). Pages stop
 * hand-rolling their own `<h1>`/breadcrumb markup and their own outer
 * `min-h-screen p-* max-w-* mx-auto` wrapper (AppLayout already owns
 * padding/width/scroll — that redundant per-page wrapping, with different
 * one-off values per author, is R15's actual source, not a page-by-page
 * styling gap). Sticky within AppLayout's scroll container so the title
 * stays pinned while page content scrolls beneath it.
 *
 * `-mx-4 lg:-mx-8` cancels AppLayout's own content-gutter margin (`px-4`
 * mobile / `p-8` desktop — AppLayout's `isMobile` breakpoint is the same
 * 1024px as Tailwind's `lg`) so the sticky header's background reaches full
 * width (covering the padding gutters) instead of leaving scrolled content
 * visible in strips on either side; `-mt-6 lg:-mt-8` does the same
 * vertically so the gap above the title doesn't visibly collapse the instant
 * scroll-driven stickiness kicks in (the gap becomes part of the sticky box
 * itself instead of sitting above it as ordinary scrollable content).
 *
 * The *reapplied* padding (`px-4 lg:px-14`, `pt-6 lg:pt-14`) is deliberately
 * larger than what was cancelled (AppLayout's own `p-8` = 32px desktop) —
 * every pre-existing page (e.g. coordinator's own Meetings page, the locked
 * reference for "this margin looks right") additionally wraps its content in
 * its own `p-6` (24px) on top of AppLayout's `p-8`, for a total 56px = `14`
 * in Tailwind's spacing scale. `PageHeader` reproduces that same 56px total
 * directly via the reapplied value (56px net, once the cancelled 32px is
 * backed out) so the notification bell (`fixed top-6 right-6`, 24px inset)
 * and feedback button (`fixed bottom-6 right-6`) both sit with real
 * breathing room outside the content, uniformly on all four sides — not
 * fighting the same corners content is using. Mobile is unaffected
 * (unprefixed values still net to AppLayout's own mobile padding, unchanged)
 * since the corner-icon crowding this exists to fix is a desktop-only
 * concern (the mobile header carries its own icons inline, not floating).
 *
 * The title/breadcrumb/actions row itself is capped at `max-w-6xl mx-auto`
 * (not the full sticky bleed width) so it lines up with the same
 * `max-w-6xl` reading column every page's content below it uses — matching
 * the Meetings page's original proportions, which is the locked reference
 * width for every page (not AppLayout's wider `max-w-7xl` shell bound). Any
 * page's own content wrapper below `PageHeader` must apply the *same* extra
 * `lg:px-6 lg:pb-6` (24px on top of AppLayout's inherited 32px = 56px, the
 * non-bleeding equivalent of this element's `lg:px-14`) on an outer div
 * wrapping its own `max-w-6xl mx-auto` inner div, or the two won't align.
 *
 * Type scale (R26, also documented in SIGNAL_DESIGN_SYSTEM.md): this is the
 * page-title level (`text-3xl font-bold` at `md:` and up) — every
 * section/card heading beneath it must use a smaller level (`text-lg
 * font-semibold` or below), never larger.
 *
 * Mobile title (D9): below `md:` the title clamps to 2 lines instead of
 * truncating to one — `truncate` on a real page title (as opposed to a
 * single fixed-format value like an email address) silently drops words a
 * user needs, whereas wrapping to a second line costs a few px of height
 * `AppLayout`'s scroll container already has. `truncate` only applies at
 * `md:` and up, where the title sits beside `actions` on one row and a
 * runaway title would otherwise push/clip the actions block.
 *
 * Always safe to render `position: sticky` unconditionally: AppLayout no
 * longer keeps a previous page instance mounted during an animated exit (see
 * AppLayout.tsx's route-transition comment) — a page is only ever in the DOM
 * while it's the live route, so there is never a second, stale `PageHeader`
 * around to compete for the same sticky slot.
 */
export const PageHeader = forwardRef<HTMLDivElement, PageHeaderProps>(function PageHeader(
  { title, description, icon, iconVariant = 'well', breadcrumbItems, actions, mobileAction, actionsGrow, fillHeight, className },
  ref
) {
  return (
    <div ref={ref} className={cn(
      fillHeight
        ? 'shrink-0 z-20 -mt-6 lg:-mt-8 bg-surface pt-6 lg:pt-14 pb-6 lg:px-6'
        : 'sticky top-0 z-20 -mx-4 lg:-mx-8 px-4 lg:px-14 -mt-6 lg:-mt-8 pt-6 lg:pt-14 pb-6 bg-surface',
      className
    )}>
      <div className="max-w-6xl mx-auto">
        {breadcrumbItems && breadcrumbItems.length > 1 && (
          <Breadcrumb items={breadcrumbItems} className="mb-4" />
        )}
        {/* md:flex-wrap (D8): a wide `actions` block drops to its own line instead of
            squeezing the title into `truncate` at viewport widths where both don't fit
            side by side (found via a dynamic title, e.g. Home's "Welcome back, {name}!"). */}
        <div className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-4">
          {/* items-start (D9): mobileAction is a fixed-size icon button — center-aligning
              it against a title block that can wrap to 2 lines (line-clamp-2 above) makes
              it float mid-block instead of sitting level with the title's first line. */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {icon && (
                iconVariant === 'bare' ? (
                  <span className="inline-flex shrink-0 items-center justify-center text-primary [&_svg]:h-7 [&_svg]:w-7 sm:[&_svg]:h-8 sm:[&_svg]:w-8 md:[&_svg]:h-9 md:[&_svg]:w-9">
                    {icon}
                  </span>
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                    {icon}
                  </div>
                )
              )}
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-text tracking-tight leading-tight md:!leading-[1.35] pb-0.5 line-clamp-2 md:truncate">{title}</h1>
                {description && <p className="text-textSecondary text-xs sm:text-sm mt-1 line-clamp-2 md:truncate">{description}</p>}
              </div>
            </div>
            {mobileAction && <div className="flex-shrink-0 md:hidden">{mobileAction}</div>}
          </div>
          {actions && (
            <div className={cn('flex items-center gap-2 flex-shrink-0', actionsGrow && 'md:flex-1 md:min-w-0 md:justify-end')}>
              {actions}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
