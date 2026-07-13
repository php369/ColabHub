import { Request, Response, NextFunction } from 'express';
import { isWindowActive } from '../services/windowService';
import { IWindow } from '../models/Window';
import { logger } from '../utils/logger';

/**
 * Window-based access control (P1: keyed by track + DOM component, not enums).
 * @param windowType - Type of window to check
 * @param getTrackId - Function to extract the TermTrack id from the request
 * @param getComponentKey - Optional function to extract the DOM component key
 */
export function requireActiveWindow(
  windowType: IWindow['windowType'],
  getTrackId: (req: Request) => string | undefined,
  getComponentKey?: (req: Request) => string | undefined
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const trackId = getTrackId(req);
      const componentKey = getComponentKey ? getComponentKey(req) : undefined;

      if (!trackId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_TRACK_ID',
            message: 'Track ID is required',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      const active = await isWindowActive(windowType, trackId, componentKey);

      if (!active) {
        const windowName = componentKey
          ? `${windowType} (${componentKey})`
          : windowType;

        logger.warn(`Window enforcement failed: ${windowName} for track ${trackId} is not active`);

        res.status(423).json({
          success: false,
          error: {
            code: 'WINDOW_CLOSED',
            message: `The ${windowName} window is currently closed for this track`,
            details: {
              windowType,
              trackId,
              componentKey,
            },
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      next();
    } catch (error) {
      logger.error('Window enforcement error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'WINDOW_CHECK_FAILED',
          message: 'Failed to verify window status',
          timestamp: new Date().toISOString(),
        },
      });
    }
  };
}

const trackIdFromRequest = (req: Request): string | undefined =>
  req.body.trackId || req.params.trackId || (req.query.trackId as string | undefined);

const componentKeyFromRequest = (req: Request): string | undefined =>
  req.body.componentKey || req.params.componentKey || (req.query.componentKey as string | undefined);

/** Proposal window guard — expects trackId in body/params/query */
export const requireProposalWindow = requireActiveWindow('proposal', trackIdFromRequest);

/** Application window guard — expects trackId in body/params/query */
export const requireApplicationWindow = requireActiveWindow('application', trackIdFromRequest);

/** Submission window guard — expects trackId + componentKey */
export const requireSubmissionWindow = requireActiveWindow(
  'submission',
  trackIdFromRequest,
  componentKeyFromRequest
);

/** Assessment window guard — expects trackId + componentKey */
export const requireAssessmentWindow = requireActiveWindow(
  'assessment',
  trackIdFromRequest,
  componentKeyFromRequest
);

/** Grade release window guard — expects trackId */
export const requireGradeReleaseWindow = requireActiveWindow('grade_release', trackIdFromRequest);

/**
 * Enforce window access for any window type
 */
export const enforceWindow = requireActiveWindow;

/**
 * Enforce window access for any window type (alias)
 */
export const enforceAnyWindow = requireActiveWindow;

/**
 * Get window status for a specific window type and track
 */
export async function getWindowStatus(
  windowType: IWindow['windowType'],
  trackId: string,
  componentKey?: string
): Promise<boolean> {
  try {
    return await isWindowActive(windowType, trackId, componentKey);
  } catch (error) {
    logger.error('Failed to get window status:', error);
    return false;
  }
}
