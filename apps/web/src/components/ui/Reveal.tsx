import { ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '../../utils/cn';

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Stagger offset in ms — applied as transition-delay on the entrance only. */
  delay?: number;
}

/**
 * One-shot scroll entrance: fade + 16px rise when the element first enters
 * the viewport. IntersectionObserver + a CSS transition — no animation
 * library on the scroll path (the previous framer-motion ScrollReveal kept
 * main-thread work running while Lenis drove scrolling; both are gone).
 * Under prefers-reduced-motion the content simply renders in place.
 */
export function Reveal({ children, className, delay = 0 }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
      className={cn(
        'transition-[opacity,transform] duration-500 ease-out-quint motion-reduce:transition-none',
        shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4',
        className
      )}
    >
      {children}
    </div>
  );
}
