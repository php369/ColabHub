import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import {
    createWindow,
    updateWindow,
    deleteWindow,
    deleteWindows,
    getWindowsByTrack,
    getActiveWindow,
    getUpcomingWindows,
    updateWindowStatuses
} from '../services/windowService';
import { Window } from '../models/Window';
import { audit } from '../services/auditService';
import { getInstituteIdForTrack } from '../services/instituteService';
import {
    assertWindowSchedulable,
    schedulingErrorResponse,
} from '../services/windowSchedulingService';
import { logger } from '../utils/logger';

/** G8: non-admin coordinators may only touch windows on their own institute's tracks. */
async function assertWindowOwnedByCaller(trackId: string, req: import('express').Request): Promise<boolean> {
  if (req.user!.role === 'admin') return true;
  const owningInstituteId = await getInstituteIdForTrack(trackId);
  return !!owningInstituteId && owningInstituteId === req.user!.instituteId;
}

const router: Router = Router();

/**
 * GET /api/windows
 * Get all windows (optionally filtered by project type)
 * Accessible by: all authenticated users
 */
router.get('/', authenticate, async (req, res) => {
    try {
        const { trackId } = req.query;

        let windows;
        if (trackId) {
            windows = await getWindowsByTrack(trackId as string);
        } else {
            const { Window } = await import('../models/Window');
            windows = await Window.find().sort({ startDate: 1 });
        }

        res.json({
            success: true,
            data: windows,
        });
    } catch (error) {
        logger.error('Error fetching windows:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'FETCH_WINDOWS_FAILED',
                message: 'Failed to fetch windows',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * GET /api/windows/active
 * Get active window for a specific type and project
 * Accessible by: all authenticated users
 */
router.get('/active', authenticate, async (req, res) => {
    try {
        const { windowType, trackId, componentKey } = req.query;

        if (!windowType || !trackId) {
            res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_PARAMETERS',
                    message: 'windowType and trackId are required',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        const window = await getActiveWindow(
            windowType as string,
            trackId as string,
            componentKey as string | undefined
        );

        res.json({
            success: true,
            data: window,
            isActive: !!window,
        });
    } catch (error) {
        logger.error('Error fetching active window:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'FETCH_ACTIVE_WINDOW_FAILED',
                message: 'Failed to fetch active window',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * GET /api/windows/upcoming
 * Get upcoming windows
 * Accessible by: all authenticated users
 */
router.get('/upcoming', authenticate, async (req, res) => {
    try {
        const { trackId, limit } = req.query;

        const windows = await getUpcomingWindows(
            trackId as string | undefined,
            limit ? parseInt(limit as string) : 5
        );

        res.json({
            success: true,
            data: windows,
        });
    } catch (error) {
        logger.error('Error fetching upcoming windows:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'FETCH_UPCOMING_WINDOWS_FAILED',
                message: 'Failed to fetch upcoming windows',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * POST /api/windows
 * Create a new window
 * Accessible by: coordinator only
 */
router.post('/', authenticate, authorize('coordinator', 'institute-admin'), async (req, res) => {
    try {
        const { windowType, trackId, componentKey, startDate, endDate } = req.body;

        if (!windowType || !trackId || !startDate || !endDate) {
            res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_REQUIRED_FIELDS',
                    message: 'windowType, trackId, startDate, and endDate are required',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        // Resolve the term from the track and validate the component key (P1)
        const { TermTrack } = await import('../models/TermTrack');
        const track = await TermTrack.findById(trackId);
        if (!track || !(await assertWindowOwnedByCaller(trackId, req))) {
            res.status(404).json({
                success: false,
                error: {
                    code: 'TRACK_NOT_FOUND',
                    message: 'Track not found',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }
        if (componentKey && !track.dom.components.some(c => c.key === componentKey)) {
            res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_COMPONENT_KEY',
                    message: `Component "${componentKey}" is not in this track's DOM`,
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        // Same scheduling rules as /control/windows — one shared validator.
        await assertWindowSchedulable({
            trackId: track._id,
            windowType,
            componentKey,
            startDate: new Date(startDate),
            endDate: new Date(endDate),
        });

        const window = await createWindow({
            windowType,
            termId: track.termId,
            trackId: track._id,
            componentKey,
            startDate: new Date(startDate),
            endDate: new Date(endDate),
            createdBy: req.user!.id as any,
        });

        res.status(201).json({
            success: true,
            data: window,
            message: 'Window created successfully',
        });
    } catch (error: any) {
        const scheduling = schedulingErrorResponse(error);
        if (scheduling) {
            res.status(scheduling.status).json(scheduling.body);
            return;
        }

        logger.error('Error creating window:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'CREATE_WINDOW_FAILED',
                message: 'Failed to create window',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * PUT /api/windows/:id
 * Update a window
 * Accessible by: coordinator only
 */
router.put('/:id', authenticate, authorize('coordinator', 'institute-admin'), async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;

        // Remove fields that shouldn't be updated directly
        delete updates._id;
        delete updates.createdBy;
        delete updates.createdAt;
        delete updates.updatedAt;

        const before = await Window.findById(id).lean();
        if (!before || !(await assertWindowOwnedByCaller(before.trackId.toString(), req))) {
            res.status(404).json({
                success: false,
                error: {
                    code: 'WINDOW_NOT_FOUND',
                    message: 'Window not found',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        // Date changes go through the shared scheduling rules. `previousRuns` is
        // never writable from here — only the /reopen action archives a run.
        delete updates.previousRuns;
        delete updates.isActive;

        const nextStart = updates.startDate ? new Date(updates.startDate) : before.startDate;
        const nextEnd = updates.endDate ? new Date(updates.endDate) : before.endDate;
        if (updates.startDate || updates.endDate) {
            await assertWindowSchedulable({
                windowId: id,
                trackId: before.trackId,
                windowType: before.windowType,
                componentKey: before.componentKey,
                startDate: nextStart,
                endDate: nextEnd,
            });
        }

        const window = await updateWindow(id, updates);

        if (!window) {
            res.status(404).json({
                success: false,
                error: {
                    code: 'WINDOW_NOT_FOUND',
                    message: 'Window not found',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        await audit({
            req,
            action: 'window.update',
            entity: 'Window',
            entityId: id,
            before,
            after: window.toJSON ? window.toJSON() : window,
            termId: (window as any).termId,
        });

        res.json({
            success: true,
            data: window,
            message: 'Window updated successfully',
        });
    } catch (error) {
        const scheduling = schedulingErrorResponse(error);
        if (scheduling) {
            res.status(scheduling.status).json(scheduling.body);
            return;
        }
        logger.error('Error updating window:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'UPDATE_WINDOW_FAILED',
                message: 'Failed to update window',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * DELETE /api/windows/bulk
 * Delete multiple windows
 * Accessible by: coordinator only
 */
router.delete('/bulk', authenticate, authorize('coordinator', 'institute-admin'), async (req, res) => {
    try {
        const { ids } = req.body;

        if (!Array.isArray(ids) || ids.length === 0) {
            res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_PARAMETERS',
                    message: 'ids must be a non-empty array',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        // G8: every window in the batch must belong to the caller's own institute.
        if (req.user!.role !== 'admin') {
            const targets = await Window.find({ _id: { $in: ids } }).select('trackId').lean();
            const ownedChecks = await Promise.all(
                targets.map(t => assertWindowOwnedByCaller(t.trackId.toString(), req))
            );
            if (targets.length !== ids.length || ownedChecks.some(owned => !owned)) {
                res.status(404).json({
                    success: false,
                    error: {
                        code: 'WINDOW_NOT_FOUND',
                        message: 'One or more windows not found',
                        timestamp: new Date().toISOString(),
                    },
                });
                return;
            }
        }

        const { deletedCount } = await deleteWindows(ids);

        res.json({
            success: true,
            data: { deletedCount },
            message: `Successfully deleted ${deletedCount} windows`,
        });
    } catch (error) {
        logger.error('Error bulk deleting windows:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'BULK_DELETE_FAILED',
                message: 'Failed to delete windows',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * DELETE /api/windows/:id
 * Delete a window
 * Accessible by: coordinator only
 */
router.delete('/:id', authenticate, authorize('coordinator', 'institute-admin'), async (req, res) => {
    try {
        const { id } = req.params;

        const existing = await Window.findById(id).select('trackId').lean();
        if (!existing || !(await assertWindowOwnedByCaller(existing.trackId.toString(), req))) {
            res.status(404).json({
                success: false,
                error: {
                    code: 'WINDOW_NOT_FOUND',
                    message: 'Window not found',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        const deleted = await deleteWindow(id);

        if (!deleted) {
            res.status(404).json({
                success: false,
                error: {
                    code: 'WINDOW_NOT_FOUND',
                    message: 'Window not found',
                    timestamp: new Date().toISOString(),
                },
            });
            return;
        }

        res.json({
            success: true,
            message: 'Window deleted successfully',
        });
    } catch (error) {
        logger.error('Error deleting window:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'DELETE_WINDOW_FAILED',
                message: 'Failed to delete window',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

/**
 * POST /api/windows/update-statuses
 * Manually trigger window status update
 * Accessible by: coordinator, admin
 */
router.post('/update-statuses', authenticate, authorize('coordinator', 'admin', 'institute-admin'), async (req, res) => {
    try {
        await updateWindowStatuses();

        res.json({
            success: true,
            message: 'Window statuses updated successfully',
        });
    } catch (error) {
        logger.error('Error updating window statuses:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'UPDATE_STATUSES_FAILED',
                message: 'Failed to update window statuses',
                timestamp: new Date().toISOString(),
            },
        });
    }
});

export default router;
