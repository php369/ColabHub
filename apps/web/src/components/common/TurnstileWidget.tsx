import { useEffect, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile widget (GD11). Renders nothing and never blocks the
 * caller's flow when VITE_TURNSTILE_SITE_KEY isn't configured — mirrors the
 * backend's log-only-until-credentials pattern (turnstileService.ts):
 * onVerify is simply never called, and the backend accepts an absent token
 * as long as it's running in its own log-only mode too.
 */

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

/**
 * True when a Turnstile site key is configured, i.e. the widget will actually
 * render a challenge and a token is expected. Callers that gate a submit button
 * on verification should require the token only when this is true (and treat a
 * load failure — surfaced via `onError` — as fail-open), mirroring the
 * log-only-until-credentials contract above.
 */
export const TURNSTILE_ENABLED = Boolean(SITE_KEY);

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: { sitekey: string; action?: string; callback: (token: string) => void; 'expired-callback'?: () => void }) => string;
      remove: (widgetId: string) => void;
    };
  }
}

let scriptLoadPromise: Promise<void> | null = null;
function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Turnstile script'));
      document.head.appendChild(script);
    });
  }
  return scriptLoadPromise;
}

interface TurnstileWidgetProps {
  onVerify: (token: string | undefined) => void;
  /** Fired when the Turnstile script can't load — lets callers fail open. */
  onError?: () => void;
}

export function TurnstileWidget({ onVerify, onError }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          // Cloudflare's own account-level activation telemetry (Turnstile
          // Spin's marker) — imperative-render equivalent of a declarative
          // `data-action` attribute, since this widget uses window.turnstile.render()
          // rather than the auto-render `class="cf-turnstile"` HTML path.
          action: 'turnstile-spin-v2',
          callback: (token) => onVerify(token),
          'expired-callback': () => onVerify(undefined),
        });
      })
      .catch(() => {
        setFailed(true);
        onError?.();
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!SITE_KEY || failed) return null;

  return <div ref={containerRef} />;
}
