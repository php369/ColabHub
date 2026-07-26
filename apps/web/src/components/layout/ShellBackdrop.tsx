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
 */

const SLOTS = [
  { top: 60, left: -60, size: 220 },
  { top: 340, left: 80, size: 180 },
  { top: 600, left: -20, size: 200 },
];

interface ShellBackdropProps {
  /** Role's nav accent colors, in nav order, de-duplicated (getRoleNavColors). */
  colors: string[];
  /** Index into `colors` of the currently active page (getActiveNavColorIndex). */
  activeIndex: number;
}

export function ShellBackdrop({ colors, activeIndex }: ShellBackdropProps) {
  const { isDark } = useTheme();
  const alphas = isDark ? [0.5, 0.4, 0.32] : [0.4, 0.32, 0.28];
  const washOpacity = isDark ? 'bg-background/45' : 'bg-background/55';

  const n = colors.length;
  const windowColors = SLOTS.map((_, i) => colors[(activeIndex + i) % n]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-background">
      {windowColors.map((color, i) => (
        <motion.div
          key={color}
          className="absolute rounded-full blur-[48px] transition-colors duration-500"
          initial={false}
          animate={{ top: SLOTS[i].top, left: SLOTS[i].left, width: SLOTS[i].size, height: SLOTS[i].size }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
          style={{ backgroundColor: withAlpha(color, alphas[i]) }}
        />
      ))}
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
