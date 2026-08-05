export type WindowState = 'open' | 'upcoming' | 'closed';

/** Classifies a window against `now` without touching the DB — no write-on-read. */
export function classifyWindow(now: Date, start: Date, end: Date): WindowState {
  if (now < start) return 'upcoming';
  if (now > end) return 'closed';
  return 'open';
}
