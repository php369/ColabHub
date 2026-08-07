import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { requireTrackInInstitute } from '../middleware/instituteScopeGuard';
import {
  buildRosterRows, ROSTER_COLUMNS,
  buildMarksExport,
  rowsToCsv, rowsToXlsx,
  ExportServiceError,
} from '../services/exportService';

/**
 * Phase 8 export framework — roster + marks, CSV and XLSX. Coordinator +
 * admin. Column set for marks is DOM-driven (exportService.buildMarksExport);
 * roster columns are fixed (they're not DOM-shaped data).
 */
const router: express.Router = express.Router();

function validTrackId(req: Request, res: Response): boolean {
  if (!mongoose.Types.ObjectId.isValid(req.params.trackId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_TRACK_ID', message: 'Invalid track ID' } });
    return false;
  }
  return true;
}

function sendCsv(res: Response, filename: string, csv: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}

function sendXlsx(res: Response, filename: string, buffer: Buffer) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

const trackIdFromParams = (req: Request) => req.params.trackId;

router.get('/roster/:trackId/csv', authenticate, rbacGuard('coordinator', 'admin'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const rows = await buildRosterRows(req.params.trackId);
  sendCsv(res, `roster-${req.params.trackId}.csv`, rowsToCsv(ROSTER_COLUMNS, rows));
}));

router.get('/roster/:trackId/xlsx', authenticate, rbacGuard('coordinator', 'admin'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const rows = await buildRosterRows(req.params.trackId);
  const buffer = await rowsToXlsx('Roster', ROSTER_COLUMNS, rows);
  sendXlsx(res, `roster-${req.params.trackId}.xlsx`, buffer);
}));

router.get('/marks/:trackId/csv', authenticate, rbacGuard('coordinator', 'admin'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  try {
    const { columns, rows } = await buildMarksExport(req.params.trackId);
    sendCsv(res, `marks-${req.params.trackId}.csv`, rowsToCsv(columns, rows));
  } catch (error) {
    if (error instanceof ExportServiceError) {
      return res.status(404).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.get('/marks/:trackId/xlsx', authenticate, rbacGuard('coordinator', 'admin'), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  try {
    const { columns, rows } = await buildMarksExport(req.params.trackId);
    const buffer = await rowsToXlsx('Marks', columns, rows);
    sendXlsx(res, `marks-${req.params.trackId}.xlsx`, buffer);
  } catch (error) {
    if (error instanceof ExportServiceError) {
      return res.status(404).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

export default router;
