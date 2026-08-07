import express, { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { requireApplicationWindow } from '../middleware/windowEnforcement';
import {
  choosePath,
  restartApplicationPhase,
  getPhaseState,
  ApplicationPhaseError,
} from '../services/applicationPhaseService';
import {
  createJoinRequest,
  decideJoinRequest,
  cancelJoinRequest,
  getIncomingJoinRequests,
  getOutgoingJoinRequests,
} from '../services/joinRequestService';
import {
  createExtensionRequest,
  decideExtensionRequest,
  listExtensionRequests,
} from '../services/extensionRequestService';
import {
  createMeetingRequest,
  respondMeetingRequest,
  respondCounterProposal,
  cancelMeetingRequest,
  listMeetingRequestsForFaculty,
  listMeetingRequestsForStudent,
} from '../services/meetingRequestService';
import { MeetingError } from '../services/meetingService';
import { getMarketplace } from '../services/marketplaceService';
import { getTermIdsForInstitute } from '../services/instituteService';
import {
  listEligibleSourceProjects,
  createCarryForwardRequest,
  getMyPendingCarryForward,
  cancelCarryForwardRequest,
  listIncomingCarryForwardRequests,
  decideCarryForwardRequest,
} from '../services/carryForwardService';
import { logger } from '../utils/logger';

const router: Router = express.Router();

/**
 * Application-phase routes (P3): split-flow state machine, marketplace,
 * join/merge engine, group-size extensions and meeting requests.
 * Mounted at /api/v1/application-phase.
 */

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'A valid id is required');

/**
 * Confirming/counter-accepting a MeetingRequest can throw a MeetingError from
 * meetingService.ts (e.g. SLOT_CONFLICT) while bridging into a real MeetingLog —
 * a different error hierarchy than ApplicationPhaseError, mapped here so it
 * doesn't fall through to a generic 500.
 */
const MEETING_ERROR_STATUS: Record<string, number> = {
  SLOT_CONFLICT: 409, APPLICATION_WINDOW_NOT_OPEN: 423, NO_GROUP: 400,
  PROJECT_NOT_FOUND: 404, INVALID_DURATION: 400, MISSING_REQUIRED_FIELDS: 400, NO_ASSIGNEE: 400,
};

/** Map ApplicationPhaseError codes to HTTP statuses; rethrow everything else. */
function handlePhaseError(res: Response, error: unknown, fallbackCode: string): void {
  if (error instanceof MeetingError) {
    res.status(MEETING_ERROR_STATUS[error.code] ?? 400).json({
      success: false,
      error: { code: error.code, message: error.message, timestamp: new Date().toISOString() },
    });
    return;
  }
  if (error instanceof ApplicationPhaseError) {
    const conflictCodes = [
      'PATH_ALREADY_CHOSEN', 'ALREADY_IN_GROUP', 'TARGET_IN_GROUP', 'GROUP_FULL',
      'DUPLICATE_REQUEST', 'REQUEST_RESOLVED', 'STATE_CHANGED', 'ALREADY_ASSIGNED', 'QUOTA_EXCEEDED',
      'SOURCE_ASSIGNED', 'TARGET_ASSIGNED', 'NOT_AN_EXTENSION',
      // P7 — carry-forward
      'PENDING_REQUEST_EXISTS', 'FACULTY_QUOTA_FULL', 'GROUP_TOO_LARGE',
      'REQUESTER_NO_LONGER_ELIGIBLE', 'PROJECT_TYPE_SEQUENCE_INVALID', 'PROJECT_NOT_COMPLETED',
      'FACULTY_LEFT',
    ];
    const notFoundCodes = [
      'TRACK_NOT_FOUND', 'GROUP_NOT_FOUND', 'PROJECT_NOT_FOUND', 'REQUEST_NOT_FOUND',
      'FACULTY_NOT_FOUND',
    ];
    const forbiddenCodes = [
      'NOT_ENROLLED', 'NOT_LEADER', 'NOT_INITIATOR', 'NOT_YOUR_REQUEST', 'NO_CONSENT_PENDING',
      'NOT_A_MEMBER',
    ];

    const status = conflictCodes.includes(error.code) ? 409
      : notFoundCodes.includes(error.code) ? 404
      : forbiddenCodes.includes(error.code) ? 403
      : 400;

    res.status(status).json({
      success: false,
      error: { code: error.code, message: error.message, timestamp: new Date().toISOString() },
    });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request data', details: error.errors, timestamp: new Date().toISOString() },
    });
    return;
  }
  logger.error(`Application-phase route error (${fallbackCode}):`, error);
  res.status(500).json({
    success: false,
    error: { code: fallbackCode, message: 'Request failed', timestamp: new Date().toISOString() },
  });
}

const userId = (req: Request) => new mongoose.Types.ObjectId(req.user!.id);

// ---------------------------------------------------------------------------
// Split-flow state machine (item 8)
// ---------------------------------------------------------------------------

/** Admin-configured research-area catalogue for application forms and filters. */
router.get('/research-areas', authenticate, async (req, res) => {
  try {
    const { getEffectiveSystemConfig } = await import('../services/systemConfigService');
    res.json({ success: true, data: (await getEffectiveSystemConfig(req.user?.instituteId)).researchAreas });
  } catch (error) {
    handlePhaseError(res, error, 'GET_RESEARCH_AREAS_FAILED');
  }
});

/** The student's active enrollments (populated track + term) — the UI's entry point. */
router.get('/enrollments', authenticate, authorize('student'), async (req, res) => {
  try {
    const { getActiveEnrollments } = await import('../services/enrollmentService');
    const enrollments = await getActiveEnrollments(req.user!.id);
    res.json({ success: true, data: enrollments });
  } catch (error) {
    handlePhaseError(res, error, 'GET_ENROLLMENTS_FAILED');
  }
});

/**
 * Look up enrolled students on a track by name/email/reg-no — used to address
 * team-up requests and group invitations. Students only see minimal fields.
 */
router.get('/students/lookup', authenticate, authorize('student', 'faculty', 'coordinator'), async (req, res) => {
  try {
    const { trackId, q } = z.object({ trackId: objectId, q: z.string().min(2).max(100) }).parse(req.query);
    const { Enrollment } = await import('../models/Enrollment');
    const { User } = await import('../models/User');
    const { Group } = await import('../models/Group');

    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const users = await User.find({
      role: 'student',
      $or: [{ name: rx }, { email: rx }, { studentId: rx }],
    }).select('name email studentId department').limit(50).lean();

    const enrolled = await Enrollment.find({
      trackId,
      status: 'active',
      userId: { $in: users.map(u => u._id) },
    }).select('userId').lean();
    const enrolledIds = new Set(enrolled.map(e => e.userId.toString()));

    const candidates = users.filter(u => enrolledIds.has(u._id.toString()) && u._id.toString() !== req.user!.id);
    const inGroups = await Group.find({ trackId, members: { $in: candidates.map(c => c._id) } })
      .select('members').lean();
    const grouped = new Set(inGroups.flatMap(g => g.members.map(m => m.toString())));

    res.json({
      success: true,
      data: candidates.slice(0, 10).map(c => ({ ...c, inGroup: grouped.has(c._id.toString()) })),
    });
  } catch (error) {
    handlePhaseError(res, error, 'STUDENT_LOOKUP_FAILED');
  }
});

router.get('/state', authenticate, authorize('student'), async (req, res) => {
  try {
    const { trackId } = z.object({ trackId: objectId }).parse(req.query);
    const state = await getPhaseState(userId(req), trackId);
    res.json({ success: true, data: state });
  } catch (error) {
    handlePhaseError(res, error, 'GET_PHASE_STATE_FAILED');
  }
});

router.post('/choose-path', authenticate, authorize('student'), requireApplicationWindow, async (req, res) => {
  try {
    const { trackId, path } = z.object({
      trackId: objectId,
      path: z.enum(['solo', 'group']),
    }).parse(req.body);
    const enrollment = await choosePath(userId(req), trackId, path);
    res.json({ success: true, data: enrollment, message: `You are on the ${path} path` });
  } catch (error) {
    handlePhaseError(res, error, 'CHOOSE_PATH_FAILED');
  }
});

router.post('/restart', authenticate, authorize('student'), requireApplicationWindow, async (req, res) => {
  try {
    const { trackId, confirm } = z.object({
      trackId: objectId,
      confirm: z.literal('RESTART', {
        errorMap: () => ({ message: 'Restart must be confirmed with the literal string "RESTART"' }),
      }),
    }).parse(req.body);
    void confirm;
    const summary = await restartApplicationPhase(userId(req), trackId);
    res.json({ success: true, data: summary, message: 'Application phase restarted — all progress deleted' });
  } catch (error) {
    handlePhaseError(res, error, 'RESTART_FAILED');
  }
});

// ---------------------------------------------------------------------------
// Marketplace (item 5)
// ---------------------------------------------------------------------------

router.get('/marketplace', authenticate, async (req, res) => {
  try {
    const params = z.object({
      trackId: objectId,
      q: z.string().max(100).optional(),
      department: z.string().max(100).optional(),
      researchArea: z.string().max(80).optional(),
      availability: z.enum(['open', 'vacancy', 'all']).optional(),
      sort: z.enum(['faculty', 'recent', 'vacancies']).optional(),
    }).parse(req.query);
    const data = await getMarketplace(params.trackId, params);
    res.json({ success: true, data });
  } catch (error) {
    handlePhaseError(res, error, 'GET_MARKETPLACE_FAILED');
  }
});

// ---------------------------------------------------------------------------
// Join/merge engine (item 6)
// ---------------------------------------------------------------------------

const createJoinRequestSchema = z.object({
  kind: z.enum(['team-up', 'join-group', 'invite-student', 'merge-group', 'faculty-pick']),
  trackId: objectId,
  targetUserId: objectId.optional(),
  targetGroupId: objectId.optional(),
  targetProjectId: objectId.optional(),
  message: z.string().max(500).optional(),
});

router.post('/join-requests', authenticate, authorize('student', 'faculty', 'coordinator'), requireApplicationWindow, async (req, res) => {
  try {
    const input = createJoinRequestSchema.parse(req.body);
    // Coordinators are faculty with an extra flag — they cherry-pick as faculty.
    if (input.kind === 'faculty-pick' && !['faculty', 'coordinator'].includes(req.user!.role)) {
      res.status(403).json({
        success: false,
        error: { code: 'FACULTY_ONLY', message: 'Only faculty can cherry-pick students', timestamp: new Date().toISOString() },
      });
      return;
    }
    if (input.kind !== 'faculty-pick' && req.user!.role !== 'student') {
      res.status(403).json({
        success: false,
        error: { code: 'STUDENT_ONLY', message: 'Only students can send this request', timestamp: new Date().toISOString() },
      });
      return;
    }
    // strictNullChecks is off, so zod's inferred type marks fields optional — assert.
    const request = await createJoinRequest({ ...input, initiatorId: userId(req) } as Parameters<typeof createJoinRequest>[0]);
    res.status(201).json({ success: true, data: request, message: 'Request sent' });
  } catch (error) {
    handlePhaseError(res, error, 'CREATE_JOIN_REQUEST_FAILED');
  }
});

router.get('/join-requests/incoming', authenticate, async (req, res) => {
  try {
    const requests = await getIncomingJoinRequests(userId(req));
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_JOIN_REQUESTS_FAILED');
  }
});

router.get('/join-requests/outgoing', authenticate, async (req, res) => {
  try {
    const { trackId } = z.object({ trackId: objectId.optional() }).parse(req.query);
    const requests = await getOutgoingJoinRequests(userId(req), trackId);
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_JOIN_REQUESTS_FAILED');
  }
});

router.post('/join-requests/:id/accept', authenticate, async (req, res) => {
  try {
    const request = await decideJoinRequest(req.params.id, userId(req), 'accepted');
    res.json({ success: true, data: request, message: request.status === 'accepted' ? 'Request accepted and executed' : 'Consent recorded' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_JOIN_REQUEST_FAILED');
  }
});

router.post('/join-requests/:id/decline', authenticate, async (req, res) => {
  try {
    const request = await decideJoinRequest(req.params.id, userId(req), 'declined');
    res.json({ success: true, data: request, message: 'Request declined' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_JOIN_REQUEST_FAILED');
  }
});

router.post('/join-requests/:id/cancel', authenticate, async (req, res) => {
  try {
    const request = await cancelJoinRequest(req.params.id, userId(req));
    res.json({ success: true, data: request, message: 'Request cancelled' });
  } catch (error) {
    handlePhaseError(res, error, 'CANCEL_JOIN_REQUEST_FAILED');
  }
});

// ---------------------------------------------------------------------------
// Group-size extension requests (item 6)
// ---------------------------------------------------------------------------

router.post('/extension-requests', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const input = z.object({
      projectId: objectId,
      requestedMaxSize: z.number().int().min(2).max(50),
      reason: z.string().min(10, 'Give the coordinator a reason (at least 10 characters)').max(1000),
    }).parse(req.body);
    const request = await createExtensionRequest({ ...input, facultyId: userId(req) } as Parameters<typeof createExtensionRequest>[0]);
    res.status(201).json({ success: true, data: request, message: 'Extension request submitted' });
  } catch (error) {
    handlePhaseError(res, error, 'CREATE_EXTENSION_REQUEST_FAILED');
  }
});

router.get('/extension-requests', authenticate, authorize('faculty', 'coordinator', 'admin'), async (req, res) => {
  try {
    const { status, trackId } = z.object({
      status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
      trackId: objectId.optional(),
    }).parse(req.query);
    // Faculty only ever see their own requests; coordinators are hard-scoped
    // to their own institute; admin passes an explicit `?instituteId=`
    // selection (their ControlPanel picker) or none at all (cross-institute,
    // GD8).
    const facultyScope = req.user!.role === 'faculty' ? userId(req) : undefined;
    const scopeInstituteId = req.user!.role === 'admin'
      ? (req.query.instituteId as string | undefined)
      : req.user!.instituteId;
    const termIds = scopeInstituteId ? await getTermIdsForInstitute(scopeInstituteId) : undefined;
    const requests = await listExtensionRequests({ status, trackId, facultyId: facultyScope, termIds });
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_EXTENSION_REQUESTS_FAILED');
  }
});

router.post('/extension-requests/:id/approve', authenticate, authorize('coordinator', 'admin'), async (req, res) => {
  try {
    const { note } = z.object({ note: z.string().max(1000).optional() }).parse(req.body);
    const deciderInstituteId = req.user!.role === 'admin' ? undefined : req.user!.instituteId;
    const request = await decideExtensionRequest(req.params.id, userId(req), 'approved', note, undefined, deciderInstituteId);
    res.json({ success: true, data: request, message: 'Extension approved' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_EXTENSION_REQUEST_FAILED');
  }
});

router.post('/extension-requests/:id/reject', authenticate, authorize('coordinator', 'admin'), async (req, res) => {
  try {
    const { note } = z.object({ note: z.string().max(1000).optional() }).parse(req.body);
    const deciderInstituteId = req.user!.role === 'admin' ? undefined : req.user!.instituteId;
    const request = await decideExtensionRequest(req.params.id, userId(req), 'rejected', note, undefined, deciderInstituteId);
    res.json({ success: true, data: request, message: 'Extension rejected' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_EXTENSION_REQUEST_FAILED');
  }
});

// ---------------------------------------------------------------------------
// Application-phase meeting requests
// ---------------------------------------------------------------------------

router.post('/meeting-requests', authenticate, authorize('student'), requireApplicationWindow, async (req, res) => {
  try {
    const input = z.object({
      trackId: objectId,
      facultyId: objectId,
      projectId: objectId.optional(),
      purpose: z.string().max(500).optional(),
      proposedSlots: z.array(z.object({
        start: z.coerce.date(),
        durationMinutes: z.number().int().min(5).max(480).optional(),
        note: z.string().max(200).optional(),
      })).min(1).max(3),
      mode: z.enum(['online', 'in-person']).optional(),
      meetUrl: z.string().max(300).optional(),
      location: z.string().max(200).optional(),
    }).parse(req.body);
    const request = await createMeetingRequest({ ...input, requesterId: userId(req) } as Parameters<typeof createMeetingRequest>[0]);
    res.status(201).json({ success: true, data: request, message: 'Meeting request sent' });
  } catch (error) {
    handlePhaseError(res, error, 'CREATE_MEETING_REQUEST_FAILED');
  }
});

router.get('/meeting-requests/faculty', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { status } = z.object({
      status: z.enum(['pending', 'confirmed', 'declined', 'cancelled', 'counter-proposed']).optional(),
    }).parse(req.query);
    const requests = await listMeetingRequestsForFaculty(userId(req), status);
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_MEETING_REQUESTS_FAILED');
  }
});

router.get('/meeting-requests/mine', authenticate, authorize('student'), async (req, res) => {
  try {
    const { trackId } = z.object({ trackId: objectId.optional() }).parse(req.query);
    const requests = await listMeetingRequestsForStudent(userId(req), trackId);
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_MEETING_REQUESTS_FAILED');
  }
});

router.post('/meeting-requests/:id/confirm', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const input = z.object({
      slotIndex: z.number().int().min(0).optional(),
      note: z.string().max(500).optional(),
      mode: z.enum(['online', 'in-person']).optional(),
      meetUrl: z.string().max(300).optional(),
      location: z.string().max(200).optional(),
      counterSlot: z.object({
        start: z.coerce.date(),
        durationMinutes: z.number().int().min(5).max(480).optional(),
      }).optional(),
      requiresApproval: z.boolean().optional(),
    }).parse(req.body);
    const request = await respondMeetingRequest({
      requestId: req.params.id,
      facultyId: userId(req),
      action: 'confirmed',
      ...input,
    } as Parameters<typeof respondMeetingRequest>[0]);
    const message = request.status === 'counter-proposed'
      ? 'New time proposed — awaiting student response'
      : 'Meeting confirmed';
    res.json({ success: true, data: request, message });
  } catch (error) {
    handlePhaseError(res, error, 'RESPOND_MEETING_REQUEST_FAILED');
  }
});

router.post('/meeting-requests/:id/decline', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { note } = z.object({ note: z.string().max(500).optional() }).parse(req.body);
    const request = await respondMeetingRequest({
      requestId: req.params.id,
      facultyId: userId(req),
      action: 'declined',
      note,
    });
    res.json({ success: true, data: request, message: 'Meeting request declined' });
  } catch (error) {
    handlePhaseError(res, error, 'RESPOND_MEETING_REQUEST_FAILED');
  }
});

router.post('/meeting-requests/:id/cancel', authenticate, authorize('student'), async (req, res) => {
  try {
    const request = await cancelMeetingRequest(req.params.id, userId(req));
    res.json({ success: true, data: request, message: 'Meeting request cancelled' });
  } catch (error) {
    handlePhaseError(res, error, 'CANCEL_MEETING_REQUEST_FAILED');
  }
});

router.post('/meeting-requests/:id/respond-counter', authenticate, authorize('student'), async (req, res) => {
  try {
    const { action } = z.object({ action: z.enum(['accept', 'decline']) }).parse(req.body);
    const request = await respondCounterProposal({
      requestId: req.params.id,
      requesterId: userId(req),
      action,
    });
    res.json({
      success: true,
      data: request,
      message: action === 'accept' ? 'Meeting scheduled' : 'Proposed time declined',
    });
  } catch (error) {
    handlePhaseError(res, error, 'RESPOND_COUNTER_PROPOSAL_FAILED');
  }
});

// ---------------------------------------------------------------------------
// Carry-forward + project continuity (P7, D6/D7)
// ---------------------------------------------------------------------------

router.get('/carry-forward/eligible-projects', authenticate, authorize('student'), async (req, res) => {
  try {
    const projects = await listEligibleSourceProjects(userId(req));
    res.json({ success: true, data: projects });
  } catch (error) {
    handlePhaseError(res, error, 'GET_ELIGIBLE_PROJECTS_FAILED');
  }
});

router.get('/carry-forward/mine', authenticate, authorize('student'), async (req, res) => {
  try {
    const { trackId } = z.object({ trackId: objectId }).parse(req.query);
    const request = await getMyPendingCarryForward(userId(req), trackId);
    res.json({ success: true, data: request });
  } catch (error) {
    handlePhaseError(res, error, 'GET_CARRY_FORWARD_FAILED');
  }
});

router.post('/carry-forward', authenticate, authorize('student'), requireApplicationWindow, async (req, res) => {
  try {
    const input = z.object({
      sourceProjectId: objectId,
      trackId: objectId,
    }).parse(req.body);
    const request = await createCarryForwardRequest(
      { requestedById: userId(req), ...input } as Parameters<typeof createCarryForwardRequest>[0]
    );
    res.status(201).json({ success: true, data: request, message: 'Carry-forward request sent to the faculty' });
  } catch (error) {
    handlePhaseError(res, error, 'CREATE_CARRY_FORWARD_FAILED');
  }
});

router.post('/carry-forward/:id/cancel', authenticate, authorize('student'), async (req, res) => {
  try {
    const request = await cancelCarryForwardRequest(req.params.id, userId(req));
    res.json({ success: true, data: request, message: 'Carry-forward request cancelled' });
  } catch (error) {
    handlePhaseError(res, error, 'CANCEL_CARRY_FORWARD_FAILED');
  }
});

router.get('/carry-forward/incoming', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { status } = z.object({
      status: z.enum(['pending', 'approved', 'declined', 'cancelled']).optional(),
    }).parse(req.query);
    const requests = await listIncomingCarryForwardRequests(userId(req), status);
    res.json({ success: true, data: requests });
  } catch (error) {
    handlePhaseError(res, error, 'GET_INCOMING_CARRY_FORWARD_FAILED');
  }
});

router.post('/carry-forward/:id/approve', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { note } = z.object({ note: z.string().max(1000).optional() }).parse(req.body);
    const result = await decideCarryForwardRequest(req.params.id, userId(req), 'approved', note);
    res.json({ success: true, data: result.request, message: 'Carry-forward approved — the group and project are live' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_CARRY_FORWARD_FAILED');
  }
});

router.post('/carry-forward/:id/decline', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { note } = z.object({
      note: z.string().min(5, 'Give the student a reason (at least 5 characters)').max(1000),
    }).parse(req.body);
    const result = await decideCarryForwardRequest(req.params.id, userId(req), 'declined', note);
    res.json({ success: true, data: result.request, message: 'Carry-forward declined' });
  } catch (error) {
    handlePhaseError(res, error, 'DECIDE_CARRY_FORWARD_FAILED');
  }
});

export default router;
