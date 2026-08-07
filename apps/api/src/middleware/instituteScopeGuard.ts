import { Request, Response, NextFunction } from 'express';
import { getInstituteIdForTrack } from '../services/instituteService';
import { logger } from '../utils/logger';

/**
 * G8: guards a `:trackId`-shaped route param against cross-institute access.
 * Admin is deliberately cross-institute (GD8) and always passes. Every other
 * role is pinned to `req.user.instituteId` — a mismatch 404s (not 403), same
 * "don't confirm existence" precedent as G4's `GET /terms/:id` gate, so a
 * crafted trackId from another institute can't even be distinguished from a
 * typo'd/nonexistent one.
 */
export function requireTrackInInstitute(getTrackId: (req: Request) => string | undefined) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.user?.role === 'admin') {
      next();
      return;
    }
    try {
      const trackId = getTrackId(req);
      if (!trackId) {
        next();
        return;
      }
      const instituteId = await getInstituteIdForTrack(trackId);
      if (!instituteId || instituteId !== req.user?.instituteId) {
        res.status(404).json({
          success: false,
          error: { code: 'TRACK_NOT_FOUND', message: 'Track not found', timestamp: new Date().toISOString() },
        });
        return;
      }
      next();
    } catch (error) {
      logger.error('Institute scope guard failed:', error);
      res.status(500).json({
        success: false,
        error: { code: 'INSTITUTE_SCOPE_CHECK_FAILED', message: 'Failed to verify track access', timestamp: new Date().toISOString() },
      });
    }
  };
}
