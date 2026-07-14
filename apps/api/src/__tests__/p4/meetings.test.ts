/**
 * Phase 4 verification (MASTER_PLAN): meetings & MoM system — faculty-controlled
 * lifecycle (item 27), faculty-marked attendance split from leader MoM (item 12),
 * reschedule requests (item 10), internal student-only meetings with no MoM/
 * attendance surfaces (item 11), the LaTeX MoM pipeline with signature approval
 * (item 28), and the P3 MeetingRequest -> P4 MeetingLog bridge.
 *
 * StorageService and the raw-template/signature-image fetch (axios.get) are
 * mocked — this is a service-level test and must not depend on network access
 * to the real Supabase bucket. compileLatex itself is NOT mocked: it runs the
 * real pdflatex fallback (verified present on this machine), so these tests
 * also prove the escaping + compile pipeline actually produces a PDF.
 */
import mongoose from 'mongoose';
import axios from 'axios';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { Application } from '../../models/Application';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { MeetingLog } from '../../models/MeetingLog';
import { RescheduleRequest } from '../../models/RescheduleRequest';
import { MeetingRequest } from '../../models/MeetingRequest';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack, updateTrack } from '../../services/termPlanService';
import { createGroup } from '../../services/groupService';
import { createMeetingRequest, respondMeetingRequest } from '../../services/meetingRequestService';
import {
  MeetingError,
  scheduleSupervisorMeeting,
  scheduleInternalMeeting,
  editMeeting,
  cancelMeeting,
  endMeetingWithAttendance,
  requestReschedule,
  respondReschedule,
  getMomContext,
  submitMom,
  approveMom,
} from '../../services/meetingService';
import { escapeLatex, renderTemplate } from '../../services/texCompileService';
import { StorageService } from '../../services/storageService';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

jest.mock('../../services/storageService', () => ({
  StorageService: { uploadFile: jest.fn() },
}));
const mockedUploadFile = StorageService.uploadFile as jest.Mock;

jest.setTimeout(30000); // real pdflatex compiles happen in this suite

const TEMPLATE_URL = 'https://mock-storage.test/templates/mom.tex';
const SIGNATURE_URL = 'https://mock-storage.test/signatures/prof-a.png';
// A minimal valid 1x1 transparent PNG — real bytes so \includegraphics can embed it.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
const TEX_TEMPLATE = String.raw`\documentclass{article}
\usepackage{graphicx}
\begin{document}
Meeting on {{meetingDate}} with {{facultyName}} for {{projectTitle}}.
Discussion: {{discussion}}
Attendance:
{{attendanceTable}}
Signed: {{signatureBlock}}
\end{document}`;

let seq = 0;

async function makeStudent(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`,
    department: 'Computer Science',
  });
}

async function makeFaculty(name: string): Promise<any> {
  return User.create({
    name,
    email: `${name.toLowerCase().replace(/\s/g, '_')}${++seq}@srmap.edu.in`,
    googleId: `google-${seq}-${Date.now()}`,
    role: 'faculty',
    facultyId: `2012${seq}`,
    department: 'Computer Science',
  });
}

async function enroll(user: any, track: ITermTrack): Promise<any> {
  return Enrollment.create({ userId: user._id, termId: track.termId, trackId: track._id });
}

async function makeAssignedGroupProject(faculty: any, leader: any, track: ITermTrack, member2?: any) {
  const project = await Project.create({
    projectId: `LISTING-${++seq}`,
    title: 'Test Project',
    brief: 'Brief',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: 'Computer Science',
    facultyId: faculty._id,
    facultyName: faculty.name,
    facultyIdNumber: faculty.facultyId,
    status: 'assigned',
  });

  await enroll(leader, track);
  const group = await createGroup({ leaderId: leader._id, trackId: track._id, groupName: 'G1' });
  if (member2) {
    await enroll(member2, track);
    group.members.push(member2._id);
  }
  group.assignedProjectId = project._id;
  group.status = 'approved';
  await group.save();

  return { project, group };
}

describe('P4 meetings & MoM system', () => {
  let track: ITermTrack;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    // jest.config has resetMocks: true — mock implementations must be (re)installed per test.
    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url === TEMPLATE_URL) return { data: TEX_TEMPLATE };
      if (url === SIGNATURE_URL) return { data: TINY_PNG };
      throw new Error(`Unexpected axios.get in test: ${url}`);
    });
    mockedUploadFile.mockImplementation(async (buffer: Buffer, filename: string) => ({
      url: `https://mock-storage.test/${filename}`,
      path: filename,
      size: buffer.length,
    }));

    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), Application.deleteMany({}),
      AuditLog.deleteMany({}), Notification.deleteMany({}), MeetingLog.deleteMany({}),
      RescheduleRequest.deleteMany({}), MeetingRequest.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteName: 'Test University',
      allowedEmailDomains: ['srmap.edu.in'],
      allowlistEmails: [],
    });
    invalidateSystemConfigCache();

    const projectType = await ProjectType.create({ code: 'UROP', label: 'UROP' });
    const term = await createTerm({
      academicYear: '2026-27',
      name: `Odd-${++seq}`,
      sequence: 1,
      startDate: new Date('2026-07-01'),
      endDate: new Date('2026-12-15'),
    });
    const draft = await addTrack(term._id.toString(), {
      projectTypeId: projectType._id.toString(),
      dom: {
        components: [{ key: 'cla-1', name: 'CLA-1', kind: 'internal', conductedMarks: 100, convertedWeight: 100, order: 1 }],
        gradingMode: 'internal-only',
      } as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 5, maxApplicationsPerStudent: 2 },
    });
    track = await finalizeTrack(draft._id.toString());
    // Templates aren't part of the D4-frozen DOM — editable post-finalize (P2).
    await updateTrack(track._id.toString(), {
      templates: {
        mom: {
          templateUrl: TEMPLATE_URL,
          fields: [{ key: 'discussion', label: 'Discussion', required: true, minChars: 3, maxChars: 2000 }],
        },
      },
    } as any);
    track = (await TermTrack.findById(track._id))!;
  });

  // -------------------------------------------------------------------------
  // Scheduling + faculty-controlled edit/cancel (item 27)
  // -------------------------------------------------------------------------

  it('faculty schedules a supervisor meeting for their group; can edit/cancel before start', async () => {
    const faculty = await makeFaculty('Prof A');
    const leader = await makeStudent('Leader A');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id,
      role: 'faculty',
      projectId: project._id,
      meetingDate: new Date(Date.now() + 3600_000),
      mode: 'online',
      meetUrl: 'https://meet.google.com/abc-defg-hij',
    });
    expect(meeting.status).toBe('scheduled');
    expect(meeting.attendees.length).toBe(1);

    const newDate = new Date(Date.now() + 7200_000);
    const edited = await editMeeting(meeting._id.toString(), faculty._id.toString(), { meetingDate: newDate });
    expect(edited.meetingDate.getTime()).toBe(newDate.getTime());

    await expect(
      editMeeting(meeting._id.toString(), leader._id.toString(), { meetingDate: newDate })
    ).rejects.toMatchObject({ code: 'NOT_AUTHORIZED' });

    const cancelled = await cancelMeeting(meeting._id.toString(), faculty._id.toString(), 'clash');
    expect(cancelled.status).toBe('cancelled');

    await expect(
      editMeeting(meeting._id.toString(), faculty._id.toString(), { meetingDate: newDate })
    ).rejects.toMatchObject({ code: 'NOT_EDITABLE' });

    const auditActions = (await AuditLog.find({ entity: 'MeetingLog' })).map(a => a.action);
    expect(auditActions).toEqual(expect.arrayContaining(['meeting.schedule', 'meeting.edit', 'meeting.cancel']));
  });

  it('internal meetings are student-scoped, skip attendance/MoM, and are only editable by their creator', async () => {
    const faculty = await makeFaculty('Prof B');
    const leader = await makeStudent('Leader B');
    const member2 = await makeStudent('Member B2');
    await makeAssignedGroupProject(faculty, leader, track, member2);

    const meeting = await scheduleInternalMeeting({
      createdBy: leader._id,
      meetingDate: new Date(Date.now() + 3600_000),
      mode: 'online',
    });
    expect(meeting.type).toBe('internal');
    expect(meeting.facultyId).toBeUndefined();
    expect(meeting.attendees.length).toBe(2);

    await expect(
      endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [])
    ).rejects.toMatchObject({ code: 'NOT_SUPERVISOR_MEETING' });

    await expect(
      getMomContext(meeting._id.toString(), leader._id.toString())
    ).rejects.toMatchObject({ code: 'NOT_SUPERVISOR_MEETING' });

    await expect(
      editMeeting(meeting._id.toString(), member2._id.toString(), { mode: 'in-person' })
    ).rejects.toMatchObject({ code: 'NOT_AUTHORIZED' });

    const cancelled = await cancelMeeting(meeting._id.toString(), leader._id.toString(), 'not needed');
    expect(cancelled.status).toBe('cancelled');
  });

  // -------------------------------------------------------------------------
  // End meeting + mandatory faculty-marked attendance (item 12)
  // -------------------------------------------------------------------------

  it('only faculty can end a meeting and attendance must cover every attendee; leader never sets attendance', async () => {
    const faculty = await makeFaculty('Prof C');
    const leader = await makeStudent('Leader C');
    const member2 = await makeStudent('Member C2');
    const { project } = await makeAssignedGroupProject(faculty, leader, track, member2);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online',
    });

    await expect(
      endMeetingWithAttendance(meeting._id.toString(), leader._id.toString(), [
        { studentId: leader._id.toString(), present: true },
        { studentId: member2._id.toString(), present: true },
      ])
    ).rejects.toMatchObject({ code: 'NOT_AUTHORIZED' });

    await expect(
      endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
        { studentId: leader._id.toString(), present: true },
      ])
    ).rejects.toMatchObject({ code: 'INCOMPLETE_ATTENDANCE' });

    const ended = await endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
      { studentId: leader._id.toString(), present: true },
      { studentId: member2._id.toString(), present: false },
    ]);
    expect(ended.status).toBe('ended');
    expect(ended.attendanceMarkedBy?.toString()).toBe(faculty._id.toString());
    expect(ended.attendees.find(a => a.studentId.toString() === member2._id.toString())?.present).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Reschedule (item 10) — original time stands until faculty approves
  // -------------------------------------------------------------------------

  it('reschedule request does not move the meeting until faculty approves; decline leaves it untouched', async () => {
    const faculty = await makeFaculty('Prof D');
    const leader = await makeStudent('Leader D');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);

    const originalDate = new Date(Date.now() + 3600_000);
    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id, meetingDate: originalDate, mode: 'online',
    });

    const proposedStart = new Date(Date.now() + 7200_000);
    const request = await requestReschedule({
      meetingId: meeting._id.toString(), requestedBy: leader._id.toString(),
      reason: 'clash with another class', proposedSlot: { start: proposedStart },
    });
    expect(request.status).toBe('pending');

    const stillOriginal = await MeetingLog.findById(meeting._id);
    expect(stillOriginal!.meetingDate.getTime()).toBe(originalDate.getTime());

    const declined = await respondReschedule(request._id.toString(), faculty._id.toString(), 'declined', 'cannot move');
    expect(declined.status).toBe('declined');
    const afterDecline = await MeetingLog.findById(meeting._id);
    expect(afterDecline!.meetingDate.getTime()).toBe(originalDate.getTime());

    const request2 = await requestReschedule({
      meetingId: meeting._id.toString(), requestedBy: leader._id.toString(),
      reason: 'clash again', proposedSlot: { start: proposedStart },
    });
    const approved = await respondReschedule(request2._id.toString(), faculty._id.toString(), 'approved', undefined);
    expect(approved.status).toBe('approved');
    const afterApprove = await MeetingLog.findById(meeting._id);
    expect(afterApprove!.meetingDate.getTime()).toBe(proposedStart.getTime());
  });

  // -------------------------------------------------------------------------
  // MoM pipeline (item 28): escape -> compile -> submit -> approve/reject
  // -------------------------------------------------------------------------

  it('escapeLatex neutralizes LaTeX-special characters used for injection in a single pass (no double-escaping)', () => {
    expect(escapeLatex('\\end{document} 100% & #1 $x_i^2$ {a}')).toBe(
      '\\textbackslash{}end\\{document\\} 100\\% \\& \\#1 \\$x\\_i\\textasciicircum{}2\\$ \\{a\\}'
    );
  });

  it('renderTemplate only substitutes declared {{tokens}}, leaving the rest of the template untouched', () => {
    const out = renderTemplate('A {{x}} B {{y}} C', { x: '1' });
    expect(out).toBe('A 1 B  C');
  });

  it('rejects MoM submission when the track has no mom template configured', async () => {
    const faculty = await makeFaculty('Prof E');
    const leader = await makeStudent('Leader E');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);
    await updateTrack(track._id.toString(), { templates: {} } as any);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online',
    });
    await endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
      { studentId: leader._id.toString(), present: true },
    ]);

    await expect(submitMom(meeting._id.toString(), leader._id.toString(), { discussion: 'x'.repeat(10) }))
      .rejects.toMatchObject({ code: 'MOM_TEMPLATE_NOT_CONFIGURED' });
  });

  it('full MoM cycle: leader-only submit (validated fields) -> non-leader forbidden -> faculty reject with feedback -> resubmit -> approve with signature', async () => {
    const faculty = await makeFaculty('Prof F');
    await User.findByIdAndUpdate(faculty._id, { signatureUrl: SIGNATURE_URL });
    const leader = await makeStudent('Leader F');
    const member2 = await makeStudent('Member F2');
    const { project } = await makeAssignedGroupProject(faculty, leader, track, member2);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online',
    });

    // Can't submit MoM before attendance is marked.
    await expect(submitMom(meeting._id.toString(), leader._id.toString(), { discussion: 'x'.repeat(10) }))
      .rejects.toMatchObject({ code: 'NOT_READY_FOR_MOM' });

    await endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
      { studentId: leader._id.toString(), present: true },
      { studentId: member2._id.toString(), present: true },
    ]);

    // Required-field + min-length validation from the track's field spec.
    await expect(submitMom(meeting._id.toString(), leader._id.toString(), {}))
      .rejects.toMatchObject({ code: 'MOM_FIELD_REQUIRED' });
    await expect(submitMom(meeting._id.toString(), leader._id.toString(), { discussion: 'hi' }))
      .rejects.toMatchObject({ code: 'MOM_FIELD_TOO_SHORT' });

    // Only the group leader can submit — an injection attempt in the field must
    // not break the compile (escapeLatex neutralizes it before it reaches the template).
    const injectionAttempt = 'Reviewed code \\end{document}\\input{/etc/passwd} 100% done & #1 $done$';
    await expect(submitMom(meeting._id.toString(), member2._id.toString(), { discussion: injectionAttempt }))
      .rejects.toMatchObject({ code: 'NOT_GROUP_LEADER' });

    const submitted = await submitMom(meeting._id.toString(), leader._id.toString(), { discussion: injectionAttempt });
    expect(submitted.status).toBe('mom-submitted');
    expect(submitted.momPdfUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(submitted.momTexUrl).toBeTruthy();
    expect(submitted.minutesOfMeeting).toContain('Discussion');

    // Faculty rejection requires feedback.
    await expect(approveMom(meeting._id.toString(), faculty._id.toString(), false, undefined))
      .rejects.toMatchObject({ code: 'REJECTION_FEEDBACK_REQUIRED' });

    const rejected = await approveMom(meeting._id.toString(), faculty._id.toString(), false, 'Add more detail on outcomes');
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionReason).toBe('Add more detail on outcomes');

    // Resubmission is allowed after rejection.
    const resubmitted = await submitMom(meeting._id.toString(), leader._id.toString(), { discussion: 'Reviewed code and discussed outcomes in depth.' });
    expect(resubmitted.status).toBe('mom-submitted');

    const approved = await approveMom(meeting._id.toString(), faculty._id.toString(), true, undefined);
    expect(approved.status).toBe('approved');
    expect(approved.momSignedPdfUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(approved.momSignedTexUrl).toBeTruthy();

    const auditActions = (await AuditLog.find({ entity: 'MeetingLog', action: { $regex: '^meeting.mom' } })).map(a => a.action);
    expect(auditActions).toEqual(expect.arrayContaining(['meeting.mom-submit', 'meeting.mom-reject', 'meeting.mom-approve']));
  });

  // -------------------------------------------------------------------------
  // P3 MeetingRequest -> P4 MeetingLog bridge
  // -------------------------------------------------------------------------

  it('confirming a P3 meeting request bridges into a full MeetingLog when a project can be resolved', async () => {
    const faculty = await makeFaculty('Prof G');
    const leader = await makeStudent('Leader G');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);
    await enroll(leader, track).catch(() => undefined); // already enrolled by helper; ignore dup

    const request = await createMeetingRequest({
      requesterId: leader._id,
      trackId: track._id,
      facultyId: faculty._id,
      projectId: project._id,
      proposedSlots: [{ start: new Date(Date.now() + 3600_000) }],
    });

    const confirmed = await respondMeetingRequest({
      requestId: request._id, facultyId: faculty._id, action: 'confirmed', slotIndex: 0,
    });
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.resultingMeetingId).toBeTruthy();

    const meeting = await MeetingLog.findById(confirmed.resultingMeetingId);
    expect(meeting).not.toBeNull();
    expect(meeting!.meetingRequestId?.toString()).toBe(request._id.toString());
    expect(meeting!.status).toBe('scheduled');
  });

  it('confirming a meeting request with no resolvable project does not throw and leaves resultingMeetingId unset', async () => {
    const faculty = await makeFaculty('Prof H');
    const student = await makeStudent('Student H');
    await enroll(student, track);

    const request = await createMeetingRequest({
      requesterId: student._id,
      trackId: track._id,
      facultyId: faculty._id,
      proposedSlots: [{ start: new Date(Date.now() + 3600_000) }],
    });

    const confirmed = await respondMeetingRequest({
      requestId: request._id, facultyId: faculty._id, action: 'confirmed', slotIndex: 0,
    });
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.resultingMeetingId).toBeFalsy();
  });
});
