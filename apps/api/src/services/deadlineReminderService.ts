import mongoose from 'mongoose';
import { Window } from '../models/Window';
import { Enrollment } from '../models/Enrollment';
import { Submission } from '../models/Submission';
import { GroupSubmission } from '../models/GroupSubmission';
import { TermTrack } from '../models/TermTrack';
import { Notification } from '../models/Notification';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * Deadline reminders to non-submitters only (D19 email budget policy).
 * Fires once per (student, window) — not on every cron tick — by checking
 * for a prior 'reminder.deadline' row carrying the same windowId in `data`
 * before sending; that existing row is exactly the dedupe marker, no
 * separate bookkeeping collection needed.
 */

const REMINDER_TEMPLATE = 'reminder.deadline';
/** Only remind once a submission window is this close to closing — not the whole time it's open. */
const REMINDER_HORIZON_HOURS = 48;

async function hasSubmitted(
  studentId: mongoose.Types.ObjectId,
  groupId: mongoose.Types.ObjectId | undefined,
  trackId: mongoose.Types.ObjectId,
  componentKey: string
): Promise<boolean> {
  const checks: Promise<unknown>[] = [
    Submission.exists({ studentId, trackId, componentKey }),
  ];
  if (groupId) {
    checks.push(Submission.exists({ groupId, trackId, componentKey }));
    checks.push(GroupSubmission.exists({ groupId, trackId, componentKey }));
  }
  const results = await Promise.all(checks);
  return results.some(Boolean);
}

export async function runDeadlineReminders(): Promise<{ remindersSent: number }> {
  const now = new Date();
  const horizon = new Date(now.getTime() + REMINDER_HORIZON_HOURS * 60 * 60 * 1000);

  const windows = await Window.find({
    windowType: 'submission',
    isActive: true,
    endDate: { $gt: now, $lte: horizon },
    componentKey: { $exists: true, $ne: null },
  }).lean();

  let remindersSent = 0;

  for (const window of windows) {
    const track = await TermTrack.findById(window.trackId).lean();
    const component = track?.dom.components.find((c) => c.key === window.componentKey);
    const componentName = component?.name ?? window.componentKey!;

    const enrollments = await Enrollment.find({
      trackId: window.trackId, status: 'active', projectId: { $exists: true },
    }).populate('userId', 'email name').lean();

    for (const enrollment of enrollments) {
      const user: any = enrollment.userId;
      if (!user?._id) continue;

      const submitted = await hasSubmitted(user._id, enrollment.groupId, window.trackId, window.componentKey!);
      if (submitted) continue;

      const alreadyReminded = await Notification.exists({
        userId: user._id, templateKey: REMINDER_TEMPLATE, 'data.windowId': window._id.toString(),
      });
      if (alreadyReminded) continue;

      try {
        await sendNotification({
          userId: user._id,
          templateKey: REMINDER_TEMPLATE,
          data: { componentName, deadline: window.endDate.toISOString(), windowId: window._id.toString() },
        });
        remindersSent++;
      } catch (error) {
        logger.error(`Deadline reminder failed for user ${user._id} / window ${window._id}:`, error);
      }
    }
  }

  return { remindersSent };
}
