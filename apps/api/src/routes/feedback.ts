import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Feedback } from '../models';
import { authenticate } from '../middleware/auth';
import { logger } from '../utils/logger';

const router: Router = Router();

// Validation schemas (P0 hardening: every free-text field is length-capped)
const createFeedbackSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(5000),
  type: z.enum(['Bug Report', 'Feature Request', 'UI/UX Feedback', 'Performance Issue', 'General Feedback']),
  context: z.object({
    url: z.string().max(2000).optional(),
    browser: z.string().max(500).optional(),
    os: z.string().max(200).optional(),
    viewport: z.string().max(100).optional(),
    timestamp: z.string().max(100).optional(),
    appVersion: z.string().max(100).optional(),
    userEmail: z.string().max(320).optional(),
  }),
});

const updateFeedbackSchema = z.object({
  status: z.enum(['New', 'In Review', 'Planned', 'Fixed', 'Closed', 'Duplicate']).optional(),
  adminNotes: z.string().max(5000).optional(),
});

/**
 * @swagger
 * /api/v1/feedback:
 *   post:
 *     summary: Submit new feedback
 *     description: Submit bug reports, feature requests, or general feedback
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - description
 *               - type
 *               - context
 *             properties:
 *               title:
 *                 type: string
 *               description:
 *                 type: string
 *               type:
 *                 type: string
 *                 enum: [Bug Report, Feature Request, UI/UX Feedback, Performance Issue, General Feedback]
 *               context:
 *                 type: object
 *                 properties:
 *                   url:
 *                     type: string
 *                   browser:
 *                     type: string
 *                   os:
 *                     type: string
 *                   viewport:
 *                     type: string
 *                   timestamp:
 *                     type: string
 *                     format: date-time
 *                   appVersion:
 *                     type: string
 *                   userEmail:
 *                     type: string
 *     responses:
 *       201:
 *         description: Feedback submitted successfully
 *       400:
 *         description: Invalid input
 *       401:
 *         description: Unauthorized
 */
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const user = req.user;

    const parsed = createFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid feedback data',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
      });
    }
    const { title, description, type, context } = parsed.data;

    // Generate unique feedbackId: FB-${year}-${sequence}
    const year = new Date().getFullYear();
    const prefix = `FB-${year}-`;
    const latestFeedback = await Feedback.findOne({
      feedbackId: { $regex: `^FB-${year}-` }
    }).sort({ feedbackId: -1 });

    let sequence = 1;
    if (latestFeedback && latestFeedback.feedbackId) {
      const parts = latestFeedback.feedbackId.split('-');
      const lastSeq = parseInt(parts[2], 10);
      if (!isNaN(lastSeq)) {
        sequence = lastSeq + 1;
      }
    }
    const paddedSequence = String(sequence).padStart(4, '0');
    const feedbackId = `${prefix}${paddedSequence}`;

    const feedback = new Feedback({
      feedbackId,
      title,
      description,
      type,
      context,
      user: user?.id,
      instituteId: user?.instituteId,
    });

    await feedback.save();

    res.status(201).json({
      success: true,
      data: feedback,
      message: 'Feedback submitted successfully',
    });
  } catch (error) {
    logger.error('Error submitting feedback:', error);
    res.status(500).json({ error: 'Failed to submit feedback' });
  }
});

/**
 * @swagger
 * /api/v1/feedback:
 *   get:
 *     summary: Get feedback (Admin/Coordinator only)
 *     description: Retrieve all feedback submissions
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of feedback entries
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 */
router.get('/', authenticate, async (req: Request, res: Response) => {
  try {
    const user = req.user;

    // Check if user has permission to view all feedback
    if (!user || (user.role !== 'admin' && user.role !== 'coordinator')) {
      return res.status(403).json({ error: 'Not authorized to view feedback' });
    }

    // G7: a coordinator is tied to exactly one institute (GD8 — admin is the
    // only cross-institute role) and is auto-scoped here, not just offered a
    // filter — this was a real cross-tenant leak before this phase (any
    // coordinator saw every institute's feedback). Admin sees everything and
    // filters client-side (same pattern as the existing Type/Status/Version
    // filters), matching the "one more filter into the existing pattern"
    // premise this phase is scoped to.
    const query = user.role === 'admin' ? {} : { instituteId: user.instituteId };

    const feedback = await Feedback.find(query)
      .populate('user', 'name email role department')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: feedback,
      count: feedback.length,
    });
  } catch (error) {
    logger.error('Error fetching feedback:', error);
    res.status(500).json({ error: 'Failed to fetch feedback' });
  }
});

/**
 * @swagger
 * /api/v1/feedback/{id}:
 *   patch:
 *     summary: Update feedback status and admin notes (Admin/Coordinator only)
 *     description: Update status and/or adminNotes fields on a feedback entry
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Feedback MongoDB ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [New, In Review, Planned, Fixed, Closed, Duplicate]
 *               adminNotes:
 *                 type: string
 *     responses:
 *       200:
 *         description: Feedback updated successfully
 *       400:
 *         description: Invalid input
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Feedback not found
 */
router.patch('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const { id } = req.params;

    // Check if user has permission to update feedback
    if (!user || (user.role !== 'admin' && user.role !== 'coordinator')) {
      return res.status(403).json({ error: 'Not authorized to update feedback' });
    }

    const parsed = updateFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid feedback update',
        details: parsed.error.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
      });
    }
    const { status, adminNotes } = parsed.data;

    const feedback = await Feedback.findById(id);
    if (!feedback) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    if (status !== undefined) {
      feedback.status = status;
    }

    if (adminNotes !== undefined) {
      feedback.adminNotes = adminNotes;
    }

    await feedback.save();

    // Populate user details before returning
    await feedback.populate('user', 'name email role department');

    res.status(200).json({
      success: true,
      data: feedback,
      message: 'Feedback updated successfully',
    });
  } catch (error) {
    logger.error('Error updating feedback:', error);
    res.status(500).json({ error: 'Failed to update feedback' });
  }
});

export default router;
