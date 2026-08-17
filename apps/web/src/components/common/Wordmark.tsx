import { cn } from '../../lib/utils';

/**
 * The ColabHub lockup — logo mark plus wordmark, at one canonical ratio.
 *
 * Sized to match `components/layout/PublicNav.tsx` exactly (`h-6 w-6` mark, `text-2xl`
 * wordmark, `gap-2.5`), because the onboarding funnel is reached straight from the landing
 * page and any mismatch between the two reads as a different site. Every onboarding surface
 * renders this rather than its own copy: the mark/wordmark sizes had drifted independently
 * across four files before this existed.
 *
 * `tone` picks the palette: the funnel's light surfaces use the ink colour, the wizard's dark
 * left panel uses the parchment one. Deliberately explicit hexes, not tokens — these surfaces
 * are strict light-mode (R21) and sit outside the themed token system.
 */
export function Wordmark({
  tone = 'ink',
  className,
}: {
  tone?: 'ink' | 'inverse';
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 shrink-0 object-contain" />
      <span
        className={cn(
          'font-brand text-2xl font-bold leading-none tracking-tight',
          tone === 'inverse' ? 'text-[#F3EDE2]' : 'text-[#2E2A26]'
        )}
      >
        ColabHub
      </span>
    </div>
  );
}
