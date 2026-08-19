/**
 * M7 (docs/plan/MONETIZATION_PLAN.md) — GET /meetings/:id/mom/file streams from R2 instead of
 * buffering the full PDF into memory. Service-level: mocks StorageService (network boundary,
 * same convention as __tests__/p4/meetings.test.ts) and exercises getMomFileForUser directly, plus
 * a route-level pass proving the bytes actually reach the HTTP response via a real pipe.
 */
import mongoose from 'mongoose';
import { Readable } from 'stream';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { MeetingLog } from '../../models/MeetingLog';
import { generateAccessToken } from '../../services/jwtService';
import { getMomFileForUser, MeetingError } from '../../services/meetingService';
import { StorageService } from '../../services/storageService';

jest.mock('../../services/storageService', () => ({
  R2_URL_SCHEME: 'r2://',
  StorageService: {
    isObjectRef: (v: unknown) => typeof v === 'string' && v.startsWith('r2://'),
    keyFromRef: (v: string) => v.replace(/^r2:\/\//, ''),
    getObjectStream: jest.fn(),
  },
}));
const mockedGetObjectStream = StorageService.getObjectStream as jest.Mock;

describe('M7 — MoM file streaming', () => {
  const app = createApp();
  let faculty: any;
  let student: any;
  let outsider: any;

  beforeAll(async () => {
    await connectDatabase();
    faculty = await User.create({
      name: 'M7 Faculty', email: `m7-faculty-${Date.now()}@srmap.edu.in`,
      googleId: `g-m7-fac-${Date.now()}`, role: 'faculty', facultyId: `EMP${Math.floor(Math.random() * 1e6)}`,
    });
    student = await User.create({
      name: 'M7 Student', email: `m7-student-${Date.now()}@srmap.edu.in`,
      googleId: `g-m7-stu-${Date.now()}`, role: 'student', studentId: `AP2022${Math.floor(Math.random() * 1e6)}`,
    });
    outsider = await User.create({
      name: 'M7 Outsider', email: `m7-outsider-${Date.now()}@srmap.edu.in`,
      googleId: `g-m7-out-${Date.now()}`, role: 'student', studentId: `AP2022${Math.floor(Math.random() * 1e6)}`,
    });
  });

  afterAll(async () => {
    await User.deleteMany({ _id: { $in: [faculty._id, student._id, outsider._id] } });
    await mongoose.connection.close();
  });

  afterEach(async () => {
    await MeetingLog.deleteMany({ facultyId: faculty._id });
    mockedGetObjectStream.mockReset();
  });

  async function makeMeeting(overrides: Partial<Record<string, unknown>> = {}) {
    return MeetingLog.create({
      type: 'supervisor',
      termId: new mongoose.Types.ObjectId(),
      trackId: new mongoose.Types.ObjectId(),
      createdBy: faculty._id,
      facultyId: faculty._id,
      studentId: student._id,
      attendees: [{ studentId: student._id, present: true }],
      mode: 'online',
      meetingDate: new Date(),
      startedAt: new Date(),
      status: 'approved',
      momSignedPdfUrl: 'r2://mom/test-signed.pdf',
      ...overrides,
    });
  }

  it('returns a Readable stream (not a buffer) sourced from StorageService.getObjectStream', async () => {
    const fakeStream = Readable.from([Buffer.from('%PDF-1.4 fake bytes')]);
    mockedGetObjectStream.mockResolvedValueOnce({ stream: fakeStream, contentType: 'application/pdf', contentLength: 20 });

    const meeting = await makeMeeting();
    const file = await getMomFileForUser(meeting._id.toString(), student._id.toString(), 'signed');

    expect(file.stream).toBe(fakeStream);
    expect(file.contentType).toBe('application/pdf');
    expect(file.contentLength).toBe(20);
    expect(mockedGetObjectStream).toHaveBeenCalledWith('r2://mom/test-signed.pdf');
  });

  it('rejects a non-participant before ever calling StorageService (no stream opened for a denied request)', async () => {
    const meeting = await makeMeeting();
    await expect(getMomFileForUser(meeting._id.toString(), outsider._id.toString(), 'signed'))
      .rejects.toMatchObject({ code: 'NOT_AUTHORIZED' } satisfies Partial<MeetingError>);
    expect(mockedGetObjectStream).not.toHaveBeenCalled();
  });

  it('rejects when the requested variant has no PDF on file, without touching storage', async () => {
    const meeting = await makeMeeting({ momSignedPdfUrl: undefined, status: 'mom-submitted' });
    await expect(getMomFileForUser(meeting._id.toString(), student._id.toString(), 'signed'))
      .rejects.toMatchObject({ code: 'NOT_SUBMITTED' } satisfies Partial<MeetingError>);
    expect(mockedGetObjectStream).not.toHaveBeenCalled();
  });

  it('GET /meetings/:id/mom/file pipes the real bytes through to the HTTP response', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4 real piped bytes for the route-level check');
    mockedGetObjectStream.mockResolvedValueOnce({
      stream: Readable.from([pdfBytes]),
      contentType: 'application/pdf',
      contentLength: pdfBytes.length,
    });

    const meeting = await makeMeeting();
    const token = generateAccessToken({ userId: student._id.toString(), email: student.email, name: student.name, role: 'student' as any });

    const res = await request(app)
      .get(`/api/v1/meetings/${meeting._id}/mom/file`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-length']).toBe(String(pdfBytes.length));
    expect((res.body as Buffer).equals(pdfBytes)).toBe(true);
  });
});
