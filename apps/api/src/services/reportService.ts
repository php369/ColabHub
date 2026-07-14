import mongoose from 'mongoose';
import axios from 'axios';
import { TermTrack, ITermTrack, IDomComponent } from '../models/TermTrack';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { Submission, ISubmission } from '../models/Submission';
import { GroupSubmission, IGroupSubmission } from '../models/GroupSubmission';
import { GroupSubmissionService } from './groupSubmissionService';
import { isWindowActive } from './windowService';
import { escapeLatex, renderTemplate, compileLatex } from './texCompileService';
import { StorageService } from './storageService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { logger } from '../utils/logger';

/**
 * LaTeX report pipeline (P5, item 29): admin's report .tex template + field spec
 * (from the track's DOM config) -> student form -> compiled PDF + .tex, both
 * stored with the submission. Mirrors P4's MoM pipeline (meetingService.ts)
 * exactly, but the "document" being produced is the submission's report
 * artifact rather than a MeetingLog field.
 */

export class ReportError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'ReportError';
  }
}

const RESERVED_FIELD_KEYS = new Set(['studentName', 'groupName', 'projectTitle', 'componentName', 'submissionDate']);

export interface ReportSubject {
  trackId: string;
  componentKey: string;
  groupId?: string;
  studentId?: string;
  requesterId: string;
}

interface ResolvedContext {
  track: ITermTrack;
  component: IDomComponent;
  templateUrl: string;
  fields: Array<{ key: string; label: string; minChars?: number; maxChars?: number; required?: boolean }>;
  groupName: string;
  projectTitle: string;
  submitterName: string;
}

async function resolveContext(subject: ReportSubject): Promise<ResolvedContext> {
  if (!mongoose.Types.ObjectId.isValid(subject.trackId)) {
    throw new ReportError('TRACK_NOT_FOUND', 'Track not found');
  }
  const track = await TermTrack.findById(subject.trackId);
  if (!track) throw new ReportError('TRACK_NOT_FOUND', 'Track not found');

  const component = track.dom.components.find(c => c.key === subject.componentKey);
  if (!component) throw new ReportError('COMPONENT_NOT_FOUND', `Unknown assessment component "${subject.componentKey}" for this track`);

  const template = track.templates?.report;
  if (!template?.templateUrl) {
    throw new ReportError('REPORT_TEMPLATE_NOT_CONFIGURED', "This track's report template has not been set up by the admin yet");
  }

  let groupName = '';
  let projectTitle = '';
  let submitterName = '';

  if (subject.groupId) {
    const group = await Group.findById(subject.groupId).populate('assignedProjectId', 'title');
    if (!group) throw new ReportError('GROUP_NOT_FOUND', 'Group not found');
    const isMember = group.members.some((m: mongoose.Types.ObjectId) => m.toString() === subject.requesterId);
    if (!isMember) throw new ReportError('NOT_AUTHORIZED', 'You are not a member of this group');
    if (group.leaderId.toString() !== subject.requesterId) {
      throw new ReportError('NOT_GROUP_LEADER', 'Only the group leader can submit the report');
    }
    groupName = group.groupName || group.groupCode;
    projectTitle = (group.assignedProjectId as any)?.title ?? '';
    submitterName = (await User.findById(subject.requesterId).select('name'))?.name ?? '';
  } else if (subject.studentId) {
    if (subject.studentId !== subject.requesterId) {
      throw new ReportError('NOT_AUTHORIZED', 'You can only submit your own report');
    }
    const student = await User.findById(subject.studentId).select('name');
    submitterName = student?.name ?? '';
    const enrollment = await Enrollment.findOne({ userId: subject.studentId, trackId: subject.trackId, status: 'active' });
    if (enrollment?.projectId) {
      const project = await Project.findById(enrollment.projectId).select('title');
      projectTitle = project?.title ?? '';
    }
  } else {
    throw new ReportError('MISSING_SUBJECT', 'Either groupId or studentId is required');
  }

  return { track, component, templateUrl: template.templateUrl, fields: template.fields, groupName, projectTitle, submitterName };
}

function validateReportFields(fields: ResolvedContext['fields'], values: Record<string, string>): void {
  for (const spec of fields) {
    const value = values[spec.key] ?? '';
    if (spec.required && !value.trim()) {
      throw new ReportError('REPORT_FIELD_REQUIRED', `"${spec.label}" is required`);
    }
    if (spec.minChars && value.trim().length > 0 && value.trim().length < spec.minChars) {
      throw new ReportError('REPORT_FIELD_TOO_SHORT', `"${spec.label}" must be at least ${spec.minChars} characters`);
    }
    if (spec.maxChars && value.length > spec.maxChars) {
      throw new ReportError('REPORT_FIELD_TOO_LONG', `"${spec.label}" must be at most ${spec.maxChars} characters`);
    }
  }
}

async function buildRenderedTex(ctx: ResolvedContext, fieldValues: Record<string, string>): Promise<string> {
  const { data: templateSource } = await axios.get<string>(ctx.templateUrl, { responseType: 'text', transformResponse: [(d) => d] });

  const escapedValues: Record<string, string> = {
    studentName: escapeLatex(ctx.submitterName),
    groupName: escapeLatex(ctx.groupName),
    projectTitle: escapeLatex(ctx.projectTitle),
    componentName: escapeLatex(ctx.component.name),
    submissionDate: escapeLatex(new Date().toDateString()),
  };
  for (const spec of ctx.fields) {
    if (RESERVED_FIELD_KEYS.has(spec.key)) continue;
    escapedValues[spec.key] = escapeLatex(fieldValues[spec.key] ?? '');
  }

  return renderTemplate(templateSource, escapedValues);
}

export async function getReportContext(subject: ReportSubject) {
  const ctx = await resolveContext(subject);
  return {
    trackId: ctx.track._id,
    componentKey: ctx.component.key,
    componentName: ctx.component.name,
    fields: ctx.fields,
  };
}

export async function previewReport(subject: ReportSubject, fieldValues: Record<string, string>): Promise<Buffer> {
  const ctx = await resolveContext(subject);
  validateReportFields(ctx.fields, fieldValues);
  const tex = await buildRenderedTex(ctx, fieldValues);
  const { pdf } = await compileLatex(tex);
  return pdf;
}

export interface SubmitReportPayload {
  githubUrl: string;
  presentationUrl?: string;
  comments?: string;
  fieldValues: Record<string, string>;
}

/**
 * Compiles the report and creates the underlying Submission (solo) or
 * GroupSubmission (group) document with the PDF + .tex URLs attached — the
 * LaTeX pipeline's "submit" is the submission act itself, mirroring the
 * existing raw-file-upload create flow it replaces for tracks that configure
 * a report template.
 */
export async function submitReport(
  subject: ReportSubject,
  payload: SubmitReportPayload,
  actor: AuditActor,
  requestMeta: { ipAddress: string; userAgent: string }
): Promise<ISubmission | IGroupSubmission> {
  const ctx = await resolveContext(subject);
  validateReportFields(ctx.fields, payload.fieldValues);

  const windowOpen = await isWindowActive('submission', subject.trackId, subject.componentKey);
  if (!windowOpen) {
    throw new ReportError('WINDOW_CLOSED', 'The submission window is currently closed for this component');
  }

  const tex = await buildRenderedTex(ctx, payload.fieldValues);
  const { pdf } = await compileLatex(tex);

  const idSeed = subject.groupId ?? subject.studentId ?? subject.requesterId;
  const [pdfUpload, texUpload] = await Promise.all([
    StorageService.uploadFile(pdf, `report-${idSeed}-${subject.componentKey}.pdf`, 'report', 'application/pdf'),
    StorageService.uploadFile(Buffer.from(tex, 'utf8'), `report-${idSeed}-${subject.componentKey}.tex`, 'report', 'application/x-tex'),
  ]);

  let result: ISubmission | IGroupSubmission;
  if (subject.groupId) {
    result = await GroupSubmissionService.createGroupSubmission({
      groupId: subject.groupId,
      componentKey: subject.componentKey,
      githubUrl: payload.githubUrl,
      presentationUrl: payload.presentationUrl,
      comments: payload.comments,
      submittedBy: subject.requesterId,
      reportFile: { url: pdfUpload.url, name: `report-${subject.componentKey}.pdf`, size: pdfUpload.size, contentType: 'application/pdf', storagePath: pdfUpload.path },
      reportTexUrl: texUpload.url,
      metadata: requestMeta,
    });
  } else {
    const { SubmissionService } = await import('./submissionService');
    result = await SubmissionService.createSubmission({
      studentId: subject.studentId!,
      trackId: subject.trackId,
      componentKey: subject.componentKey,
      githubUrl: payload.githubUrl,
      presentationUrl: payload.presentationUrl,
      comments: payload.comments,
      submittedBy: subject.requesterId,
      reportFile: { url: pdfUpload.url, name: `report-${subject.componentKey}.pdf`, size: pdfUpload.size, contentType: 'application/pdf', storagePath: pdfUpload.path },
      reportTexUrl: texUpload.url,
      metadata: requestMeta,
    });
  }

  await audit({
    actor,
    action: 'submission.report-generate',
    entity: subject.groupId ? 'GroupSubmission' : 'Submission',
    entityId: result._id,
    termId: ctx.track.termId,
  });

  const facultyId = subject.groupId
    ? (await Group.findById(subject.groupId).select('assignedFacultyId'))?.assignedFacultyId
    : (await Enrollment.findOne({ userId: subject.studentId, trackId: subject.trackId, status: 'active' }))?.facultyId;
  if (facultyId) {
    await sendNotification({
      userId: facultyId,
      templateKey: 'submission.report-submitted',
      data: { componentName: ctx.component.name },
    }).catch((error) => logger.warn('Failed to notify faculty of report submission:', error));
  }

  return result;
}
