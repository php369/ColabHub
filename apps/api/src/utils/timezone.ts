/**
 * Timezone-aware formatting for Google Calendar payloads and human-readable copy.
 * Google Calendar expects `dateTime` as a wall-clock string in the supplied IANA
 * zone (no UTC offset suffix) — not `toISOString()`, which causes the event block
 * and free-text description to disagree when the API server runs in UTC.
 */

export function ensureDate(value: Date | string | number): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date value');
  }
  return date;
}

function dateTimeParts(date: Date, timeZone: string): Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string> {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** RFC3339-like local datetime for Google Calendar `start.dateTime` / `end.dateTime`. */
export function formatGoogleCalendarDateTime(date: Date | string | number, timeZone: string): string {
  const parts = dateTimeParts(ensureDate(date), timeZone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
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
