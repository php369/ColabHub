import mongoose from 'mongoose';
import { Window, IWindow } from '../models/Window';
import { TermTrack } from '../models/TermTrack';

/**
 * Window scheduling rules — the single source of truth for whether a window's
 * dates are legal on its track. Every write path calls into here (create, edit,
 * end-now, reopen); routes never re-implement these checks.
 *
 * Two invariants, per track:
 *
 *   1. At most one window per (trackId, windowType, componentKey). Reopening a
 *      window edits that row, it never creates a second one.
 *   2. No two windows on a track may overlap in time, regardless of type or
 *      component. This is what makes "only one window is open at a time" true,
 *      which the home-page phase block depends on.
 *
 * Phase ORDER is deliberately not enforced: reopening backwards (a submission
 * window after its assessment window already ran) is a required workflow.
 *
 * `previousRuns` is deliberately ignored by overlap checks — archived runs are a
 * record, not a gate. Validating against them would make reopening progressively
 * impossible as history accumulates.
 *
 * Open/closed is always computed from dates, never from the stored `isActive`
 * flag, which goes stale until something saves the row or updateWindowStatuses()
 * runs.
 */

export class WindowSchedulingError extends Error {
  code: string;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'WindowSchedulingError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Maps a WindowSchedulingError onto an HTTP response. Returns null for anything
 * else so callers can fall through to their own generic handling.
 */
export function schedulingErrorResponse(
  error: unknown
): { status: number; body: Record<string, unknown> } | null {
  if (!(error instanceof WindowSchedulingError)) return null;
  // 409 for "clashes with existing state", 400 for "this request is malformed
  // or the window is in the wrong state to do this", 404 for missing.
  const CONFLICT = new Set(['WINDOW_OVERLAP', 'WINDOW_ALREADY_EXISTS', 'ANOTHER_WINDOW_OPEN']);
  const status = error.code === 'WINDOW_NOT_FOUND' ? 404 : CONFLICT.has(error.code) ? 409 : 400;
  return {
    status,
    body: {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        timestamp: new Date().toISOString(),
      },
    },
  };
}

export interface WindowCandidate {
  /** Present when validating an edit — that window is excluded from the checks. */
  windowId?: string | mongoose.Types.ObjectId;
  trackId: string | mongoose.Types.ObjectId;
  windowType: IWindow['windowType'];
  componentKey?: string;
  startDate: Date;
  endDate: Date;
}

const TYPE_LABEL: Record<IWindow['windowType'], string> = {
  proposal: 'Proposal',
  application: 'Application',
  submission: 'Submission',
  assessment: 'Assessment',
};

/** Human label for an error message, e.g. "CLA-1 Submission". */
export async function describeWindow(w: Pick<IWindow, 'windowType' | 'componentKey' | 'trackId'>): Promise<string> {
  const base = TYPE_LABEL[w.windowType];
  if (!w.componentKey) return base;
  const track = await TermTrack.findById(w.trackId).select('dom').lean();
  const name = track?.dom?.components?.find((c: any) => c.key === w.componentKey)?.name;
  return name ? `${name} ${base}` : `${w.componentKey} ${base}`;
}

function formatWhen(d: Date): string {
  return d.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

/** Two intervals overlap when each starts before the other ends (touching endpoints are fine). */
function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** True when `now` falls inside the window's current run. */
export function isOpenNow(w: Pick<IWindow, 'startDate' | 'endDate'>, now = new Date()): boolean {
  return now >= w.startDate && now <= w.endDate;
}

/**
 * Validates a candidate window against both invariants. Throws
 * WindowSchedulingError with an actionable message; returns silently when legal.
 */
export async function assertWindowSchedulable(candidate: WindowCandidate): Promise<void> {
  const { windowId, trackId, windowType, componentKey, startDate, endDate } = candidate;

  if (endDate <= startDate) {
    throw new WindowSchedulingError('INVALID_DATES', 'Window end time must be after its start time.');
  }

  const siblings = await Window.find({
    trackId,
    ...(windowId ? { _id: { $ne: windowId } } : {}),
  }).select('windowType componentKey startDate endDate trackId');

  // Invariant 1 — one window per (track, type, component).
  const duplicate = siblings.find(
    w => w.windowType === windowType && (w.componentKey ?? null) === (componentKey ?? null)
  );
  if (duplicate) {
    const label = await describeWindow(duplicate);
    throw new WindowSchedulingError(
      'WINDOW_ALREADY_EXISTS',
      `A ${label} window already exists for this track. Edit or reopen it instead of creating another.`,
      { conflictingWindowId: String(duplicate._id) }
    );
  }

  // Invariant 2 — no overlap with any other window on the track.
  const clash = siblings.find(w => overlaps(startDate, endDate, w.startDate, w.endDate));
  if (clash) {
    const label = await describeWindow(clash);
    // Point the user at the specific boundary they violated.
    const message = startDate < clash.startDate
      ? `This window can run until ${formatWhen(clash.startDate)}, when ${label} opens. Choose an earlier end, or reschedule ${label}.`
      : `This window can only start after ${formatWhen(clash.endDate)}, when ${label} closes. Choose a later start, or reschedule ${label}.`;
    throw new WindowSchedulingError('WINDOW_OVERLAP', message, {
      conflictingWindowId: String(clash._id),
      conflictingWindowLabel: label,
      conflictingStartDate: clash.startDate,
      conflictingEndDate: clash.endDate,
      latestPermittedEnd: startDate < clash.startDate ? clash.startDate : undefined,
      earliestPermittedStart: startDate < clash.startDate ? undefined : clash.endDate,
    });
  }
}

/**
 * The window currently open on a track, if any — computed from dates, so it is
 * correct even when `isActive` is stale.
 */
export async function findOpenWindowOnTrack(
  trackId: string | mongoose.Types.ObjectId,
  excludeWindowId?: string | mongoose.Types.ObjectId
): Promise<IWindow | null> {
  const now = new Date();
  return Window.findOne({
    trackId,
    startDate: { $lte: now },
    endDate: { $gte: now },
    ...(excludeWindowId ? { _id: { $ne: excludeWindowId } } : {}),
  });
}

/**
 * Ends a window immediately (endDate = now). Only meaningful while it is open:
 * an upcoming window would end up with end < start, and an already-closed one
 * has nothing to end.
 */
export async function endWindowNow(windowId: string): Promise<IWindow> {
  const window = await Window.findById(windowId);
  if (!window) {
    throw new WindowSchedulingError('WINDOW_NOT_FOUND', 'Window not found');
  }

  const now = new Date();
  if (now < window.startDate) {
    throw new WindowSchedulingError(
      'WINDOW_NOT_STARTED',
      "This window hasn't started yet — edit its dates or delete it instead."
    );
  }
  if (now > window.endDate) {
    throw new WindowSchedulingError('WINDOW_ALREADY_ENDED', 'This window has already ended.');
  }

  window.endDate = now;
  await window.save(); // save(), not findByIdAndUpdate — keeps the pre-save hooks
  return window;
}

/**
 * Reopens a closed window: archives the run that just finished and starts a new
 * one at `now`. Extending `endDate` instead would make the window span any
 * window that ran in between, which invariant 2 rightly rejects.
 */
export async function reopenWindow(windowId: string, endDate: Date): Promise<IWindow> {
  const window = await Window.findById(windowId);
  if (!window) {
    throw new WindowSchedulingError('WINDOW_NOT_FOUND', 'Window not found');
  }

  const now = new Date();
  if (now <= window.endDate) {
    throw new WindowSchedulingError(
      'WINDOW_NOT_CLOSED',
      isOpenNow(window, now)
        ? 'This window is already open.'
        : "This window hasn't started yet — edit its dates instead of reopening it."
    );
  }

  // Only one window may be open at a time — the caller must end the current one first.
  const alreadyOpen = await findOpenWindowOnTrack(window.trackId, window._id);
  if (alreadyOpen) {
    const label = await describeWindow(alreadyOpen);
    throw new WindowSchedulingError(
      'ANOTHER_WINDOW_OPEN',
      `End ${label} first — only one window can be open at a time on a track.`,
      { openWindowId: String(alreadyOpen._id), openWindowLabel: label }
    );
  }

  await assertWindowSchedulable({
    windowId: window._id,
    trackId: window.trackId,
    windowType: window.windowType,
    componentKey: window.componentKey,
    startDate: now,
    endDate,
  });

  window.previousRuns = [
    ...(window.previousRuns ?? []),
    { startDate: window.startDate, endDate: window.endDate },
  ];
  window.startDate = now;
  window.endDate = endDate;
  await window.save();
  return window;
}
