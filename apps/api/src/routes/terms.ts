import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { audit } from '../services/auditService';
import { ProjectType } from '../models/ProjectType';
import { Term } from '../models/Term';
import { getInstituteIdForTrack } from '../services/instituteService';
import {
  TermPlanError,
  createTerm,
  activateTerm,
  archiveTerm,
  addTrack,
  updateTrack,
  finalizeTrack,
  archiveTrack,
  getTermWithTracks,
  listTerms,
} from '../services/termPlanService';

/**
 * Admin Term Plan flow (P1, API-first — D3/D4):
 *   POST /terms → POST /terms/:id/tracks → PATCH /terms/tracks/:trackId (DOM/rules)
 *   → POST /terms/tracks/:trackId/finalize (locks the DOM forever)
 * Lifecycle: POST /terms/:id/activate, POST /terms/:id/archive.
 */

const router: Router = Router();

// M1/MD7: Term/Track/ProjectType CRUD is institute-scoped data — institute-admin
// gets it. ProjectType used to be a global admin-only catalog; it is now one
// list per institute (models/ProjectType.ts), `code` unique per institute, so a
// tenant defining its own "CAPSTONE" never touches what another tenant sees.
// Ownership (which institute) is enforced per-route below, never by this
// middleware alone (admin is cross-institute by design, GD8; institute-admin is
// pinned to req.user.instituteId).
const adminOrInstituteAdmin = [authenticate, authorize('admin', 'institute-admin')] as const;

// ── Validation schemas ────────────────────────────────────────────────────────

const createTermSchema = z.object({
  academicYear: z.string().regex(/^\d{4}(-\d{2,4})?$/, 'academicYear must look like "2026" or "2026-27"'),
  name: z.string().min(1).max(100),
  sequence: z.number().int().min(1),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  /** G4: admin's picked institute — required once more than one institute exists. */
  instituteId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict();

const domComponentSchema = z.object({
  key: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(50),
  name: z.string().min(1).max(100),
  kind: z.enum(['internal', 'external']),
  conductedMarks: z.number().min(1).max(1000),
  convertedWeight: z.number().min(0).max(1000),
  order: z.number().int().min(0),
  rubricUrl: z.string().url().max(2000).optional(),
  rubricText: z.string().max(20000).optional(),
}).strict();

const domSchema = z.object({
  components: z.array(domComponentSchema).max(50),
  gradingMode: z.enum(['internal-only', 'internal-external']),
  internalSplit: z.number().min(0).max(100).optional(),
  externalSplit: z.number().min(0).max(100).optional(),
}).strict();

const trackInputSchema = z.object({
  projectTypeId: z.string().regex(/^[a-f\d]{24}$/i),
  validityFrom: z.coerce.date().optional(),
  validityTo: z.coerce.date().optional(),
  dom: domSchema.optional(),
  groupRules: z.object({
    allowSolo: z.boolean().optional(),
    minSize: z.number().int().min(1).max(50).optional(),
    maxSize: z.number().int().min(1).max(50).optional(),
    maxGroupsPerFaculty: z.number().int().min(1).max(500).optional(),
    maxApplicationsPerStudent: z.number().int().min(1).max(100).optional(),
  }).strict().optional(),
  visibility: z.object({
    internalMarksVisibleToStudents: z.boolean().optional(),
  }).strict().optional(),
  fieldLimits: z.array(z.object({
    field: z.string().min(1).max(100),
    minChars: z.number().int().min(0).optional(),
    maxChars: z.number().int().min(1).optional(),
  }).strict()).max(100).optional(),
  panelConfig: z.object({
    mode: z.enum(['same-as-project', 'custom']).optional(),
    eligibleDepartments: z.array(z.string().min(1).max(100)).max(50).optional(),
  }).strict().optional(),
  projectIdPattern: z.string().min(1).max(100).optional(),
}).strict();

const updateTrackSchema = trackInputSchema.partial();

const projectTypeSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9_-]+$/).max(20),
  label: z.string().min(1).max(100),
  active: z.boolean().optional(),
  /** Succession rank for carry-forward (P7, D6/D7) — e.g. IDP=1, UROP=2, Capstone=3. */
  order: z.number().int().min(0).optional(),
  /**
   * G4/GD8: only an admin may send this (the target tenant of the create) — for
   * every other caller the route ignores the body value and pins to
   * req.user.instituteId. `.strict()` would otherwise 400 an admin who sends it.
   */
  instituteId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict();

function handleTermPlanError(res: Response, error: unknown): boolean {
  if (error instanceof TermPlanError) {
    const status =
      error.code.endsWith('_NOT_FOUND') ? 404 :
      error.code === 'TERM_EXISTS' || error.code === 'TRACK_EXISTS' ? 409 : 400;
    res.status(status).json({
      success: false,
      error: { code: error.code, message: error.message, timestamp: new Date().toISOString() },
    });
    return true;
  }
  return false;
}

/**
 * M1: 404s (not 403 — same "don't even confirm existence" precedent as
 * GET /:id above) when a non-admin caller's own institute doesn't own the
 * term/track a mutating route targets. Admin is cross-institute (GD8) and
 * always passes.
 */
async function assertOwnsTerm(termId: string, req: Request, res: Response): Promise<boolean> {
  if (req.user!.role === 'admin') return true;
  const term = await Term.findById(termId).select('instituteId').lean();
  if (!term || term.instituteId?.toString() !== req.user!.instituteId) {
    res.status(404).json({ success: false, error: { code: 'TERM_NOT_FOUND', message: 'Term not found' } });
    return false;
  }
  return true;
}

async function assertOwnsTrack(trackId: string, req: Request, res: Response): Promise<boolean> {
  if (req.user!.role === 'admin') return true;
  const owningInstituteId = await getInstituteIdForTrack(trackId);
  if (!owningInstituteId || owningInstituteId !== req.user!.instituteId) {
    res.status(404).json({ success: false, error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' } });
    return false;
  }
  return true;
}

/**
 * Same 404-not-403 precedent as assertOwnsTerm, for the now institute-scoped
 * ProjectType. Returns the loaded doc on success so the caller doesn't re-query.
 */
async function loadOwnedProjectType(id: string, req: Request, res: Response) {
  const projectType = await ProjectType.findById(id);
  if (!projectType || (req.user!.role !== 'admin' && projectType.instituteId?.toString() !== req.user!.instituteId)) {
    res.status(404).json({
      success: false,
      error: { code: 'PROJECT_TYPE_NOT_FOUND', message: 'Project type not found' },
    });
    return null;
  }
  return projectType;
}

/**
 * Resolves the institute a project-type read/write targets: an admin's explicit
 * selection (query for reads, body for writes) or, for every other role, their
 * own pinned session institute. Mirrors the GET / and POST / term routes.
 */
function resolveProjectTypeInstituteId(req: Request, explicit?: string): string | undefined {
  return req.user!.role === 'admin' ? explicit : req.user!.instituteId;
}

function validationError(res: Response, parsed: { error?: z.ZodError }): void {
  res.status(400).json({
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data',
      details: (parsed.error?.errors ?? []).map(e => ({ field: e.path.join('.'), message: e.message })),
    },
  });
}

// ── Project types (per-institute list — "IDP"/"UROP" are rows, not enums) ─────

router.get('/project-types', authenticate, asyncHandler(async (req: Request, res: Response) => {
  // Admin: optional ?instituteId narrows to one tenant; omitted = every tenant
  // (GD8). Every other role is pinned to its own session institute.
  const instituteId = resolveProjectTypeInstituteId(req, req.query.instituteId as string | undefined);
  const filter = instituteId ? { instituteId } : {};
  const types = await ProjectType.find(filter).sort({ code: 1 });
  res.json({ success: true, data: types });
}));

router.post('/project-types', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  const parsed = projectTypeSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const instituteId = resolveProjectTypeInstituteId(req, parsed.data.instituteId);
  if (!instituteId) {
    // Admin with neither an instituteId in the body nor a single institute to
    // fall back to — a real "which tenant?" gap, surfaced as 400 rather than
    // letting Mongoose's `required` throw a 500.
    return res.status(400).json({
      success: false,
      error: { code: 'INSTITUTE_REQUIRED', message: 'instituteId is required (more than one institute exists)' },
    });
  }

  const code = parsed.data.code.toUpperCase();
  const existing = await ProjectType.findOne({ instituteId, code });
  if (existing) {
    return res.status(409).json({
      success: false,
      error: { code: 'PROJECT_TYPE_EXISTS', message: `Project type ${code} already exists for this institute` },
    });
  }

  const projectType = await ProjectType.create({
    instituteId,
    code,
    label: parsed.data.label,
    active: parsed.data.active,
    order: parsed.data.order,
  });
  await audit({
    req,
    action: 'project-type.create',
    entity: 'ProjectType',
    entityId: projectType._id,
    after: projectType.toJSON(),
  });
  res.status(201).json({ success: true, data: projectType });
}));

router.patch('/project-types/:id', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  const parsed = projectTypeSchema.partial().safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const projectType = await loadOwnedProjectType(req.params.id, req, res);
  if (!projectType) return;

  // instituteId is create-time only — a project type can't be reparented to
  // another tenant (its tracks/projects/coordinators would be orphaned).
  const { instituteId: _ignored, ...updatable } = parsed.data;

  // Re-check code uniqueness within the owning institute when it changes.
  if (updatable.code) {
    const code = updatable.code.toUpperCase();
    const clash = await ProjectType.findOne({
      instituteId: projectType.instituteId,
      code,
      _id: { $ne: projectType._id },
    });
    if (clash) {
      return res.status(409).json({
        success: false,
        error: { code: 'PROJECT_TYPE_EXISTS', message: `Project type ${code} already exists for this institute` },
      });
    }
  }

  const before = projectType.toJSON();
  projectType.set(updatable);
  await projectType.save();
  await audit({
    req,
    action: 'project-type.update',
    entity: 'ProjectType',
    entityId: projectType._id,
    before,
    after: projectType.toJSON(),
  });
  res.json({ success: true, data: projectType });
}));

// ── Terms ─────────────────────────────────────────────────────────────────────

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const status = req.query.status as 'draft' | 'active' | 'archived' | undefined;
  // G4: admin passes an explicit instituteId selection; every other role is
  // pinned to their own session institute (GD8 — admin is the only cross-
  // institute role, so only admin's requests carry this query param).
  const instituteId = req.user?.role === 'admin'
    ? (req.query.instituteId as string | undefined)
    : req.user?.instituteId;
  const terms = await listTerms(status, instituteId);
  res.json({ success: true, data: terms });
}));

router.get('/:id', authenticate, asyncHandler(async (req: Request, res: Response) => {
  try {
    const { term, tracks } = await getTermWithTracks(req.params.id);
    // G4: non-admin roles are pinned to their own institute (GD8 — admin is
    // deliberately cross-institute) — 404, not 403, so a cross-tenant term ID
    // doesn't even confirm existence.
    if (req.user?.role !== 'admin' && req.user?.instituteId && term.instituteId?.toString() !== req.user.instituteId) {
      return res.status(404).json({
        success: false,
        error: { code: 'TERM_NOT_FOUND', message: 'Term not found' },
      });
    }
    res.json({ success: true, data: { ...term.toJSON(), tracks } });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.post('/', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  const parsed = createTermSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  // M1: never trust a body-supplied instituteId from a non-admin caller —
  // institute-admin is always pinned to its own institute (mirrors the GET /
  // reads' existing role === 'admin' ? query : req.user.instituteId pattern).
  const input = {
    ...parsed.data,
    instituteId: req.user!.role === 'admin' ? parsed.data.instituteId : req.user!.instituteId,
  };
  try {
    const term = await createTerm(input as import('../services/termPlanService').CreateTermInput);
    await audit({
      req,
      action: 'term.create',
      entity: 'Term',
      entityId: term._id,
      termId: term._id,
      after: term.toJSON(),
    });
    res.status(201).json({ success: true, data: term });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.post('/:id/activate', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTerm(req.params.id, req, res))) return;
  try {
    const term = await activateTerm(req.params.id);
    await audit({
      req,
      action: 'term.activate',
      entity: 'Term',
      entityId: term._id,
      termId: term._id,
      after: { status: term.status },
    });
    res.json({ success: true, data: term });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.post('/:id/archive', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTerm(req.params.id, req, res))) return;
  try {
    const term = await archiveTerm(req.params.id);
    await audit({
      req,
      action: 'term.archive',
      entity: 'Term',
      entityId: term._id,
      termId: term._id,
      after: { status: term.status },
    });
    res.json({ success: true, data: term });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

// ── Tracks ────────────────────────────────────────────────────────────────────

router.post('/:id/tracks', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTerm(req.params.id, req, res))) return;
  const parsed = trackInputSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const track = await addTrack(req.params.id, parsed.data as any);
    await audit({
      req,
      action: 'term-track.create',
      entity: 'TermTrack',
      entityId: track._id,
      termId: track.termId,
      after: track.toJSON(),
    });
    res.status(201).json({ success: true, data: track });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.patch('/tracks/:trackId', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTrack(req.params.trackId, req, res))) return;
  const parsed = updateTrackSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const track = await updateTrack(req.params.trackId, parsed.data as any);
    await audit({
      req,
      action: 'term-track.update',
      entity: 'TermTrack',
      entityId: track._id,
      termId: track.termId,
      after: track.toJSON(),
    });
    res.json({ success: true, data: track });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.post('/tracks/:trackId/finalize', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTrack(req.params.trackId, req, res))) return;
  try {
    const track = await finalizeTrack(req.params.trackId);
    await audit({
      req,
      action: 'term-track.finalize',
      entity: 'TermTrack',
      entityId: track._id,
      termId: track.termId,
      after: { domLocked: track.domLocked, status: track.status },
    });
    res.json({ success: true, data: track });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

// D4 destructive path: the only way to "change" a locked DOM
router.post('/tracks/:trackId/archive', ...adminOrInstituteAdmin, asyncHandler(async (req: Request, res: Response) => {
  if (!(await assertOwnsTrack(req.params.trackId, req, res))) return;
  try {
    const track = await archiveTrack(req.params.trackId);
    await audit({
      req,
      action: 'term-track.archive',
      entity: 'TermTrack',
      entityId: track._id,
      termId: track.termId,
      after: { status: track.status },
    });
    res.json({ success: true, data: track });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

export default router;
