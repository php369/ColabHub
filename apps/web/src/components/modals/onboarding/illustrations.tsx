import { motion } from 'framer-motion';
import { INK } from './fields';

/**
 * Hand-drawn-style animated line illustrations for onboarding v2.
 * All strokes are drawn in with framer-motion `pathLength`; accents alternate
 * between terracotta and dusty teal over charcoal/cream line work.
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

function PaperPlane({ x, y, color = INK.cream, flip = false }: { x: number; y: number; color?: string; flip?: boolean }) {
    return (
        <motion.g
            animate={{ y: [0, -7, 0], rotate: flip ? [0, -3, 0] : [0, 3, 0] }}
            transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            style={fillBox}
        >
            <g transform={`translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}`}>
                <path d="M0 9 L30 0 L13 22 L10 12 Z" {...stroke} stroke={color} strokeWidth={1.5} />
                <path d="M30 0 L10 12" {...stroke} stroke={color} strokeWidth={1.5} />
            </g>
        </motion.g>
    );
}

/* ------------------------------------------------------------------ */
/* Desktop left panel: winding milestone path synced to the live step  */
/* ------------------------------------------------------------------ */

// Two journeys: a 3-milestone curve (view-only flow) and a longer 4-milestone
// curve (student/faculty flow, which has the extra Calendar step). Each node's
// (x, y) below is an exact on-curve anchor of the matching path so every
// milestone circle sits on the line — never floating beside it.
const JOURNEY_PATH_3 = 'M60 430 C140 432 226 402 220 352 C214 306 92 314 84 264 C77 218 204 226 206 172 C208 128 172 104 150 78';
const JOURNEY_PATH_4 = 'M60 430 C132 434 230 396 218 358 C208 320 96 322 86 286 C78 250 224 250 214 214 C206 178 100 186 94 142 C90 116 126 96 150 78';
const NODES_3: { x: number; y: number; labelX: number; anchor: 'start' | 'end' }[] = [
    { x: 220, y: 352, labelX: 196, anchor: 'end' },
    { x: 84, y: 264, labelX: 108, anchor: 'start' },
    { x: 206, y: 172, labelX: 182, anchor: 'end' },
];
const NODES_4: { x: number; y: number; labelX: number; anchor: 'start' | 'end' }[] = [
    { x: 218, y: 358, labelX: 194, anchor: 'end' },
    { x: 86, y: 286, labelX: 110, anchor: 'start' },
    { x: 214, y: 214, labelX: 190, anchor: 'end' },
    { x: 94, y: 142, labelX: 118, anchor: 'start' },
];
const STEP_FRACTION_3 = [0.04, 0.3, 0.58, 0.83, 1];
const STEP_FRACTION_4 = [0.04, 0.2, 0.4, 0.6, 0.8, 1];

export function JourneyScene({
    step,
    labels,
    className,
}: {
    step: number;
    labels: readonly string[];
    className?: string;
}) {
    const fourMilestones = labels.length >= 4;
    const nodes = fourMilestones ? NODES_4 : NODES_3;
    const journeyPath = fourMilestones ? JOURNEY_PATH_4 : JOURNEY_PATH_3;
    const fractions = fourMilestones ? STEP_FRACTION_4 : STEP_FRACTION_3;
    const maxStep = fractions.length - 1;
    const summitStep = fourMilestones ? 5 : 4;
    const fraction = fractions[Math.min(step, maxStep)];
    return (
        <svg viewBox="0 0 300 460" className={className} aria-hidden="true">
            {/* ambient shapes */}
            <circle cx="150" cy="235" r="148" fill={INK.teal} opacity="0.07" />
            <motion.circle
                cx="150" cy="235" r="170" {...stroke} stroke={INK.tealLight} strokeWidth={1} strokeDasharray="2 9" opacity="0.35"
                animate={{ rotate: 360 }}
                transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
                style={fillBox}
            />
            <Sparkle x={46} y={110} color={INK.terra} delay={0.4} />
            <Sparkle x={258} y={252} size={5} color={INK.tealLight} delay={1.3} />
            <Sparkle x={38} y={330} size={5} color={INK.tealLight} delay={2.1} />
            <Sparkle x={244} y={92} size={6} color={INK.terra} delay={1.7} />
            <PaperPlane x={44} y={166} flip />

            {/* the journey */}
            <motion.path d={journeyPath} {...stroke} stroke={INK.cream} strokeWidth={1.5} strokeDasharray="1 8" opacity={0.5} {...draw(0.2, 1.2)} />
            <motion.path
                d={journeyPath} {...stroke} stroke={INK.terra} strokeWidth={2.5}
                initial={{ pathLength: 0 }}
                animate={{ pathLength: fraction }}
                transition={{ type: 'spring', stiffness: 55, damping: 20 }}
            />

            {/* flag at the summit */}
            <motion.g initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.5 }}>
                <path d="M150 76 V36" {...stroke} stroke={INK.cream} strokeWidth={1.8} />
                <motion.path
                    d="M150 38 L184 46 L150 56 Z"
                    fill={step >= summitStep ? INK.terra : 'none'}
                    stroke={step >= summitStep ? INK.terra : INK.cream}
                    strokeWidth={1.6}
                    strokeLinejoin="round"
                    animate={step >= summitStep ? { rotate: [0, -4, 2, 0] } : {}}
                    transition={{ duration: 0.8, delay: 0.3 }}
                    style={fillBox}
                />
            </motion.g>

            {/* milestones */}
            {nodes.slice(0, labels.length).map((n, i) => {
                const idx = i + 1;
                const done = step > idx;
                const current = step === idx;
                return (
                    <g key={i}>
                        {current && (
                            <motion.circle
                                cx={n.x} cy={n.y} r={13} {...stroke} stroke={INK.terra} strokeWidth={1.5}
                                animate={{ scale: [1, 1.6], opacity: [0.6, 0] }}
                                transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
                                style={fillBox}
                            />
                        )}
                        <motion.circle
                            cx={n.x} cy={n.y} r={12}
                            fill={done ? INK.terra : current ? INK.cream : INK.navy}
                            stroke={done ? INK.terra : current ? INK.terra : 'rgba(243,237,226,0.4)'}
                            strokeWidth={1.6}
                            initial={false}
                            animate={{ scale: current ? 1.08 : 1 }}
                            style={fillBox}
                        />
                        <motion.path
                            d={`M${n.x - 4.5} ${n.y} l3.2 3.4 l6 -7`}
                            {...stroke} stroke={done ? INK.cream : 'transparent'} strokeWidth={2.2}
                            initial={false}
                            animate={{ opacity: done ? 1 : 0 }}
                        />
                        {current && <circle cx={n.x} cy={n.y} r={3.4} fill={INK.terra} />}
                        <text
                            x={n.labelX} y={n.y + 4} textAnchor={n.anchor}
                            fontSize="12.5" fontWeight={current || done ? 700 : 500}
                            fill={current ? INK.cream : done ? 'rgba(243,237,226,0.85)' : 'rgba(243,237,226,0.45)'}
                            style={{ fontFamily: '"Google Sans", system-ui, sans-serif' }}
                        >
                            {labels[i]}
                        </text>
                    </g>
                );
            })}

            {/* start marker */}
            <circle cx="60" cy="430" r="4" fill={INK.cream} opacity="0.7" />
        </svg>
    );
}

/* ------------------------------------------------------------ */
/* Mobile context band: the same world, simplified and ambient   */
/* ------------------------------------------------------------ */

import { Wordmark } from '../../common/Wordmark';

export function ContextBand({ subtitle }: { subtitle?: string }) {
    return (
        <div className="relative h-[168px] w-full overflow-hidden bg-gradient-to-br from-[#1C3641] via-[#234450] to-[#2E5561]">
            <svg viewBox="0 0 375 168" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
                <circle cx="310" cy="30" r="110" fill={INK.teal} opacity="0.12" />
                <motion.circle
                    cx="310" cy="30" r="130" {...stroke} stroke={INK.tealLight} strokeWidth={1} strokeDasharray="2 9" opacity="0.3"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 80, repeat: Infinity, ease: 'linear' }}
                    style={fillBox}
                />
                <motion.path
                    d="M-10 128 C80 96 160 140 250 96 C300 72 340 76 390 52"
                    {...stroke} stroke={INK.cream} strokeWidth={1.4} strokeDasharray="1 8" opacity="0.5"
                    {...draw(0.3, 1.4)}
                />
                <PaperPlane x={286} y={54} />
                <Sparkle x={52} y={54} color={INK.terra} delay={0.6} />
                <Sparkle x={140} y={34} size={4} color={INK.tealLight} delay={1.6} />
                <Sparkle x={330} y={120} size={5} color={INK.terra} delay={2.4} />
            </svg>
            <div className="absolute left-5 top-5">
                <Wordmark tone="inverse" />
                {subtitle && (
                    <p className="mt-1.5 max-w-[16rem] truncate text-[11px] font-medium text-[#9FC1CB]">{subtitle}</p>
                )}
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------- */
/* Welcome hero: a cluster of three drawn cards — quill / ID / campus   */
/* ------------------------------------------------------------------- */

const card = (delay: number) => ({
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, type: 'spring' as const, stiffness: 240, damping: 20 },
});

export function ClusterHero({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 240 130" className={className} aria-hidden="true">
            <ellipse cx="120" cy="116" rx="72" ry="6" fill={INK.cream} opacity="0.8" />

            {/* left: quill — "about you" */}
            <motion.g {...card(0.15)}>
                <g transform="rotate(-8 52 68)">
                    <rect x="24" y="36" width="56" height="64" rx="10" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.5" />
                    <motion.path d="M38 86 C44 66 56 52 67 47 C62 61 55 77 45 85 C43 86 40 87 38 86 Z" {...stroke} stroke={INK.terra} strokeWidth="1.5" {...draw(0.55)} />
                    <motion.path d="M40 88 L64 52" {...stroke} stroke={INK.terra} strokeWidth="1.3" {...draw(0.75, 0.5)} />
                    <motion.path d="M34 90 h10" {...stroke} stroke={INK.sub} strokeWidth="1.3" {...draw(1)} />
                </g>
            </motion.g>

            {/* right: campus building — "department" */}
            <motion.g {...card(0.35)}>
                <g transform="rotate(8 188 68)">
                    <rect x="160" y="36" width="56" height="64" rx="10" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.5" />
                    <motion.path d="M172 92 V56 h32 v36" {...stroke} stroke={INK.charcoal} strokeWidth="1.5" {...draw(0.7)} />
                    <motion.path d="M177 63 h6 M193 63 h6 M177 74 h6 M193 74 h6" {...stroke} stroke={INK.teal} strokeWidth="1.5" {...draw(0.95, 0.5)} />
                    <motion.path d="M185 92 v-9 h6 v9 M168 92 h40" {...stroke} stroke={INK.charcoal} strokeWidth="1.5" {...draw(1.1, 0.5)} />
                    <motion.path d="M204 56 V44 l9 3.5 -9 3.5" {...stroke} stroke={INK.terra} strokeWidth="1.4" {...draw(1.25, 0.4)} />
                </g>
            </motion.g>

            {/* front-centre: ID card — "your role" */}
            <motion.g {...card(0.25)}>
                <rect x="90" y="28" width="62" height="76" rx="10" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.6" />
                <motion.circle cx="121" cy="54" r="9.5" {...stroke} stroke={INK.teal} strokeWidth="1.5" {...draw(0.6)} />
                <motion.path d="M107 76 c3 -7 25 -7 28 0" {...stroke} stroke={INK.teal} strokeWidth="1.5" {...draw(0.8, 0.5)} />
                <motion.path d="M104 86 h34" {...stroke} stroke={INK.sub} strokeWidth="1.4" {...draw(0.95, 0.4)} />
                <motion.path d="M110 93 h22" {...stroke} stroke={INK.faint} strokeWidth="1.4" {...draw(1.05, 0.4)} />
            </motion.g>

            <Sparkle x={22} y={26} color={INK.terra} delay={0.5} />
            <Sparkle x={218} y={20} size={5} color={INK.teal} delay={1.4} />
            <Sparkle x={120} y={12} size={4} color={INK.terra} delay={2.2} />
            <Sparkle x={232} y={98} size={4} color={INK.teal} delay={2.8} />
        </svg>
    );
}

/* --------------------------------------------------------------- */
/* Success: a diploma being signed, sealed, and lightly celebrated  */
/* --------------------------------------------------------------- */

export function DiplomaSigning({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 240 176" className={className} aria-hidden="true">
            {/* soft stage */}
            <circle cx="120" cy="88" r="80" fill={INK.teal} opacity="0.08" />
            <motion.circle
                cx="182" cy="128" r="16" {...stroke} stroke={INK.terra} strokeWidth={1.5}
                initial={{ scale: 1, opacity: 0 }}
                animate={{ scale: [1, 2.2], opacity: [0.5, 0] }}
                transition={{ delay: 1.9, duration: 1, ease: 'easeOut' }}
                style={fillBox}
            />

            {/* certificate sheet */}
            <motion.g initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }}>
                <rect x="30" y="28" width="180" height="122" rx="10" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.6" />
                <motion.rect x="41" y="39" width="158" height="100" rx="6" {...stroke} stroke={INK.teal} strokeWidth="1.1" strokeDasharray="3 5" {...draw(0.25, 0.9)} />
                <motion.path d="M74 60 H166" {...stroke} stroke={INK.charcoal} strokeWidth="2.2" {...draw(0.35, 0.5)} />
                <motion.path d="M94 72 H146" {...stroke} stroke={INK.faint} strokeWidth="1.4" {...draw(0.5, 0.4)} />
                <motion.path d="M56 90 H184 M56 99 H160" {...stroke} stroke={INK.faint} strokeWidth="1.3" {...draw(0.6, 0.5)} />
            </motion.g>

            {/* the signature, drawn as the pen travels */}
            <motion.path
                d="M62 122 C70 108 77 126 85 114 C91 105 97 122 105 112 C111 104 119 118 127 110 C133 104 139 114 147 108"
                {...stroke} stroke={INK.terra} strokeWidth="2"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 0.8, duration: 0.95, ease: 'easeInOut' }}
            />
            <motion.g
                initial={{ x: 62, y: 122, opacity: 0 }}
                animate={{
                    x: [62, 85, 105, 127, 147, 152],
                    y: [122, 114, 112, 110, 108, 104],
                    opacity: [0, 1, 1, 1, 1, 0],
                }}
                transition={{ delay: 0.75, duration: 1.15, ease: 'easeInOut', times: [0, 0.25, 0.5, 0.75, 0.92, 1] }}
            >
                <g transform="rotate(-24)">
                    <path d="M0 0 L5 -9 L1.5 -22 L-2 -9 Z" fill="#FFFDF8" stroke={INK.charcoal} strokeWidth="1.3" strokeLinejoin="round" />
                    <path d="M-2 -9 L1.5 -30 L5 -9" {...stroke} stroke={INK.charcoal} strokeWidth="1.3" />
                    <path d="M1.5 -22 V-30" {...stroke} stroke={INK.terra} strokeWidth="1.6" />
                </g>
            </motion.g>

            {/* seal + ribbons */}
            <motion.g
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 1.85, type: 'spring', stiffness: 320, damping: 15 }}
                style={fillBox}
            >
                <path d="M176 136 l-7 16 l9 -5 l5 9 l5 -16" fill={INK.terraDeep} opacity="0.9" />
                <circle cx="182" cy="128" r="13" fill={INK.terra} stroke={INK.terraDeep} strokeWidth="1.4" />
                <path d="M182 121.5 l2 4.2 4.6 .6 -3.3 3.3 .8 4.6 -4.1 -2.2 -4.1 2.2 .8 -4.6 -3.3 -3.3 4.6 -.6 Z" fill={INK.cream} />
            </motion.g>

            {/* celebration sparkles */}
            <Sparkle x={26} y={44} color={INK.terra} delay={2} />
            <Sparkle x={214} y={36} size={5} color={INK.teal} delay={2.2} />
            <Sparkle x={26} y={142} size={4} color={INK.teal} delay={2.5} />
            <Sparkle x={222} y={158} size={5} color={INK.terra} delay={2.3} />
        </svg>
    );
}
