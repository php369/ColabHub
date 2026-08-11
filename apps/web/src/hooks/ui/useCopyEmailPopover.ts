import { useEffect, useRef, useState } from 'react';
import { SUPPORT_EMAIL } from '../../utils/contact';

/**
 * Shared behaviour for the public surfaces' "copy our email" popovers
 * (footer/login Contact and the landing page's pricing CTAs): copy on open,
 * confirm briefly, dismiss itself.
 *
 * Two rules the callers must not have to rediscover:
 *
 * 1. The dismiss timer is armed on open, never inside the clipboard
 *    callback. `writeText` can reject *or hang indefinitely* when the
 *    document isn't focused, and a timer that only exists on the success
 *    path leaves the confirmation stuck on screen forever.
 * 2. A confirmed failure cancels the auto-dismiss — that is the one state
 *    where the address still needs to be readable on screen.
 */
export function useCopyEmailPopover(autoHideMs: number) {
  const [open, setOpen] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  // Rapid re-opens must not stack timers, and a pending one must never fire
  // after unmount.
  useEffect(() => clearTimer, []);

  const onOpenChange = (next: boolean) => {
    clearTimer();
    setOpen(next);
    if (!next) return;

    setCopyFailed(false);
    timerRef.current = setTimeout(() => setOpen(false), autoHideMs);

    navigator.clipboard.writeText(SUPPORT_EMAIL).catch(() => {
      clearTimer();
      setCopyFailed(true);
    });
  };

  return { open, copyFailed, onOpenChange };
}
