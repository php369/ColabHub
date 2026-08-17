import { cn } from '../../lib/utils';

/**
 * The ColabHub lockup — logo mark plus wordmark, at one canonical ratio.
 *
 * The wordmark's own type size/weight is matched to `components/layout/PublicNav.tsx`
 * (`text-2xl font-bold leading-none tracking-tight`), because the onboarding funnel is reached
 * straight from the landing page and any mismatch there reads as a different site. Every
 * onboarding surface renders this rather than its own copy: the mark and wordmark sizes had
 * drifted independently across five files before this existed.
 *
 * `tone` picks the palette AND, for `inverse`, the logo's presentation: the mark's own colours
 * don't read against the wizard's dark navy left panel without a backdrop, so that tone wraps
 * it in the same cream card the original (pre-M2) wizard used — sized so the card, not the
 * bare mark, sits at the reference `h-6 w-6` scale. `ink` (every light-background surface)
 * stays bare, matching PublicNav exactly.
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
      {tone === 'inverse' ? (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3EDE2] shadow-md">
          <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 object-contain" />
        </div>
      ) : (
        <img src="/branding/ColabHub-Logo.svg" alt="" className="h-6 w-6 shrink-0 object-contain" />
      )}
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
