import { format, formatDistanceToNow, isToday, isValid, isYesterday } from 'date-fns';

/** ISO-8601 timestamps sometimes leak into stored notification bodies. */
const ISO_IN_TEXT =
  /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?/g;

function parseDate(value: string | Date | undefined | null): Date | null {
  if (value == null) return null;
  const d = typeof value === 'string' ? new Date(value) : value;
  return isValid(d) ? d : null;
}

/** When the notification arrived in the user's inbox — always human-readable. */
export function formatNotificationArrivedAt(value: string | Date | undefined | null): string {
  const d = parseDate(value);
  if (!d) return '';

  const clock = format(d, 'h:mm a');
  let day: string;
  if (isToday(d)) day = 'Today';
  else if (isYesterday(d)) day = 'Yesterday';
  else if (Date.now() - d.getTime() < 7 * 24 * 60 * 60 * 1000) day = format(d, 'EEEE');
  else day = format(d, 'MMM d, yyyy');

  const relative = formatDistanceToNow(d, { addSuffix: true });
  return `${day} at ${clock} · ${relative}`;
}

/** Compact relative label for tight headers (popover title row). */
export function formatNotificationArrivedShort(value: string | Date | undefined | null): string {
  const d = parseDate(value);
  if (!d) return '';
  return formatDistanceToNow(d, { addSuffix: true });
}

/** Replace raw ISO datetimes embedded in notification copy (legacy rows, unformatted fields). */
export function humanizeIsoInText(text: string | undefined | null): string {
  if (!text) return '';
  return text.replace(ISO_IN_TEXT, (iso) => {
    const d = new Date(iso);
    if (!isValid(d)) return iso;
    return format(d, 'MMM d, yyyy · h:mm a');
  });
}

export function formatNotificationBody(body: string | undefined | null): string {
  return humanizeIsoInText(body);
}
