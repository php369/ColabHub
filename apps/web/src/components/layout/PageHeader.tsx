import { ReactNode } from 'react';
import { Breadcrumb } from '../ui/Breadcrumb';
import { cn } from '../../utils/cn';

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  breadcrumbItems?: { label: string; path?: string }[];
  actions?: ReactNode;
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
 * page-title level (`text-3xl font-bold`) — every section/card heading
 * beneath it must use a smaller level (`text-lg font-semibold` or below),
 * never larger.
 *
 * Always safe to render `position: sticky` unconditionally: AppLayout no
 * longer keeps a previous page instance mounted during an animated exit (see
 * AppLayout.tsx's route-transition comment) — a page is only ever in the DOM
 * while it's the live route, so there is never a second, stale `PageHeader`
 * around to compete for the same sticky slot.
 */
export function PageHeader({ title, description, icon, breadcrumbItems, actions, className }: PageHeaderProps) {
  return (
    <div className={cn(
      'sticky top-0 z-10 -mx-4 lg:-mx-8 px-4 lg:px-14 -mt-6 lg:-mt-8 pt-6 lg:pt-14 pb-6 bg-surface',
      className
    )}>
      <div className="max-w-6xl mx-auto">
        {breadcrumbItems && breadcrumbItems.length > 1 && (
          <Breadcrumb items={breadcrumbItems} className="mb-4" />
        )}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <div className="p-3 bg-primary rounded-2xl shadow-lg shadow-primary/20 text-primary-foreground flex-shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-3xl font-bold text-text tracking-tight truncate !leading-[1.35] pb-0.5">{title}</h1>
              {description && <p className="text-textSecondary text-sm mt-1">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
        </div>
      </div>
    </div>
  );
}
