import mongoose from 'mongoose';
import { Window, IWindow } from '../models/Window';
import { Term } from '../models/Term';
import { TermTrack } from '../models/TermTrack';
import { ProjectType } from '../models/ProjectType';
import { Enrollment } from '../models/Enrollment';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * Batch 2, point 4 — announce a track's window opening / closing / rescheduling
 * to the people it actually affects, in-app and by email.
 *
 * Open + close run as a cron job (worker/jobs.ts), never from
 * `updateWindowStatuses` — that is called from request paths several times per
 * page load. Detection is edge-free: query on dates + a per-run dedupe marker
 * (an existing Notification row carrying the same `data.runKey`), so a missed
 * tick or a restart is harmless and nothing double-sends. `runKey` is keyed on
 * the run's own start/end ISO timestamp, which is immutable per run — a reopen
 * archives the finished run and takes fresh dates, so it gets fresh keys.
 *
 * "Rescheduled" is the one case the cron can't see (an open window's end time
 * changing to another future time leaves no date edge), so it is dispatched
 * straight from the edit route — a single deliberate admin action, fire-and-
 * forget after the response.
 *
 * The RECENT_MS bound means a window that transitioned during a long outage is
 * simply not announced days later, and it caps the steady-state scan to a
 * bounded number of ticks rather than the full 24h a window stays "current".
 */

const PHASE_LABEL: Record<IWindow['windowType'], string> = {
  proposal: 'Proposal',
  application: 'Application',
  submission: 'Submission',
  assessment: 'Assessment',
};

/** The fields this service reads off a window — satisfied by a `.lean()` doc. */
type WindowLike = Pick<IWindow, 'windowType' | 'componentKey' | 'startDate' | 'endDate' | 'previousRuns'> & {
  _id: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
};

/** Only announce a transition seen within this window of its actual time. */
const RECENT_MS = 3 * 60 * 60 * 1000;

interface TrackContext {
  trackLabel: string;
  phaseLabel: string;
  instituteId: string | null;
}

async function resolveTrackContext(window: WindowLike): Promise<TrackContext> {
  const base = PHASE_LABEL[window.windowType];
  const track = await TermTrack.findById(window.trackId).select('termId projectTypeId dom').lean();
  if (!track) return { trackLabel: 'your track', phaseLabel: base, instituteId: null };

  const [term, projectType] = await Promise.all([
    Term.findById(track.termId).select('instituteId').lean(),
    ProjectType.findById(track.projectTypeId).select('label code').lean(),
  ]);

  let phaseLabel = base;
  if (window.componentKey) {
    const name = (track.dom?.components ?? []).find((c: any) => c.key === window.componentKey)?.name;
    if (name) phaseLabel = `${name} ${base}`;
  }

  return {
    trackLabel: projectType?.label || projectType?.code || 'your track',
    phaseLabel,
    instituteId: term?.instituteId ? term.instituteId.toString() : null,
  };
}

/**
 * The users a given window transition is relevant to:
 * - proposal      → faculty in the track's institute (coordinators are
 *                   `role: 'faculty'` with a flag, so this covers them too)
 * - application   → students with an active enrolment in the track
 * - submission /
 *   assessment    → students with an active enrolment AND an assigned project
 *                   (mirrors deadlineReminderService — same student, same audience)
 */
async function audienceFor(window: WindowLike, instituteId: string | null): Promise<mongoose.Types.ObjectId[]> {
  if (window.windowType === 'proposal') {
    if (!instituteId) return [];
    const faculty = await User.find({ instituteId, role: 'faculty' }).select('_id').lean();
    return faculty.map((f) => f._id);
  }

  const query: Record<string, unknown> = { trackId: window.trackId, status: 'active' };
  if (window.windowType === 'submission' || window.windowType === 'assessment') {
    query.projectId = { $exists: true };
  }
  const enrollments = await Enrollment.find(query).select('userId').lean();
  return enrollments.map((e) => e.userId);
}

/** Send one templated notification to every applicable recipient, deduped on runKey. */
async function fanOutToAudience(
  audience: mongoose.Types.ObjectId[],
  templateKey: string,
  data: Record<string, string>,
  runKey: string,
  label: string,
): Promise<number> {
  let sent = 0;
  for (const userId of audience) {
    try {
      const already = await Notification.exists({ userId, templateKey, 'data.runKey': runKey });
      if (already) continue;
      await sendNotification({ userId, templateKey, data });
      sent++;
    } catch (error) {
      logger.error(`${label} notify failed for user ${userId}:`, error);
    }
  }
  return sent;
}

async function fanOut(window: WindowLike, event: 'opened' | 'closed'): Promise<number> {
  const runAt = event === 'opened' ? window.startDate : window.endDate;
  const runKey = `${window._id}:${runAt.toISOString()}:${event}`;
  const templateKey = event === 'opened' ? 'window.opened' : 'window.closed';

  const ctx = await resolveTrackContext(window);
  const audience = await audienceFor(window, ctx.instituteId);
  if (audience.length === 0) return 0;

  // A run that isn't the window's first — reopenWindow archives the finished
  // run and takes fresh dates, so a non-empty previousRuns means "opened again".
  const reopened = (window.previousRuns?.length ?? 0) > 0;

  const data =
    event === 'opened'
      ? {
          trackLabel: ctx.trackLabel,
          phaseLabel: ctx.phaseLabel,
          closesAt: window.endDate.toISOString(),
          reopened: String(reopened),
          runKey,
        }
      : { trackLabel: ctx.trackLabel, phaseLabel: ctx.phaseLabel, closedAt: window.endDate.toISOString(), runKey };

  return fanOutToAudience(audience, templateKey, data, runKey, `window.${event}`);
}

/**
 * Fired from `PUT /control/windows/:id` when an OPEN window's end time is
 * changed to another future time — the cron sees no edge for this. No-ops for
 * an unchanged end date, a not-yet-open window (page still gated), or an edit
 * that pushes the end into the past (the cron's `window.closed` covers that).
 */
export async function notifyWindowRescheduled(
  windowId: string | mongoose.Types.ObjectId,
  previousEndDate: Date,
): Promise<{ sent: number }> {
  const window = await Window.findById(windowId)
    .select('windowType componentKey trackId startDate endDate previousRuns')
    .lean();
  if (!window) return { sent: 0 };

  const now = new Date();
  const nowOpen = window.startDate <= now && window.endDate > now;
  const endChanged = +new Date(previousEndDate) !== +window.endDate;
  if (!nowOpen || !endChanged) return { sent: 0 };

  const runKey = `${window._id}:${window.endDate.toISOString()}:reschedule`;
  const ctx = await resolveTrackContext(window as WindowLike);
  const audience = await audienceFor(window as WindowLike, ctx.instituteId);
  if (audience.length === 0) return { sent: 0 };

  const data = {
    trackLabel: ctx.trackLabel,
    phaseLabel: ctx.phaseLabel,
    previousEndAt: new Date(previousEndDate).toISOString(),
    newEndAt: window.endDate.toISOString(),
    extended: String(window.endDate > new Date(previousEndDate)),
    runKey,
  };
  const sent = await fanOutToAudience(audience, 'window.reschedule', data, runKey, 'window.reschedule');
  if (sent > 0) logger.info(`Window reschedule notifications: ${sent} sent for window ${window._id}`);
  return { sent };
}

export async function runWindowTransitionNotifications(): Promise<{ opened: number; closed: number }> {
  const now = new Date();
  const recentCutoff = new Date(now.getTime() - RECENT_MS);

  const [openedWindows, closedWindows] = await Promise.all([
    Window.find({ startDate: { $lte: now, $gt: recentCutoff }, endDate: { $gte: now } }).lean(),
    Window.find({ endDate: { $lt: now, $gt: recentCutoff } }).lean(),
  ]);

  let opened = 0;
  let closed = 0;
  for (const w of openedWindows) opened += await fanOut(w, 'opened');
  for (const w of closedWindows) closed += await fanOut(w, 'closed');

  if (opened > 0 || closed > 0) {
    logger.info(`Window transition notifications: ${opened} sent for opens, ${closed} for closes`);
  }
  return { opened, closed };
}
