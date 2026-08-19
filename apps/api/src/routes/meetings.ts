import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { pipeline } from 'stream/promises';
import { authenticate, authorize } from '../middleware/auth';
import { MeetingLog } from '../models/MeetingLog';
import { Group } from '../models/Group';
import {
  MeetingError,
  scheduleSupervisorMeeting,
  scheduleInternalMeeting,
  editMeeting,
  cancelMeeting,
  endMeetingWithAttendance,
  endInternalMeeting,
  requestReschedule,
  respondReschedule,
  listRescheduleRequestsForFaculty,
  getMomContext,
  submitMom,
  approveMom,
  getMomFileForUser,
  listMeetingsForFaculty,
  listMeetingsForStudent,
  listMeetingsForAdmin,
  getMeetingForUser,
} from '../services/meetingService';
import { logger } from '../utils/logger';

const router: Router = Router();
const momUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

/**
 * Meeting lifecycle routes (P4 rewrite). Thin — all state transitions live in
 * meetingService.ts. Mounted at /api/v1/meetings.
 */

const STATUS_BY_CODE: Record<string, number> = {
  MEETING_NOT_FOUND: 404, PROJECT_NOT_FOUND: 404, REQUEST_NOT_FOUND: 404,
  NOT_AUTHORIZED: 403, NOT_GROUP_LEADER: 403,
  APPLICATION_WINDOW_NOT_OPEN: 423,
  NOT_EDITABLE: 409, ALREADY_ENDED: 409, NOT_RESCHEDULABLE: 409, REQUEST_PENDING: 409,
  REQUEST_RESOLVED: 409, NOT_READY_FOR_MOM: 409, NOT_SUBMITTED: 409, NOT_SUPERVISOR_MEETING: 409,
  NOT_INTERNAL_MEETING: 409, SLOT_CONFLICT: 409, MEETING_NOT_STARTED: 409,
  MISSING_REQUIRED_FIELDS: 400, NO_ASSIGNEE: 400, NO_ASSIGNED_PROJECT: 400, NO_GROUP: 400,
  ATTENDANCE_REQUIRED: 400, INCOMPLETE_ATTENDANCE: 400, SLOT_IN_PAST: 400, MEETING_IN_PAST: 400,
  INVALID_FILE_TYPE: 400, FILE_TOO_LARGE: 400, REJECTION_FEEDBACK_REQUIRED: 400, INVALID_DURATION: 400,
  MOM_STAMP_FAILED: 502, MOM_SIGN_UNAVAILABLE: 503,
};

function handleError(res: Response, error: unknown, fallbackCode: string) {
  if (error instanceof MeetingError) {
    const status = STATUS_BY_CODE[error.code] ?? 400;
    return res.status(status).json({ success: false, error: { code: error.code, message: error.message } });
  }
  logger.error(`Meeting route error (${fallbackCode}):`, error);
  return res.status(500).json({ success: false, error: { code: fallbackCode, message: 'Something went wrong' } });
}

// --- Scheduling -------------------------------------------------------------

router.post('/', authenticate, authorize('student', 'faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { projectId, meetingDate, meetingLink, mode, location, durationMinutes } = req.body;
    if (!meetingDate) return res.status(400).json({ success: false, error: { code: 'MISSING_REQUIRED_FIELDS', message: 'Meeting date is required' } });

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: new mongoose.Types.ObjectId(req.user!.id),
      role: req.user!.role as 'student' | 'faculty' | 'coordinator',
      projectId,
      meetingDate: new Date(meetingDate),
      mode: mode || 'online',
      location,
      meetUrl: meetingLink,
      durationMinutes: durationMinutes !== undefined ? Number(durationMinutes) : undefined,
    }, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });

    res.status(201).json({ success: true, data: meeting, message: 'Meeting scheduled successfully' });
  } catch (error) {
    handleError(res, error, 'SCHEDULE_MEETING_FAILED');
  }
});

router.post('/internal', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const { meetingDate, meetingLink, mode, location, durationMinutes } = req.body;
    if (!meetingDate) return res.status(400).json({ success: false, error: { code: 'MISSING_REQUIRED_FIELDS', message: 'Meeting date is required' } });

    const meeting = await scheduleInternalMeeting({
      createdBy: new mongoose.Types.ObjectId(req.user!.id),
      meetingDate: new Date(meetingDate),
      mode: mode || 'online',
      location,
      meetUrl: meetingLink,
      durationMinutes: durationMinutes !== undefined ? Number(durationMinutes) : undefined,
    }, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });

    res.status(201).json({ success: true, data: meeting, message: 'Internal meeting scheduled successfully' });
  } catch (error) {
    handleError(res, error, 'SCHEDULE_INTERNAL_MEETING_FAILED');
  }
});

// --- Listing ------------------------------------------------------------

router.get('/faculty', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const meetings = await listMeetingsForFaculty(new mongoose.Types.ObjectId(req.user!.id));
    res.json({ success: true, data: meetings, count: meetings.length });
  } catch (error) {
    handleError(res, error, 'FETCH_MEETINGS_FAILED');
  }
});

router.get('/student', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const meetings = await listMeetingsForStudent(new mongoose.Types.ObjectId(req.user!.id));
    res.json({ success: true, data: meetings, count: meetings.length });
  } catch (error) {
    handleError(res, error, 'FETCH_MEETINGS_FAILED');
  }
});

// D9 Master Control tab — admin's is cross-institute-by-default (optional
// `?instituteId=` picker), read-only. G11: view-only reaches this too
// (Institute Registry's Meetings tab), hard-pinned to its own institute —
// never the query param, never the unscoped cross-institute view. M3:
// institute-admin's scoped Master-Control Meetings tab, same hard-pin.
router.get('/admin', authenticate, authorize('admin', 'view-only', 'institute-admin'), async (req: Request, res: Response) => {
  try {
    const instituteId = req.user!.role === 'admin'
      ? (req.query.instituteId as string | undefined)
      : req.user!.instituteId;
    const meetings = await listMeetingsForAdmin(instituteId);
    res.json({ success: true, data: meetings, count: meetings.length });
  } catch (error) {
    handleError(res, error, 'FETCH_MEETINGS_FAILED');
  }
});

// --- Reschedule requests (declared before /:id so 'reschedule-requests' isn't parsed as an id) ---

router.get('/reschedule-requests/faculty', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const requests = await listRescheduleRequestsForFaculty(req.user!.id, req.query.status as string | undefined);
    res.json({ success: true, data: requests, count: requests.length });
  } catch (error) {
    handleError(res, error, 'FETCH_RESCHEDULE_REQUESTS_FAILED');
  }
});

router.post('/reschedule-requests/:id/approve', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const request = await respondReschedule(req.params.id, req.user!.id, 'approved', req.body?.note, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: request });
  } catch (error) {
    handleError(res, error, 'RESCHEDULE_APPROVE_FAILED');
  }
});

router.post('/reschedule-requests/:id/decline', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const request = await respondReschedule(req.params.id, req.user!.id, 'declined', req.body?.note, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: request });
  } catch (error) {
    handleError(res, error, 'RESCHEDULE_DECLINE_FAILED');
  }
});

// --- Legacy consumer: external evaluator log listing (kept for the P6-quarantined tab) ---

router.get('/logs/project/:projectId', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_PROJECT_ID', message: 'Invalid project ID' } });
    }
    const groups = await Group.find({ assignedProjectId: new mongoose.Types.ObjectId(projectId) }).select('_id');
    const logs = await MeetingLog.find({
      groupId: { $in: groups.map(g => g._id) },
      status: 'approved',
      minutesOfMeeting: { $exists: true, $ne: '', $nin: [null, ''] },
    })
      .populate('groupId', 'groupCode members')
      .populate('facultyId', 'name email')
      .sort({ meetingDate: -1 });

    const formatted = logs.map(log => ({
      _id: log._id,
      date: log.meetingDate,
      duration: log.endedAt && log.startedAt ? Math.round((log.endedAt.getTime() - log.startedAt.getTime()) / 60000) : 60,
      summary: log.minutesOfMeeting || 'No summary available',
      grade: log.grade,
      groupCode: (log.groupId as any)?.groupCode,
      createdAt: log.createdAt,
    }));

    res.json({ success: true, data: formatted, count: formatted.length });
  } catch (error) {
    handleError(res, error, 'FETCH_PROJECT_LOGS_FAILED');
  }
});

// --- Single meeting + lifecycle actions -------------------------------------

router.get('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const meeting = await getMeetingForUser(req.params.id, req.user!.id);
    res.json({ success: true, data: meeting });
  } catch (error) {
    handleError(res, error, 'FETCH_MEETING_FAILED');
  }
});

router.put('/:id', authenticate, authorize('student', 'faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { meetingDate, mode, location, meetingLink, durationMinutes } = req.body;
    const meeting = await editMeeting(req.params.id, req.user!.id, {
      meetingDate: meetingDate ? new Date(meetingDate) : undefined,
      mode,
      location,
      meetUrl: meetingLink,
      durationMinutes: durationMinutes !== undefined ? Number(durationMinutes) : undefined,
    }, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: meeting, message: 'Meeting updated successfully' });
  } catch (error) {
    handleError(res, error, 'EDIT_MEETING_FAILED');
  }
});

router.post('/:id/cancel', authenticate, authorize('student', 'faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const meeting = await cancelMeeting(req.params.id, req.user!.id, req.body?.reason, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: meeting, message: 'Meeting cancelled' });
  } catch (error) {
    handleError(res, error, 'CANCEL_MEETING_FAILED');
  }
});

router.post('/:id/end', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { attendees } = req.body;
    const meeting = await endMeetingWithAttendance(req.params.id, req.user!.id, attendees, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: meeting, message: 'Meeting ended and attendance recorded' });
  } catch (error) {
    handleError(res, error, 'END_MEETING_FAILED');
  }
});

router.post('/:id/end-internal', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const meeting = await endInternalMeeting(req.params.id, req.user!.id, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: meeting, message: 'Meeting ended' });
  } catch (error) {
    handleError(res, error, 'END_INTERNAL_MEETING_FAILED');
  }
});

router.post('/:id/reschedule-requests', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const { reason, proposedSlot } = req.body;
    if (!reason || !proposedSlot?.start) {
      return res.status(400).json({ success: false, error: { code: 'MISSING_REQUIRED_FIELDS', message: 'reason and proposedSlot.start are required' } });
    }
    const request = await requestReschedule({
      meetingId: req.params.id,
      requestedBy: req.user!.id,
      reason,
      proposedSlot: { start: new Date(proposedSlot.start), end: proposedSlot.end ? new Date(proposedSlot.end) : undefined },
    }, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.status(201).json({ success: true, data: request });
  } catch (error) {
    handleError(res, error, 'RESCHEDULE_REQUEST_FAILED');
  }
});

// --- MoM: manual PDF upload + faculty approval (item 28, D20) ---------------

router.get('/:id/mom', authenticate, authorize('student'), async (req: Request, res: Response) => {
  try {
    const { meeting, canUpload } = await getMomContext(req.params.id, req.user!.id);
    res.json({
      success: true,
      data: {
        meetingId: meeting._id,
        attendees: meeting.attendees,
        canUpload,
        status: meeting.status,
        hasMomPdf: !!meeting.momPdfUrl,
        hasMomSignedPdf: !!meeting.momSignedPdfUrl,
        minutesOfMeeting: meeting.minutesOfMeeting,
        rejectionReason: meeting.rejectionReason,
      },
    });
  } catch (error) {
    handleError(res, error, 'FETCH_MOM_CONTEXT_FAILED');
  }
});

// Authenticated streaming endpoint (D28/Phase 10) — deliberately not a presigned R2 URL; see
// the toJSON transform comment on MeetingLog for why. The web view-only renderer fetches bytes
// from here via an authenticated fetch(), never a link the DOM/Network tab could be reopened.
router.get('/:id/mom/file', authenticate, authorize('student', 'faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const variant = req.query.variant === 'draft' ? 'draft' : 'signed';
    const file = await getMomFileForUser(req.params.id, req.user!.id, variant);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    if (file.contentLength) res.setHeader('Content-Length', String(file.contentLength));
    // M7 (docs/plan/MONETIZATION_PLAN.md): piped, not buffered — every auth/existence check above
    // already ran to completion inside getMomFileForUser before this line, so headers are only
    // ever set on a request that's actually allowed to see the file. `stream/promises`' pipeline
    // (not a manual .pipe() + one-sided error listener) destroys BOTH ends on any failure — an R2
    // hiccup mid-transfer, or the client disconnecting mid-download — so the R2 connection can't
    // leak on the failure path a plain .pipe() would.
    await pipeline(file.stream, res);
  } catch (error) {
    if (res.headersSent) {
      // Headers (and possibly some body bytes) already went out — a JSON error body now would
      // just get appended to a truncated PDF; nothing left to do but end the connection.
      logger.error(`MoM file stream failed mid-transfer for meeting ${req.params.id}:`, error);
      res.destroy();
      return;
    }
    handleError(res, error, 'MOM_FILE_FETCH_FAILED');
  }
});

router.post('/:id/mom/submit', authenticate, authorize('student'), momUpload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: { code: 'FILE_REQUIRED', message: 'A MoM PDF is required' } });
    }
    const meeting = await submitMom(
      req.params.id,
      req.user!.id,
      { buffer: req.file.buffer, mimetype: req.file.mimetype },
      req.body?.summary,
      { userId: req.user!.id, email: req.user!.email, role: req.user!.role }
    );
    res.json({ success: true, data: meeting, message: 'MoM submitted for faculty review' });
  } catch (error) {
    handleError(res, error, 'MOM_SUBMIT_FAILED');
  }
});

router.post('/:id/mom/approve', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { approved, facultyNotes } = req.body;
    const meeting = await approveMom(req.params.id, req.user!.id, !!approved, facultyNotes, { userId: req.user!.id, email: req.user!.email, role: req.user!.role });
    res.json({ success: true, data: meeting, message: approved ? 'MoM approved and signed' : 'MoM rejected' });
  } catch (error) {
    handleError(res, error, 'MOM_APPROVE_FAILED');
  }
});

// --- Grading (unchanged from pre-P4 behavior) -------------------------------

router.put('/:id/grade', authenticate, authorize('faculty', 'coordinator'), async (req: Request, res: Response) => {
  try {
    const { grade } = req.body;
    if (grade === undefined || grade < 0 || grade > 5) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_GRADE', message: 'Grade must be between 0 and 5' } });
    }
    const log = await MeetingLog.findById(req.params.id);
    if (!log) return res.status(404).json({ success: false, error: { code: 'LOG_NOT_FOUND', message: 'Meeting log not found' } });
    if (log.facultyId?.toString() !== req.user!.id) {
      return res.status(403).json({ success: false, error: { code: 'ACCESS_DENIED', message: 'You can only grade your own meetings' } });
    }
    log.grade = grade;
    await log.save();
    res.json({ success: true, data: log, message: 'Meeting graded successfully' });
  } catch (error) {
    handleError(res, error, 'GRADE_LOG_FAILED');
  }
});

export default router;
