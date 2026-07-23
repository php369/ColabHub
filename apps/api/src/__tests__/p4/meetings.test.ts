/**
 * Phase 4 verification (MASTER_PLAN): meetings & MoM system — faculty-controlled
 * lifecycle (item 27), faculty-marked attendance split from leader MoM (item 12),
 * reschedule requests (item 10), internal student-only meetings with no MoM/
 * attendance surfaces (item 11), manual-upload MoM with a PAdES-signed approval
 * page (item 28, D20/D28), and the P3 MeetingRequest -> P4 MeetingLog bridge.
 *
 * StorageService is mocked — this is a service-level test and must not depend
 * on network access to the real R2 bucket. Signing itself is NOT mocked: a
 * real self-signed test certificate (see __tests__/utils/padesVerify.ts) signs
 * a real PDF via the real @signpdf/signpdf pipeline (D28/Phase 10 — replaces
 * the old pdf-lib-only visual stamp this comment used to describe), so these
 * tests also prove the signing pipeline produces a cryptographically valid PDF.
 */
import mongoose from 'mongoose';
import axios from 'axios';
import { PDFDocument } from 'pdf-lib';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { SigningCertificate } from '../../models/SigningCertificate';
import { TEST_SIGNING_CERT } from '../utils/testSigningCert';
import { verifyPadesSignature } from '../utils/padesVerify';
import forge from 'node-forge';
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
import { Window } from '../../models/Window';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack } from '../../services/termPlanService';
import { createGroup } from '../../services/groupService';
import { createMeetingRequest, respondMeetingRequest, respondCounterProposal } from '../../services/meetingRequestService';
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
import { StorageService } from '../../services/storageService';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

jest.mock('../../services/storageService', () => ({
  R2_URL_SCHEME: 'r2://',
  StorageService: {
    uploadFile: jest.fn(),
    downloadObject: jest.fn(),
    isObjectRef: (v: unknown) => typeof v === 'string' && v.startsWith('r2://'),
    keyFromRef: (v: string) => v.replace(/^r2:\/\//, ''),
  },
}));
const mockedUploadFile = StorageService.uploadFile as jest.Mock;

async function makeTestPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage();
  return Buffer.from(await doc.save());
}

let testPdfBytes: Buffer;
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
    testPdfBytes = await makeTestPdf();
    // jest.config has resetMocks: true — mock implementations must be (re)installed per test.
    mockedAxios.get.mockImplementation(async (url: string) => {
      if (url.endsWith('.pdf')) return { data: testPdfBytes };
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
      RescheduleRequest.deleteMany({}), MeetingRequest.deleteMany({}), SigningCertificate.deleteMany({}),
      Window.deleteMany({}),
    ]);
    // D28/Phase 10: the active SigningCertificate approveMom looks up — its p12/passphrase
    // come from MOM_SIGNING_CERT_P12_BASE64/PASSPHRASE, set in __tests__/setup.ts from the same
    // fixture, so signing runs for real against a matching key + DB record.
    await SigningCertificate.create({
      version: 1,
      fingerprintSha256: TEST_SIGNING_CERT.fingerprint,
      publicCertPem: TEST_SIGNING_CERT.pem,
      notBefore: TEST_SIGNING_CERT.notBefore,
      notAfter: TEST_SIGNING_CERT.notAfter,
      status: 'active',
    });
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

    // scheduleSupervisorMeeting/scheduleInternalMeeting gate on the application window having
    // opened for the track (hasWindowOpened('application', trackId), meetingService.ts:158/219)
    // — a real Window doc is required, not optional test scaffolding. createdBy is never read
    // back by hasWindowOpened, so a throwaway ObjectId is fine here.
    await Window.create({
      windowType: 'application',
      termId: track.termId,
      trackId: track._id,
      startDate: new Date(Date.now() - 86400000),
      endDate: new Date(Date.now() + 365 * 86400000),
      createdBy: new mongoose.Types.ObjectId(),
    });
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
  // MoM (item 28, D20): leader/solo uploads a PDF -> faculty approves with a
  // stamped signature page, or rejects with feedback
  // -------------------------------------------------------------------------

  it('rejects a non-PDF or oversized MoM upload', async () => {
    const faculty = await makeFaculty('Prof E');
    const leader = await makeStudent('Leader E');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online',
    });
    await endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
      { studentId: leader._id.toString(), present: true },
    ]);

    await expect(
      submitMom(meeting._id.toString(), leader._id.toString(), { buffer: Buffer.from('not a pdf'), mimetype: 'text/plain' }, undefined)
    ).rejects.toMatchObject({ code: 'INVALID_FILE_TYPE' });

    await expect(
      submitMom(meeting._id.toString(), leader._id.toString(), { buffer: Buffer.alloc(11 * 1024 * 1024), mimetype: 'application/pdf' }, undefined)
    ).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
  });

  it('full MoM cycle: leader-only upload -> non-leader forbidden -> faculty reject with feedback -> resubmit -> approve with a real PAdES signature', async () => {
    const faculty = await makeFaculty('Prof F');
    const leader = await makeStudent('Leader F');
    const member2 = await makeStudent('Member F2');
    const { project } = await makeAssignedGroupProject(faculty, leader, track, member2);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online',
    });

    const pdfFile = { buffer: testPdfBytes, mimetype: 'application/pdf' };

    // Can't upload the MoM before attendance is marked.
    await expect(submitMom(meeting._id.toString(), leader._id.toString(), pdfFile, undefined))
      .rejects.toMatchObject({ code: 'NOT_READY_FOR_MOM' });

    await endMeetingWithAttendance(meeting._id.toString(), faculty._id.toString(), [
      { studentId: leader._id.toString(), present: true },
      { studentId: member2._id.toString(), present: true },
    ]);

    // Only the group leader can submit.
    await expect(submitMom(meeting._id.toString(), member2._id.toString(), pdfFile, 'Discussed outcomes'))
      .rejects.toMatchObject({ code: 'NOT_GROUP_LEADER' });

    const submitted = await submitMom(meeting._id.toString(), leader._id.toString(), pdfFile, 'Discussed project outcomes');
    expect(submitted.status).toBe('mom-submitted');
    expect(submitted.momPdfUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(submitted.minutesOfMeeting).toBe('Discussed project outcomes');

    // Faculty rejection requires feedback.
    await expect(approveMom(meeting._id.toString(), faculty._id.toString(), false, undefined))
      .rejects.toMatchObject({ code: 'REJECTION_FEEDBACK_REQUIRED' });

    const rejected = await approveMom(meeting._id.toString(), faculty._id.toString(), false, 'Add more detail on outcomes');
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionReason).toBe('Add more detail on outcomes');

    // Resubmission is allowed after rejection.
    const resubmitted = await submitMom(meeting._id.toString(), leader._id.toString(), pdfFile, 'Reviewed code and discussed outcomes in depth.');
    expect(resubmitted.status).toBe('mom-submitted');

    const approved = await approveMom(meeting._id.toString(), faculty._id.toString(), true, undefined);
    expect(approved.status).toBe('approved');
    expect(approved.momSignedPdfUrl).toMatch(/^https:\/\/mock-storage\.test\//);
    expect(approved.momPdfSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(approved.signingCertificateId?.toString()).toBeTruthy();

    // Prove the buffer that got "uploaded" (mocked) is a real, independently-verifiable
    // PAdES signature — not just a status flip. D28/Phase 10 replaces the old pdf-lib visual
    // stamp this integration test used to check for.
    const signedCall = mockedUploadFile.mock.calls.find(([, filename]) => String(filename).startsWith('mom-signed-'));
    expect(signedCall).toBeTruthy();
    const signedBuffer = signedCall![0] as Buffer;
    const testCert = forge.pki.certificateFromPem(TEST_SIGNING_CERT.pem);
    const { messageDigestMatches, rsaSignatureValid } = verifyPadesSignature(signedBuffer, testCert);
    expect(messageDigestMatches).toBe(true);
    expect(rsaSignatureValid).toBe(true);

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

  // -------------------------------------------------------------------------
  // Follow-up fixes: internal meetings pre-assignment + notifications,
  // not-yet-started edit/cancel guard, faculty counter-proposals
  // -------------------------------------------------------------------------

  it('internal meetings can be scheduled before the group has an assigned project, and notify the other member', async () => {
    const leader = await makeStudent('Leader I');
    const member2 = await makeStudent('Member I2');
    await enroll(leader, track);
    await enroll(member2, track);
    const group = await createGroup({ leaderId: leader._id, trackId: track._id, groupName: 'NoProjectYet' });
    group.members.push(member2._id);
    await group.save();
    expect(group.assignedProjectId).toBeFalsy();

    const meeting = await scheduleInternalMeeting({
      createdBy: leader._id,
      meetingDate: new Date(Date.now() + 3600_000),
      mode: 'online',
    });
    expect(meeting.type).toBe('internal');
    expect(meeting.projectId).toBeFalsy();
    expect(meeting.groupId?.toString()).toBe(group._id.toString());

    // One row per enabled notification channel (in-app + email, per unmigrated
    // SystemConfig defaults) — assert at least one landed, not an exact count.
    const notified = await Notification.find({ userId: member2._id, templateKey: 'meeting.scheduled-internal' });
    expect(notified.length).toBeGreaterThanOrEqual(1);
    // The scheduler doesn't notify themselves.
    const selfNotified = await Notification.find({ userId: leader._id, templateKey: 'meeting.scheduled-internal' });
    expect(selfNotified.length).toBe(0);
  });

  it('editMeeting/cancelMeeting are blocked once the meeting has already started', async () => {
    const faculty = await makeFaculty('Prof I');
    const leader = await makeStudent('Leader J');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);

    const meeting = await scheduleSupervisorMeeting({
      scheduledBy: faculty._id, role: 'faculty', projectId: project._id,
      meetingDate: new Date(Date.now() - 60_000), mode: 'online', // already started
    });

    await expect(
      editMeeting(meeting._id.toString(), faculty._id.toString(), { mode: 'in-person', location: 'Cabin' })
    ).rejects.toMatchObject({ code: 'MEETING_IN_PAST' });

    await expect(
      cancelMeeting(meeting._id.toString(), faculty._id.toString(), 'too late')
    ).rejects.toMatchObject({ code: 'MEETING_IN_PAST' });
  });

  it('faculty counter-proposal: requiring approval waits for the student, immediate scheduling does not', async () => {
    const faculty = await makeFaculty('Prof J');
    const leader = await makeStudent('Leader K');
    const { project } = await makeAssignedGroupProject(faculty, leader, track);

    // Case 1: counter-proposal requiring approval — nothing scheduled until the student accepts.
    const request1 = await createMeetingRequest({
      requesterId: leader._id, trackId: track._id, facultyId: faculty._id, projectId: project._id,
      proposedSlots: [{ start: new Date(Date.now() + 3600_000) }],
    });
    const counterStart = new Date(Date.now() + 7200_000);
    const countered = await respondMeetingRequest({
      requestId: request1._id, facultyId: faculty._id, action: 'confirmed',
      counterSlot: { start: counterStart }, requiresApproval: true, mode: 'online', meetUrl: 'https://meet.google.com/xyz-abcd-efg',
    });
    expect(countered.status).toBe('counter-proposed');
    expect(countered.resultingMeetingId).toBeFalsy();

    await expect(
      respondCounterProposal({ requestId: request1._id, requesterId: faculty._id, action: 'accept' })
    ).rejects.toMatchObject({ code: 'NOT_INITIATOR' });

    const accepted = await respondCounterProposal({ requestId: request1._id, requesterId: leader._id, action: 'accept' });
    expect(accepted.status).toBe('confirmed');
    expect(accepted.resultingMeetingId).toBeTruthy();
    const bridgedMeeting = await MeetingLog.findById(accepted.resultingMeetingId);
    expect(bridgedMeeting!.meetingDate.getTime()).toBe(counterStart.getTime());
    expect(bridgedMeeting!.meetUrl).toBe('https://meet.google.com/xyz-abcd-efg');

    // Case 2: counter-proposal WITHOUT requiring approval — schedules immediately.
    const request2 = await createMeetingRequest({
      requesterId: leader._id, trackId: track._id, facultyId: faculty._id, projectId: project._id,
      proposedSlots: [{ start: new Date(Date.now() + 3600_000) }],
    });
    const immediateStart = new Date(Date.now() + 10800_000);
    const scheduledDirectly = await respondMeetingRequest({
      requestId: request2._id, facultyId: faculty._id, action: 'confirmed',
      counterSlot: { start: immediateStart }, requiresApproval: false,
    });
    expect(scheduledDirectly.status).toBe('confirmed');
    expect(scheduledDirectly.resultingMeetingId).toBeTruthy();
  });
});
