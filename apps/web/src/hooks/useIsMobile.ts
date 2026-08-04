import { useEffect, useState } from 'react';

/**
 * Tracks whether the viewport is below Tailwind's `md` breakpoint (768px) —
 * for choosing between a bottom-sheet and a centered-dialog presentation of
 * the same content (D9). Not for hiding/showing content; use CSS classes
 * for that (`hidden md:block` etc.) since those don't cause a layout thrash
 * on resize the way a JS-gated conditional render does.
 */
export function useIsMobile(breakpoint = 768): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false
  );

  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const onChange = () => setIsMobile(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [breakpoint]);

  return isMobile;
}
