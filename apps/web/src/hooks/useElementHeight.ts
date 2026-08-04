import { useEffect, useState, useCallback } from 'react';

/**
 * Tracks an element's live rendered height via ResizeObserver — for computing
 * a `position: sticky` `top` offset for a sibling that needs to sit directly
 * below it (e.g. a sticky nav bar below a sticky page header whose height
 * varies by breakpoint/content). Returns a callback ref (not a plain
 * `useRef`) so it re-subscribes correctly if the underlying DOM node changes.
 */
export function useElementHeight(): [(node: HTMLElement | null) => void, number] {
  const [height, setHeight] = useState(0);
  const [node, setNode] = useState<HTMLElement | null>(null);

  const ref = useCallback((el: HTMLElement | null) => {
    setNode(el);
  }, []);

  useEffect(() => {
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setHeight(entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height);
    });
    observer.observe(node);
    setHeight(node.getBoundingClientRect().height);
    return () => observer.disconnect();
  }, [node]);

  return [ref, height];
}
