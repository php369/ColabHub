/**
 * Timezone helpers for meeting ↔ Google Calendar sync.
 *
 * Event start/end on the Calendar API use absolute UTC (`Date.toISOString()`).
 * The free-text description must spell out institute-local wall time so it
 * matches what users picked in ColabHub, even when the API host runs in UTC.
 */

export function ensureDate(value: Date | string | number): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date value');
  }
  return date;
}

/** First line of the calendar event description — explicit institute-local wall time. */
export function formatScheduleDescription(start: Date | string | number, end: Date | string | number, timeZone: string): string {
  const startDate = ensureDate(start);
  const endDate = ensureDate(end);
  const dateFmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeFmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `Scheduled: ${dateFmt.format(startDate)}, ${timeFmt.format(startDate)} – ${timeFmt.format(endDate)} (${timeZone})`;
}
