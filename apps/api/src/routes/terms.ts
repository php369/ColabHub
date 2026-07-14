import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { audit } from '../services/auditService';
import { ProjectType } from '../models/ProjectType';
import { StorageService } from '../services/storageService';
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
  getTrack,
} from '../services/termPlanService';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

/**
 * Admin Term Plan flow (P1, API-first — D3/D4):
 *   POST /terms → POST /terms/:id/tracks → PATCH /terms/tracks/:trackId (DOM/rules)
 *   → POST /terms/tracks/:trackId/finalize (locks the DOM forever)
 * Lifecycle: POST /terms/:id/activate, POST /terms/:id/archive.
 */

const router: Router = Router();

const adminOnly = [authenticate, authorize('admin')] as const;

// ── Validation schemas ────────────────────────────────────────────────────────

const createTermSchema = z.object({
  academicYear: z.string().regex(/^\d{4}(-\d{2,4})?$/, 'academicYear must look like "2026" or "2026-27"'),
  name: z.string().min(1).max(100),
  sequence: z.number().int().min(1),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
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

const texTemplateFieldSchema = z.object({
  key: z.string().min(1).max(50),
  label: z.string().min(1).max(200),
  minChars: z.number().int().min(0).optional(),
  maxChars: z.number().int().min(1).optional(),
  required: z.boolean().optional(),
}).strict();

const texTemplateSchema = z.object({
  templateUrl: z.string().url().max(2000).optional(),
  fields: z.array(texTemplateFieldSchema).max(50),
}).strict();

const templatesInputSchema = z.object({
  mom: texTemplateSchema.optional(),
  report: texTemplateSchema.optional(),
}).strict();

const trackInputSchemaWithTemplates = trackInputSchema.extend({
  templates: templatesInputSchema.optional(),
});

const updateTrackSchema = trackInputSchemaWithTemplates.partial();

const projectTypeSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9_-]+$/).max(20),
  label: z.string().min(1).max(100),
  active: z.boolean().optional(),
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

// ── Project types (admin-managed list — "IDP"/"UROP" are rows, not enums) ─────

router.get('/project-types', authenticate, asyncHandler(async (_req: Request, res: Response) => {
  const types = await ProjectType.find().sort({ code: 1 });
  res.json({ success: true, data: types });
}));

router.post('/project-types', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
  const parsed = projectTypeSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const existing = await ProjectType.findOne({ code: parsed.data.code.toUpperCase() });
  if (existing) {
    return res.status(409).json({
      success: false,
      error: { code: 'PROJECT_TYPE_EXISTS', message: `Project type ${parsed.data.code} already exists` },
    });
  }

  const projectType = await ProjectType.create(parsed.data);
  await audit({
    req,
    action: 'project-type.create',
    entity: 'ProjectType',
    entityId: projectType._id,
    after: projectType.toJSON(),
  });
  res.status(201).json({ success: true, data: projectType });
}));

router.patch('/project-types/:id', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
  const parsed = projectTypeSchema.partial().safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const projectType = await ProjectType.findById(req.params.id);
  if (!projectType) {
    return res.status(404).json({
      success: false,
      error: { code: 'PROJECT_TYPE_NOT_FOUND', message: 'Project type not found' },
    });
  }
  const before = projectType.toJSON();
  projectType.set(parsed.data);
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
  const terms = await listTerms(status);
  res.json({ success: true, data: terms });
}));

router.get('/:id', authenticate, asyncHandler(async (req: Request, res: Response) => {
  try {
    const { term, tracks } = await getTermWithTracks(req.params.id);
    res.json({ success: true, data: { ...term.toJSON(), tracks } });
  } catch (error) {
    if (!handleTermPlanError(res, error)) throw error;
  }
}));

router.post('/', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
  const parsed = createTermSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const term = await createTerm(parsed.data as import('../services/termPlanService').CreateTermInput);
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

router.post('/:id/activate', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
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

router.post('/:id/archive', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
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

router.post('/:id/tracks', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
  const parsed = trackInputSchemaWithTemplates.safeParse(req.body);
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

router.patch('/tracks/:trackId', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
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

router.post('/tracks/:trackId/finalize', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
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

// MoM/report .tex template upload (P2 stub — P4/P5 build the compile pipeline that
// consumes templateUrl). Allowed after finalize: templates aren't part of the D4-frozen DOM.
router.post(
  '/tracks/:trackId/templates/:kind/upload',
  ...adminOnly,
  upload.single('file'),
  asyncHandler(async (req: Request, res: Response) => {
    const kind = req.params.kind as 'mom' | 'report';
    if (kind !== 'mom' && kind !== 'report') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TEMPLATE_KIND', message: 'kind must be "mom" or "report"' },
      });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: { code: 'FILE_REQUIRED', message: 'A .tex file is required' } });
    }
    if (!req.file.originalname.toLowerCase().endsWith('.tex')) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_FILE_TYPE', message: 'Template must be a .tex file' } });
    }

    const track = await getTrack(req.params.trackId);
    if (!track) {
      return res.status(404).json({ success: false, error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' } });
    }

    try {
      const uploadResult = await StorageService.uploadFile(
        req.file.buffer,
        req.file.originalname,
        'track-templates',
        'application/x-tex'
      );

      const existing = (track.templates?.[kind]) ?? { fields: [] };
      const updated = await updateTrack(req.params.trackId, {
        templates: { ...track.templates, [kind]: { ...existing, templateUrl: uploadResult.url } },
      });

      await audit({
        req,
        action: 'term-track.template-upload',
        entity: 'TermTrack',
        entityId: updated._id,
        termId: updated.termId,
        after: { kind, templateUrl: uploadResult.url },
      });

      res.json({ success: true, data: updated });
    } catch (error) {
      if (!handleTermPlanError(res, error)) throw error;
    }
  })
);

// D4 destructive path: the only way to "change" a locked DOM
router.post('/tracks/:trackId/archive', ...adminOnly, asyncHandler(async (req: Request, res: Response) => {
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
