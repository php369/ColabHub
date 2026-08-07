import { motion } from 'framer-motion';
import { INK } from '../../../components/modals/onboarding/fields';

/**
 * Institution-enrollment-themed illustrations, same hand-drawn animated-line
 * technique as components/modals/onboarding/illustrations.tsx (pathLength
 * draw-in, spring entrances, pulsing sparkles) — new geometry, not a copy:
 * a building/enrollment motif instead of graduation, and a stamped-approval
 * seal instead of a diploma for the submission-success state.
 */

const stroke = {
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const fillBox: React.CSSProperties = { transformBox: 'fill-box', transformOrigin: 'center' };

const draw = (delay: number, duration = 0.7) => ({
  initial: { pathLength: 0, opacity: 0 },
  animate: { pathLength: 1, opacity: 1 },
  transition: { delay, duration, ease: 'easeInOut' as const },
});

function Sparkle({ x, y, size = 6, color = INK.terra, delay = 0 }: { x: number; y: number; size?: number; color?: string; delay?: number }) {
  return (
    <motion.g
      animate={{ opacity: [0.15, 1, 0.15], scale: [0.8, 1.1, 0.8] }}
      transition={{ duration: 2.4, repeat: Infinity, delay, ease: 'easeInOut' }}
      style={fillBox}
    >
      <path d={`M${x} ${y - size} v${size * 2} M${x - size} ${y} h${size * 2}`} {...stroke} stroke={color} strokeWidth={1.5} />
    </motion.g>
  );
}

/** Welcome-step hero: a simple institution building, drawn in with a couple of orbiting accents. */
export function EnrollmentHero({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 200" className={className} aria-hidden="true">
      <circle cx="120" cy="104" r="86" fill={INK.teal} opacity="0.08" />

      {/* building */}
      <motion.g initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
        <rect x="58" y="86" width="124" height="90" rx="6" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.6" />
        <motion.path d="M50 92 L120 46 L190 92" {...stroke} stroke={INK.charcoal} strokeWidth="2.2" {...draw(0.15, 0.6)} />
        <motion.path d="M120 46 V30" {...stroke} stroke={INK.terra} strokeWidth="2" {...draw(0.4, 0.35)} />
        <circle cx="120" cy="26" r="4" fill={INK.terra} />

        {/* columns */}
        <motion.path d="M74 176 V104 M92 176 V104 M110 176 V104 M130 176 V104 M148 176 V104 M166 176 V104" {...stroke} stroke={INK.teal} strokeWidth="2" {...draw(0.55, 0.7)} />
        <motion.rect x="106" y="140" width="28" height="36" rx="2" {...stroke} stroke={INK.charcoal} strokeWidth="1.6" {...draw(0.7, 0.4)} />
      </motion.g>

      <Sparkle x={38} y={72} color={INK.terra} delay={0.4} />
      <Sparkle x={206} y={90} size={5} color={INK.teal} delay={0.9} />
      <Sparkle x={198} y={168} size={4} color={INK.terra} delay={1.3} />
    </svg>
  );
}

/** Post-submission success: a document draws in, then a stamped seal comes down with a pulse ring. */
export function EnrollmentSubmitted({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 176" className={className} aria-hidden="true">
      <circle cx="120" cy="88" r="80" fill={INK.teal} opacity="0.08" />
      <motion.circle
        cx="160" cy="110" r="18" {...stroke} stroke={INK.terra} strokeWidth={1.5}
        initial={{ scale: 1, opacity: 0 }}
        animate={{ scale: [1, 2.3], opacity: [0.5, 0] }}
        transition={{ delay: 1.3, duration: 1, ease: 'easeOut' }}
        style={fillBox}
      />

      <motion.g initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }}>
        <rect x="36" y="28" width="150" height="122" rx="10" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.6" />
        <motion.path d="M56 58 H166" {...stroke} stroke={INK.charcoal} strokeWidth="2.2" {...draw(0.2, 0.5)} />
        <motion.path d="M56 74 H150" {...stroke} stroke={INK.faint} strokeWidth="1.4" {...draw(0.35, 0.4)} />
        <motion.path d="M56 90 H166 M56 106 H140" {...stroke} stroke={INK.faint} strokeWidth="1.3" {...draw(0.45, 0.5)} />
      </motion.g>

      {/* stamp coming down */}
      <motion.g
        initial={{ scale: 1.8, opacity: 0, y: -30 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ delay: 0.9, type: 'spring', stiffness: 260, damping: 16 }}
        style={fillBox}
      >
        <circle cx="160" cy="110" r="26" fill="none" stroke={INK.terra} strokeWidth="2.4" />
        <circle cx="160" cy="110" r="19" fill="none" stroke={INK.terra} strokeWidth="1.2" strokeDasharray="2 4" />
        <path d="M150 110 l7 7 l14 -15" {...stroke} stroke={INK.terraDeep} strokeWidth="3" />
      </motion.g>

      <Sparkle x={30} y={40} color={INK.terra} delay={1.5} />
      <Sparkle x={200} y={44} size={5} color={INK.teal} delay={1.7} />
      <Sparkle x={26} y={140} size={4} color={INK.teal} delay={2} />
      <Sparkle x={196} y={150} size={5} color={INK.terra} delay={1.8} />
    </svg>
  );
}
