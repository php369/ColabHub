/** Signal chart-hue palette for window wizard phases (see SIGNAL_DESIGN_SYSTEM.md). */
export const PHASE_COLORS = {
    /** Warm amber — distinct from error red and from assessment gold. */
    PROPOSAL: 'oklch(62% 0.14 55)',
    /** Locked Application Phase nav accent (chart-4 purple). */
    APPLICATION: 'oklch(55% 0.18 300)',
    COMPONENT_THEME: 'oklch(51% 0.19 262)',
    COMPONENT_SUBMISSION: 'oklch(51% 0.19 262)',
    COMPONENT_ASSESSMENT: 'oklch(65% 0.15 75)',
    NEUTRAL: 'oklch(48% 0.015 260)',
} as const;
