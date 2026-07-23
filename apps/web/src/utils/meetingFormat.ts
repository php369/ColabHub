import { format, isValid } from 'date-fns';

/** Human-readable meeting timestamp — "Jul 21, 2026 · 1:58 PM", never a raw ISO/locale dump. */
export function formatMeetingTime(date: string | Date | undefined | null): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (!isValid(d)) return '—';
  return format(d, 'MMM d, yyyy · h:mm a');
}
