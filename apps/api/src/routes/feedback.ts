import { Router, Request, Response } from 'express';
import { Feedback } from '../models';
import { authenticate } from '../middleware/auth';
import { logger } from '../utils/logger';

const router: Router = Router();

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
    const { title, description, type, context } = req.body;
    const user = req.user;

    if (!title || !description || !type || !context) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const feedback = new Feedback({
      title,
      description,
      type,
      context,
      user: user?.id,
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

    const feedback = await Feedback.find()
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

export default router;
