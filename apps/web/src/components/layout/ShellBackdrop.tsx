import { motion } from 'framer-motion';
import { withAlpha } from '../../utils/color';
import { useTheme } from '../../hooks/ui/useTheme';

/**
 * Shared shell backdrop (Signal design system — the two-layer depth model in
 * docs/design/SIGNAL_DESIGN_SYSTEM.md's "Sidebar / shell chrome" section).
 * One backdrop spans the entire shell, behind both the nav and the content
 * gutter — nav items sit directly on it (no separate sidebar panel
 * background), and the only fully opaque surface is the floating content
 * card painted on top of it in AppLayout.
 *
 * Structurally matches the actual Claude Design reference (Turn 4a/4b of the
 * source project): crisp solid circles + a `backdrop-filter: blur()` glass
 * wash on top. In practice, real Chrome backdrop-filter sampling dilutes a
 * small colored circle against a much larger canvas far more than the
 * reference's static rendering implied, so the circles also get a direct CSS
 * blur here (the reference doesn't need it, since it's a static render).
 *
 * The cluster *rotates* through the current role's full nav-accent sequence
 * rather than only recoloring one static sphere: the active page's color
 * always sits in the dominant (top) slot, and the next colors in the role's
 * own nav order fill the mid/bottom slots — each sphere is keyed by its own
 * color, so when the active page changes, spheres that stay in the window
 * spring to their new slot (a visible rotation), spheres that fall out of
 * the 3-slot window fade away, and the next one in sequence fades in.
 *
 * Live-testing follow-up (still D7.0 item 8): anchoring every color's sphere
 * independently to *its own* real nav-row position (one version of this fix)
 * made the dominant sphere correctly sit behind whichever page is actually
 * active, but killed the springy rotation — each sphere now had a fixed y
 * position it never left, so nothing visibly moved between the 3 slots
 * anymore, only which colors faded in/out of view. The fix here anchors only
 * the *band's center* to the active item's real row (still exactly correct —
 * requirement 8's whole point) and keeps the other two slots at their
 * original fixed offset *relative to that center* (the same spacing the old
 * hardcoded SLOTS used). All three spheres then share one spring target that
 * moves with the real active row, so the whole arc glides together as a unit
 * — the orbiting motion is back, anchored to real position instead of a
 * static 3-slot loop.
 */

const SLOTS = [
  { top: 60, left: -60, size: 220 },
  { top: 340, left: 80, size: 180 },
  { top: 600, left: -20, size: 200 },
];

// Each slot's vertical offset from the dominant (top) slot, in the original
// static layout — preserved so the band keeps its shape while its anchor
// point (the dominant slot) moves to track the real active nav row.
const SLOT_OFFSETS = SLOTS.map((slot) => slot.top - SLOTS[0].top);

interface ShellBackdropProps {
  /** Role's nav accent colors, in nav order, de-duplicated (getRoleNavColors). */
  colors: string[];
  /** Index into `colors` of the currently active page (getActiveNavColorIndex). */
  activeIndex: number;
  /**
   * Real measured nav-item positions, keyed by that item's own color
   * (`NavItemPositionsContext`, published by `Sidebar`). When a color's
   * position is known, its sphere anchors to that item's actual row
   * (vertically) instead of the hardcoded `SLOTS` fallback — D7.0 item 8:
   * previously a sphere's screen position was a fixed 3-slot sequence with
   * no relationship to which nav row was actually active, so clicking a
   * page anywhere but the top of the list showed its sphere in the wrong
   * place. Horizontal offset and size stay from `SLOTS` (the clustered
   * "peeking from behind nav" look is a deliberate visual spec, not tied to
   * item width).
   */
  itemPositions?: Record<string, { top: number; left: number; width: number; height: number }>;
}

export function ShellBackdrop({ colors, activeIndex, itemPositions }: ShellBackdropProps) {
  const { isDark } = useTheme();
  const alphas = isDark ? [0.5, 0.4, 0.32] : [0.4, 0.32, 0.28];
  const washOpacity = isDark ? 'bg-background/45' : 'bg-background/55';

  const n = colors.length;
  const windowColors = SLOTS.map((_, i) => colors[(activeIndex + i) % n]);

  // Anchor the whole band to the *active* color's real measured row — the
  // dominant (top) slot's target top, before its own size is subtracted out
  // below. Falls back to the original static top when no measurement exists
  // yet (first paint, before Sidebar's effect has run).
  const activeColor = colors[activeIndex];
  const activeMeasured = itemPositions?.[activeColor];
  const bandCenterTop = activeMeasured
    ? activeMeasured.top + activeMeasured.height / 2 - SLOTS[0].size / 2
    : SLOTS[0].top;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-background">
      {windowColors.map((color, i) => {
        const size = SLOTS[i].size;
        const top = bandCenterTop + SLOT_OFFSETS[i];
        const left = SLOTS[i].left;
        return (
          <motion.div
            key={color}
            className="absolute rounded-full blur-[48px] transition-colors duration-500"
            initial={false}
            animate={{ top, left, width: size, height: size }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            style={{ backgroundColor: withAlpha(color, alphas[i]) }}
          />
        );
      })}
      {/* Glass wash on top for the frosted quality (softens further + grain below). */}
      <div className={`absolute inset-0 ${washOpacity} backdrop-blur-[32px] backdrop-saturate-[1.6]`} />
      {/* Grain so the wash reads as soft paper texture, not flat color. */}
      <svg className="absolute inset-0 h-full w-full opacity-[0.035] mix-blend-multiply" aria-hidden="true">
        <filter id="shell-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#shell-grain)" />
      </svg>
    </div>
  );
}
