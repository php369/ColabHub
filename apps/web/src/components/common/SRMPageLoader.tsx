/**
 * Full-page branded loader — initial auth checks and app-wide splash states.
 * 2026-08-11: dropped the "Initializing Portal" / "Securing connection..."
 * copy (a loader announcing what it's doing reads as filler, not polish —
 * the animation itself is the message) and the multi-ring composition in
 * favor of one deliberate mark: the mark holds still, a single ring sweeps
 * around it. Tokens throughout instead of hardcoded slate, so this now
 * actually respects both themes instead of only ever rendering its own
 * light/dark pair.
 */
export function SRMPageLoader() {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-background">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <svg
          className="absolute inset-0 h-full w-full -rotate-90 animate-spin [animation-duration:900ms] motion-reduce:animate-pulse motion-reduce:[animation-duration:1500ms]"
          viewBox="0 0 64 64" fill="none"
        >
          <circle cx="32" cy="32" r="28" strokeWidth="3" className="stroke-border" />
          <circle
            cx="32" cy="32" r="28" strokeWidth="3" strokeLinecap="round"
            className="stroke-primary"
            style={{ strokeDasharray: 176, strokeDashoffset: 132 }}
          />
        </svg>
        <img src="/branding/ColabHub-Favicon.svg" alt="ColabHub" className="h-7 w-7 object-contain" />
      </div>
    </div>
  );
}
