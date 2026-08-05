import { format } from 'date-fns';
import { Clock, CircleDot, CheckCircle2 } from 'lucide-react';

export type WindowPillState = 'open' | 'upcoming' | 'closed';

export interface WindowPillItem {
  key: string;
  label: string;
  state: WindowPillState;
  /** Already-resolved boundary date to show — startDate while upcoming, endDate once open/closed. */
  date: string | Date;
}

/** "6 Aug, 11:59 PM" — human-readable date + 12h time, compact enough for a pill. */
export function formatShortDateTime(date: string | Date): string {
  return format(new Date(date), 'd MMM, h:mm a');
}

const STATE_ICON = { open: CircleDot, upcoming: Clock, closed: CheckCircle2 } as const;
const STATE_COLOR = {
  open: 'text-success bg-success/10 border-success/20',
  upcoming: 'text-warning bg-warning/10 border-warning/20',
  closed: 'text-muted-foreground bg-surfaceAlt border-border',
} as const;
const STATE_VERB = { open: 'closes', upcoming: 'opens', closed: 'closed' } as const;

/**
 * Shared phase/window status pill row — used on both the student and faculty
 * home dashboards so "is this window open, and until/from when" reads
 * identically everywhere, even though what counts as a window differs per
 * role (DOM-component submission/assessment windows for students, the
 * proposal window for faculty). Callers own their own domain mapping into
 * `WindowPillItem[]`; this only owns the pill's look.
 */
export function WindowStatusRow({ items, leadingIcon: LeadingIcon }: {
  items: WindowPillItem[];
  leadingIcon?: any;
}) {
  // "What's next": open windows first, then the nearest upcoming, then closed history.
  const ordered = [
    ...items.filter(w => w.state === 'open'),
    ...items.filter(w => w.state === 'upcoming'),
    ...items.filter(w => w.state === 'closed'),
  ];

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {LeadingIcon && <LeadingIcon className="w-4 h-4 text-muted-foreground shrink-0" />}
      {ordered.map(w => {
        const Icon = STATE_ICON[w.state];
        return (
          <span
            key={w.key}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border shrink-0 ${STATE_COLOR[w.state]}`}
          >
            <Icon className="w-3.5 h-3.5" />
            {w.label}
            <span className="opacity-60">· {STATE_VERB[w.state]} {formatShortDateTime(w.date)}</span>
          </span>
        );
      })}
    </div>
  );
}
