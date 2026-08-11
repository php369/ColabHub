interface SRMPageLoaderProps {
  size?: 'md' | 'lg' | 'xl';
  className?: string;
}

/**
 * Full-page branded loader — initial auth checks and app-wide splash states.
 * Features a dynamic sweeping ring that completes a full 360° loading stroke,
 * centered around the brand mark with soft ambient lighting.
 */
export function SRMPageLoader({ size = 'lg', className = '' }: SRMPageLoaderProps) {
  const sizeMap = {
    md: { container: 'h-20 w-20', icon: 'h-9 w-9' },
    lg: { container: 'h-24 w-24', icon: 'h-11 w-11' },
    xl: { container: 'h-28 w-28', icon: 'h-14 w-14' },
  };

  const currentSize = sizeMap[size] || sizeMap.lg;

  return (
    <div className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-background ${className}`}>
      <div className={`relative flex items-center justify-center ${currentSize.container}`}>
        {/* Soft ambient primary glow */}
        <div className="absolute inset-0 rounded-full bg-primary/10 blur-xl animate-pulse" />

        <svg
          className="absolute inset-0 h-full w-full -rotate-90 animate-spin [animation-duration:1500ms] motion-reduce:animate-pulse motion-reduce:[animation-duration:1500ms]"
          viewBox="0 0 96 96"
          fill="none"
        >
          {/* Background track circle */}
          <circle
            cx="48"
            cy="48"
            r="40"
            strokeWidth="3.5"
            className="stroke-border/60"
          />
          {/* Dynamic stroke circle sweeping 0% -> ~98-100% -> 0% */}
          <circle
            cx="48"
            cy="48"
            r="40"
            strokeWidth="3.5"
            strokeLinecap="round"
            className="stroke-primary animate-loader-dash"
          />
        </svg>
        <img
          src="/branding/ColabHub-Favicon.svg"
          alt="ColabHub"
          className={`${currentSize.icon} object-contain transition-transform duration-300`}
        />
      </div>
    </div>
  );
}

