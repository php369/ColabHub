import { useEffect, useRef } from 'react';
import { apiClient } from '../utils/api';
import { API_URL } from '../utils/constants';

/**
 * Realtime layer for the notification center (D23). EventSource can't set
 * an Authorization header, so each connection uses a short-lived (60s)
 * stream-scoped token minted via an authenticated POST first — and because
 * that token expires, EventSource's own auto-reconnect (which replays the
 * same now-stale URL) is not relied on at all. `onerror` always means
 * "close this connection, mint a fresh token, open a new one" instead.
 *
 * The stream only ever carries a nudge with no payload — Mongo is the
 * source of truth, so `onNudge` is expected to refetch unread-count/recent
 * list itself. That makes duplicate or out-of-order nudges harmless.
 */
export function useNotificationStream(enabled: boolean, onNudge: () => void): void {
  const onNudgeRef = useRef(onNudge);
  onNudgeRef.current = onNudge;

  useEffect(() => {
    if (!enabled) return;

    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    async function connect() {
      if (stopped) return;
      try {
        const res = await apiClient.post<{ token: string }>('/notifications/stream-token', {});
        const token = res.data?.token;
        if (!token || stopped) return;

        es = new EventSource(`${API_URL}/notifications/stream?token=${encodeURIComponent(token)}`);

        es.addEventListener('nudge', () => {
          onNudgeRef.current();
        });

        es.onerror = () => {
          es?.close();
          es = null;
          if (stopped) return;
          // The token is single-use-window (60s) — never let the browser's
          // native retry reuse a stale one. Back off briefly, then mint a
          // fresh token and reconnect ourselves.
          reconnectTimer = setTimeout(connect, 3000);
        };
      } catch {
        if (!stopped) reconnectTimer = setTimeout(connect, 5000);
      }
    }

    connect();

    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [enabled]);
}
