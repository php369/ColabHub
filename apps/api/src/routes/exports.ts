import express, { Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../middleware/auth';
import { rbacGuard } from '../middleware/rbac';
import { asyncHandler } from '../middleware/errorHandler';
import { requireTrackInInstitute } from '../middleware/instituteScopeGuard';
import { getInstituteIdForTrack, getInstituteByIdCached } from '../services/instituteService';
import { PanelService } from '../services/panelService';
import {
  buildRosterRows, ROSTER_COLUMNS,
  buildMarksExport,
  buildStudentRows, STUDENT_COLUMNS,
  buildFacultyRows, FACULTY_COLUMNS,
  buildGroupRows, GROUP_COLUMNS,
  buildProjectRows, PROJECT_COLUMNS,
  buildApplicationRows, APPLICATION_COLUMNS,
  buildWindowRows, WINDOW_COLUMNS,
  rowsToCsv, rowsToXlsx,
  exportFilename,
  ExportServiceError,
  ExportColumn,
} from '../services/exportService';

const router: express.Router = express.Router();
const EXPORT_ROLES = ['coordinator', 'admin', 'institute-admin'] as const;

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

function scopedInstituteId(req: Request): string | undefined {
  return req.user!.role === 'admin' ? (req.query.instituteId as string | undefined) : req.user!.instituteId;
}

/** Best-effort label for the filename prefix — falls back to a generic name rather than failing the export if the institute lookup comes up empty. */
async function instituteLabel(instituteId: string | null | undefined): Promise<string> {
  if (!instituteId) return 'institute';
  const institute = await getInstituteByIdCached(instituteId);
  return institute?.shortName || institute?.name || 'institute';
}

const trackIdFromParams = (req: Request) => req.params.trackId;

async function labelForTrack(trackId: string): Promise<string> {
  return instituteLabel(await getInstituteIdForTrack(trackId));
}

router.get('/roster/:trackId/csv', authenticate, rbacGuard(...EXPORT_ROLES), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const [rows, label] = await Promise.all([buildRosterRows(req.params.trackId), labelForTrack(req.params.trackId)]);
  sendCsv(res, exportFilename(label, 'roster', req.params.trackId.slice(-6), 'csv'), rowsToCsv(ROSTER_COLUMNS, rows));
}));

router.get('/roster/:trackId/xlsx', authenticate, rbacGuard(...EXPORT_ROLES), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const [rows, label] = await Promise.all([buildRosterRows(req.params.trackId), labelForTrack(req.params.trackId)]);
  const buffer = await rowsToXlsx('Roster', ROSTER_COLUMNS, rows);
  sendXlsx(res, exportFilename(label, 'roster', req.params.trackId.slice(-6), 'xlsx'), buffer);
}));

router.get('/marks/:trackId/csv', authenticate, rbacGuard(...EXPORT_ROLES), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  try {
    const [{ columns, rows }, label] = await Promise.all([buildMarksExport(req.params.trackId), labelForTrack(req.params.trackId)]);
    sendCsv(res, exportFilename(label, 'marks', req.params.trackId.slice(-6), 'csv'), rowsToCsv(columns, rows));
  } catch (error) {
    if (error instanceof ExportServiceError) {
      return res.status(404).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.get('/marks/:trackId/xlsx', authenticate, rbacGuard(...EXPORT_ROLES), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  try {
    const [{ columns, rows }, label] = await Promise.all([buildMarksExport(req.params.trackId), labelForTrack(req.params.trackId)]);
    const buffer = await rowsToXlsx('Marks', columns, rows);
    sendXlsx(res, exportFilename(label, 'marks', req.params.trackId.slice(-6), 'xlsx'), buffer);
  } catch (error) {
    if (error instanceof ExportServiceError) {
      return res.status(404).json({ success: false, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}));

router.get('/panels/:trackId/csv', authenticate, rbacGuard(...EXPORT_ROLES), requireTrackInInstitute(trackIdFromParams), asyncHandler(async (req: Request, res: Response) => {
  if (!validTrackId(req, res)) return;
  const [csv, label] = await Promise.all([PanelService.exportCsv(req.params.trackId, 'panels'), labelForTrack(req.params.trackId)]);
  sendCsv(res, exportFilename(label, 'panels', req.params.trackId.slice(-6), 'csv'), csv);
}));

async function sendInstitutePack(
  req: Request,
  res: Response,
  kind: string,
  columns: ExportColumn[],
  builder: (instituteId: string) => Promise<Record<string, unknown>[]>,
  format: 'csv' | 'xlsx',
) {
  const instituteId = scopedInstituteId(req);
  if (!instituteId) {
    return res.status(400).json({ success: false, error: { code: 'NO_INSTITUTE_SCOPE', message: 'instituteId is required' } });
  }
  const [rows, label] = await Promise.all([builder(instituteId), instituteLabel(instituteId)]);
  const filename = exportFilename(label, kind, undefined, format);
  if (format === 'csv') {
    sendCsv(res, filename, rowsToCsv(columns, rows));
    return;
  }
  const buffer = await rowsToXlsx(kind, columns, rows);
  sendXlsx(res, filename, buffer);
}

router.get('/students/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'students', STUDENT_COLUMNS, buildStudentRows, format);
}));

router.get('/faculty/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'faculty', FACULTY_COLUMNS, buildFacultyRows, format);
}));

router.get('/groups/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'groups', GROUP_COLUMNS, buildGroupRows, format);
}));

router.get('/projects/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'projects', PROJECT_COLUMNS, buildProjectRows, format);
}));

router.get('/applications/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'applications', APPLICATION_COLUMNS, buildApplicationRows, format);
}));

router.get('/windows/:format', authenticate, rbacGuard(...EXPORT_ROLES), asyncHandler(async (req: Request, res: Response) => {
  const format = req.params.format === 'xlsx' ? 'xlsx' : 'csv';
  await sendInstitutePack(req, res, 'term-windows', WINDOW_COLUMNS, buildWindowRows, format);
}));

export default router;
