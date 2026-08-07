/**
 * Phase 6 verification (MASTER_PLAN): the external evaluation engine (D8/D9).
 *
 * Runs the phase's own verification scenario: ~30 faculty + ~40 evaluable units
 * -> tier-based formation produces seniority-correct panels; auto-assignment
 * distributes equally with zero self-evaluation conflicts (asserted
 * programmatically via findSelfEvaluationConflicts); 3 panelist marks average
 * into the external DOM component; students see nothing pre-publish and their
 * panel + date + slot post-publish; post-publish edits are admin-only.
 */
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database';
import { SystemConfig } from '../../models/SystemConfig';
import { User } from '../../models/User';
import { ProjectType } from '../../models/ProjectType';
import { Term } from '../../models/Term';
import { TermTrack, ITermTrack } from '../../models/TermTrack';
import { Enrollment } from '../../models/Enrollment';
import { Group } from '../../models/Group';
import { Project } from '../../models/Project';
import { AuditLog } from '../../models/AuditLog';
import { Notification } from '../../models/Notification';
import { StudentEvaluation } from '../../models/StudentEvaluation';
import { Panel } from '../../models/Panel';
import { PanelAssignment } from '../../models/PanelAssignment';
import { ExternalMark } from '../../models/ExternalMark';
import { invalidateSystemConfigCache } from '../../services/systemConfigService';
import { createTerm, addTrack, finalizeTrack } from '../../services/termPlanService';
import { PanelService } from '../../services/panelService';
import { StudentEvaluationService } from '../../services/studentEvaluationService';

// Notifications must stay log-only in tests regardless of the local .env
// (the live-Resend hang is a known, documented sandbox condition since P5).
process.env.RESEND_API_KEY = '';

const CUSTOM_DOM = {
  components: [
    { key: 'review-1', name: 'Review-1', kind: 'internal' as const, conductedMarks: 20, convertedWeight: 10, order: 1 },
    { key: 'panel-review', name: 'Panel Review', kind: 'external' as const, conductedMarks: 100, convertedWeight: 50, order: 2 },
  ],
  gradingMode: 'internal-external' as const,
  internalSplit: 50,
  externalSplit: 50,
};

const DEPT = 'Computer Science';
const DESIGNATIONS = ['Professor', 'Associate Professor', 'Assistant Professor'] as const;

let seq = 0;

const coordinatorCtx = () => ({
  actor: { userId: new mongoose.Types.ObjectId().toString(), email: 'coord@test', role: 'coordinator' },
  role: 'coordinator',
  // G8: swap/move now verify the acting coordinator's institute owns the
  // panel's track — every fixture in this suite lives under the single
  // seeded TEST_INSTITUTE_ID (globalSetup.ts), same as the track's own
  // self-healed instituteId.
  instituteId: process.env.TEST_INSTITUTE_ID,
});
const adminCtx = () => ({
  actor: { userId: new mongoose.Types.ObjectId().toString(), email: 'admin@test', role: 'admin' },
  role: 'admin',
});

async function makeFaculty(designation: string, joinOffsetDays: number): Promise<any> {
  seq++;
  return User.create({
    name: `Faculty ${seq}`,
    email: `faculty_${seq}@srmap.edu.in`,
    googleId: `google-f-${seq}-${Date.now()}`,
    role: 'faculty',
    facultyId: `20${String(seq).padStart(4, '0')}`,
    department: DEPT,
    designation,
    dateOfJoining: new Date(Date.UTC(2010, 0, 1 + joinOffsetDays)),
  });
}

async function makeStudent(): Promise<any> {
  seq++;
  return User.create({
    name: `Student ${seq}`,
    email: `student_${seq}@srmap.edu.in`,
    googleId: `google-s-${seq}-${Date.now()}`,
    role: 'student',
    studentId: `AP2022${String(seq).padStart(6, '0')}`,
    department: DEPT,
  });
}

/**
 * 30 faculty: 10 per designation, joining dates staggered so seniority within
 * each designation is deterministic (earlier seq = earlier join = more senior).
 */
async function seedFacultyPool(): Promise<any[]> {
  const pool: any[] = [];
  for (const designation of DESIGNATIONS) {
    for (let i = 0; i < 10; i++) {
      pool.push(await makeFaculty(designation, pool.length));
    }
  }
  return pool;
}

async function makeGroupUnit(track: ITermTrack, supervisor: any, memberCount = 2) {
  seq++;
  const members = [];
  for (let i = 0; i < memberCount; i++) members.push(await makeStudent());
  const project = await Project.create({
    projectId: `PRJ-${seq}`,
    title: `Project ${seq}`,
    brief: 'Brief',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: DEPT,
    facultyId: supervisor._id,
    facultyName: supervisor.name,
    facultyIdNumber: supervisor.facultyId,
    status: 'assigned',
  });
  const group = await Group.create({
    groupId: `GRP-${seq}`,
    groupCode: `G${String(seq).padStart(5, '0')}`.slice(0, 6),
    leaderId: members[0]._id,
    members: members.map(m => m._id),
    termId: track.termId,
    trackId: track._id,
    status: 'approved',
    assignedProjectId: project._id,
    assignedFacultyId: supervisor._id,
  });
  return { project, group, members, supervisor };
}

async function makeSoloUnit(track: ITermTrack, supervisor: any) {
  seq++;
  const student = await makeStudent();
  const project = await Project.create({
    projectId: `PRJ-${seq}`,
    title: `Solo Project ${seq}`,
    brief: 'Brief',
    termId: track.termId,
    trackId: track._id,
    projectTypeId: track.projectTypeId,
    department: DEPT,
    facultyId: supervisor._id,
    facultyName: supervisor.name,
    facultyIdNumber: supervisor.facultyId,
    status: 'assigned',
  });
  await Enrollment.create({
    userId: student._id,
    termId: track.termId,
    trackId: track._id,
    status: 'active',
    projectId: project._id,
    facultyId: supervisor._id,
  });
  return { project, student, supervisor };
}

describe('P6 external evaluation engine', () => {
  let track: ITermTrack;

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Promise.all([
      SystemConfig.deleteMany({}), User.deleteMany({}), ProjectType.deleteMany({}),
      Term.deleteMany({}), TermTrack.deleteMany({}), Enrollment.deleteMany({}),
      Group.deleteMany({}), Project.deleteMany({}), AuditLog.deleteMany({}),
      Notification.deleteMany({}), StudentEvaluation.deleteMany({}),
      Panel.deleteMany({}), PanelAssignment.deleteMany({}), ExternalMark.deleteMany({}),
    ]);
    invalidateSystemConfigCache();
    await SystemConfig.create({
      instituteId: process.env.TEST_INSTITUTE_ID,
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
      dom: CUSTOM_DOM as any,
      groupRules: { allowSolo: true, minSize: 1, maxSize: 4, maxGroupsPerFaculty: 50, maxApplicationsPerStudent: 2 },
    });
    // D9: explicit eligible-department config for this track
    draft.panelConfig = { mode: 'custom', eligibleDepartments: [DEPT] } as any;
    await draft.save();
    track = await finalizeTrack(draft._id.toString());
  });

  // -------------------------------------------------------------------------
  // Tier-based formation (D9)
  // -------------------------------------------------------------------------

  it('forms tier-based panels from 30 faculty: seniority-ordered tiers, one member per tier, all seats covered', async () => {
    const pool = await seedFacultyPool(); // creation order == seniority order

    const panels = await PanelService.formPanels(track._id, coordinatorCtx());

    expect(panels).toHaveLength(10); // floor(30 / 3)
    for (let i = 0; i < 10; i++) {
      const panel = panels.find(p => p.panelNumber === i + 1)!;
      const bySeat = new Map(panel.members.map(m => [m.seat, m.facultyId.toString()]));
      // Seat 1 from the senior tier (Professors), seat 2 mid (Associate), seat 3 junior (Assistant)
      expect(bySeat.get(1)).toBe(pool[i]._id.toString());
      expect(bySeat.get(2)).toBe(pool[10 + i]._id.toString());
      expect(bySeat.get(3)).toBe(pool[20 + i]._id.toString());
    }

    // Re-forming without force is rejected; with force it wipes and re-forms
    await expect(PanelService.formPanels(track._id, coordinatorCtx()))
      .rejects.toMatchObject({ code: 'PANELS_EXIST' });
    const reformed = await PanelService.formPanels(track._id, coordinatorCtx(), { force: true });
    expect(reformed).toHaveLength(10);

    const auditRows = await AuditLog.countDocuments({ action: 'panel.form' });
    expect(auditRows).toBe(2);
  });

  it('refuses formation with fewer than 3 eligible faculty or on a track without an external component', async () => {
    await makeFaculty('Professor', 0);
    await makeFaculty('Professor', 1);
    await expect(PanelService.formPanels(track._id, coordinatorCtx()))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_FACULTY' });

    const internalOnlyType = await ProjectType.create({ code: 'IDP', label: 'IDP' });
    const draft = await addTrack(track.termId.toString(), {
      projectTypeId: internalOnlyType._id.toString(),
      dom: {
        components: [{ key: 'r1', name: 'R1', kind: 'internal', conductedMarks: 50, convertedWeight: 50, order: 1 }],
        gradingMode: 'internal-only',
      } as any,
    });
    const internalTrack = await finalizeTrack(draft._id.toString());
    await expect(PanelService.formPanels(internalTrack._id, coordinatorCtx()))
      .rejects.toMatchObject({ code: 'EXTERNAL_NOT_CONFIGURED' });
  });

  // -------------------------------------------------------------------------
  // Auto-assignment: equal + random, zero self-evaluation conflicts
  // -------------------------------------------------------------------------

  it('distributes ~40 units equally across panels with programmatically-asserted zero self-evaluation conflicts and valid date/slot scheduling', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());

    // 38 groups + 2 solos = 40 units, supervisors cycling through the whole
    // pool so plenty of units are supervised by sitting panelists.
    for (let i = 0; i < 38; i++) {
      await makeGroupUnit(track, pool[i % pool.length]);
    }
    await makeSoloUnit(track, pool[0]);
    await makeSoloUnit(track, pool[15]);

    const assignments = await PanelService.autoAssign(track._id, coordinatorCtx(), {
      dates: [new Date('2026-11-20'), new Date('2026-11-21')],
    });

    expect(assignments).toHaveLength(40);

    // Hard constraint, asserted programmatically (phase verification criterion)
    const conflicts = await PanelService.findSelfEvaluationConflicts(track._id);
    expect(conflicts).toEqual([]);

    // Equal distribution: 40 units / 10 panels = exactly 4 each
    const counts = new Map<string, number>();
    for (const a of assignments) {
      counts.set(a.panelId.toString(), (counts.get(a.panelId.toString()) ?? 0) + 1);
    }
    expect([...counts.values()].every(c => c === 4)).toBe(true);

    // Scheduling invariants: valid slots, 1-based order within slot capacity (180/20 = 9)
    for (const a of assignments) {
      expect(['forenoon', 'afternoon']).toContain(a.slot);
      expect(a.order).toBeGreaterThanOrEqual(1);
      expect(a.order).toBeLessThanOrEqual(9);
    }

    // Panelist duty notifications went out: panel + schedule only, no student names
    const dutyNotes = await Notification.find({ templateKey: 'panel.duty-assigned', channel: 'in-app' });
    expect(dutyNotes.length).toBe(30);
    for (const note of dutyNotes.slice(0, 3)) {
      expect(note.body).toMatch(/Panel \d+/);
      expect(note.body).not.toMatch(/Student /);
    }
  });

  it('rejects auto-assignment when the dates cannot fit the load', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());
    for (let i = 0; i < 40; i++) await makeGroupUnit(track, pool[i % pool.length]);

    await expect(
      PanelService.autoAssign(track._id, coordinatorCtx(), {
        dates: [new Date('2026-11-20')],
        minutesPerUnit: 120, // 1 unit per slot -> capacity 2/panel < 4 needed
        slotMinutes: 120,
      })
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_CAPACITY' });
  });

  // -------------------------------------------------------------------------
  // Marks: 3 independent panelists -> auto-average into the external component (D8)
  // -------------------------------------------------------------------------

  it('averages the 3 panelists\' independent marks into the external DOM component of each student\'s evaluation', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());
    const { group, members } = await makeGroupUnit(track, pool[5], 2);
    await PanelService.autoAssign(track._id, coordinatorCtx(), { dates: [new Date('2026-11-20')] });

    const assignment = (await PanelAssignment.findOne({ groupId: group._id }))!;
    const panel = (await Panel.findById(assignment.panelId))!;
    const [p1, p2, p3] = panel.members.map(m => m.facultyId);
    const student = members[0];

    // Marks entry is blocked until publish
    await expect(PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 80, panelistId: p1, ctx: coordinatorCtx(),
    })).rejects.toMatchObject({ code: 'NOT_PUBLISHED' });

    await PanelService.publish(track._id, coordinatorCtx());

    // Panelist 1: average of one mark is the mark itself
    const first = await PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 80, panelistId: p1, ctx: coordinatorCtx(),
    });
    expect(first.average).toBe(80);
    expect(first.marksEntered).toBe(1);

    // Panelists 2 and 3 enter independently; average updates on every write
    await PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 90, panelistId: p2, ctx: coordinatorCtx(),
    });
    const third = await PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 70, panelistId: p3, ctx: coordinatorCtx(),
    });
    expect(third.average).toBe(80); // (80 + 90 + 70) / 3
    expect(third.marksEntered).toBe(3);

    // The average landed in the student's evaluation as the external component,
    // converted by the DOM formula (100 -> 50: 80 * 50/100 = 40)
    const evaluation = (await StudentEvaluation.findOne({
      studentId: student._id, projectId: assignment.projectId,
    }))!;
    const external = evaluation.components.find(c => c.componentKey === 'panel-review')!;
    expect(external.kind).toBe('external');
    expect(external.conduct).toBe(80);
    expect(external.convert).toBe(40);
    expect(evaluation.totalExternal).toBe(40);

    // The sync view exposes all marks + running averages to panelists only
    const sync = await PanelService.getAssignmentMarks(assignment._id, p1, 'faculty');
    expect(sync.marks).toHaveLength(3);
    expect(sync.averages).toEqual([
      expect.objectContaining({ componentKey: 'panel-review', average: 80, marksEntered: 3 }),
    ]);
    expect(sync.externalComponents.map(c => c.key)).toEqual(['panel-review']);

    const outsider = pool.find(f =>
      !panel.members.some(m => m.facultyId.toString() === f._id.toString()))!;
    await expect(PanelService.getAssignmentMarks(assignment._id, outsider._id, 'faculty'))
      .rejects.toMatchObject({ code: 'NOT_PANELIST' });
    await expect(PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 100, panelistId: outsider._id, ctx: coordinatorCtx(),
    })).rejects.toMatchObject({ code: 'NOT_PANELIST' });

    // Range comes from the DOM, and internal components are rejected outright
    await expect(PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'panel-review',
      conduct: 101, panelistId: p1, ctx: coordinatorCtx(),
    })).rejects.toMatchObject({ code: 'SCORE_OUT_OF_RANGE' });
    await expect(PanelService.enterMark({
      assignmentId: assignment._id, studentId: student._id, componentKey: 'review-1',
      conduct: 10, panelistId: p1, ctx: coordinatorCtx(),
    })).rejects.toMatchObject({ code: 'NOT_EXTERNAL_COMPONENT' });

    // The legacy grading path no longer accepts external components for faculty
    await expect(
      StudentEvaluationService.updateComponentScore(
        student._id, group._id, 'panel-review', 50, pool[5]._id, 'faculty'
      )
    ).rejects.toThrow('entered by evaluation panels');
  });

  // -------------------------------------------------------------------------
  // Publish gate: students see nothing before, panel + date + slot after
  // -------------------------------------------------------------------------

  it('students see nothing pre-publish and their panel/date/slot post-publish', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());
    const { members } = await makeGroupUnit(track, pool[3], 2);
    await PanelService.autoAssign(track._id, coordinatorCtx(), { dates: [new Date('2026-11-20')] });
    const student = members[0];

    expect(await PanelService.getStudentPanelView(student._id)).toBeNull();

    const result = await PanelService.publish(track._id, coordinatorCtx());
    expect(result.panels).toBe(10);

    const view = await PanelService.getStudentPanelView(student._id);
    expect(view).not.toBeNull();
    expect(view.panelNumber).toBeGreaterThanOrEqual(1);
    expect(view.date).toBe('2026-11-20');
    expect(['forenoon', 'afternoon']).toContain(view.slot);
    expect(view.panelists).toHaveLength(3);

    // Publishing without assignments is refused (fresh second track)
    const otherType = await ProjectType.create({ code: 'CAP', label: 'Capstone' });
    const draft = await addTrack(track.termId.toString(), {
      projectTypeId: otherType._id.toString(),
      dom: CUSTOM_DOM as any,
    });
    draft.panelConfig = { mode: 'custom', eligibleDepartments: [DEPT] } as any;
    await draft.save();
    const track2 = await finalizeTrack(draft._id.toString());
    await expect(PanelService.publish(track2._id, coordinatorCtx()))
      .rejects.toMatchObject({ code: 'NO_PANELS' });
  });

  // -------------------------------------------------------------------------
  // Post-publish edits: admin only, still conflict-checked, audited
  // -------------------------------------------------------------------------

  it('enforces admin-only post-publish edits for swap and move, keeping the no-self-evaluation constraint hard', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());
    const { group } = await makeGroupUnit(track, pool[0], 2);
    await PanelService.autoAssign(track._id, coordinatorCtx(), { dates: [new Date('2026-11-20')] });

    const assignment = (await PanelAssignment.findOne({ groupId: group._id }))!;
    const panel = (await Panel.findById(assignment.panelId))!;
    const sittingMember = panel.members[0].facultyId;
    const replacement = pool.find(f =>
      f._id.toString() !== pool[0]._id.toString() &&
      !panel.members.some(m => m.facultyId.toString() === f._id.toString()))!;

    // Pre-publish: coordinator may swap
    const swapped = await PanelService.swapPanelist(panel._id, sittingMember, replacement._id, coordinatorCtx());
    expect(swapped.members.some(m => m.facultyId.toString() === replacement._id.toString())).toBe(true);

    // Swapping in the supervisor of an assigned unit is a hard conflict
    await expect(
      PanelService.swapPanelist(panel._id, replacement._id, pool[0]._id, coordinatorCtx())
    ).rejects.toMatchObject({ code: 'SELF_EVALUATION_CONFLICT' });

    await PanelService.publish(track._id, coordinatorCtx());

    // Post-publish: coordinator is rejected, admin succeeds — for both tools
    await expect(
      PanelService.swapPanelist(panel._id, replacement._id, sittingMember, coordinatorCtx())
    ).rejects.toMatchObject({ code: 'ADMIN_ONLY_POST_PUBLISH' });
    await expect(
      PanelService.moveAssignment(assignment._id, { slot: 'afternoon' }, coordinatorCtx())
    ).rejects.toMatchObject({ code: 'ADMIN_ONLY_POST_PUBLISH' });

    const adminSwap = await PanelService.swapPanelist(panel._id, replacement._id, sittingMember, adminCtx());
    expect(adminSwap.members.some(m => m.facultyId.toString() === sittingMember.toString())).toBe(true);

    const moved = await PanelService.moveAssignment(
      assignment._id, { date: new Date('2026-11-22'), slot: 'afternoon' }, adminCtx()
    );
    expect(moved.slot).toBe('afternoon');

    // Moving onto a panel where the supervisor sits stays blocked even for admin
    const conflictPanel = (await Panel.find({ trackId: track._id }))
      .find(p => p.members.some(m => m.facultyId.toString() === pool[0]._id.toString()))!;
    await expect(
      PanelService.moveAssignment(assignment._id, { panelId: conflictPanel._id.toString() }, adminCtx())
    ).rejects.toMatchObject({ code: 'SELF_EVALUATION_CONFLICT' });

    // Every mutation above wrote an audit row
    const actions = (await AuditLog.find({})).map(r => r.action);
    expect(actions).toEqual(expect.arrayContaining([
      'panel.form', 'panel.auto-assign', 'panel.publish', 'panel.swap-member', 'panel.assignment-move',
    ]));
  });

  // -------------------------------------------------------------------------
  // Exports
  // -------------------------------------------------------------------------

  it('exports panels and assignments as CSV with correct headers and row counts', async () => {
    const pool = await seedFacultyPool();
    await PanelService.formPanels(track._id, coordinatorCtx());
    for (let i = 0; i < 4; i++) await makeGroupUnit(track, pool[i]);
    await PanelService.autoAssign(track._id, coordinatorCtx(), { dates: [new Date('2026-11-20')] });

    const panelsCsv = await PanelService.exportCsv(track._id, 'panels');
    const panelLines = panelsCsv.split('\n');
    expect(panelLines[0]).toContain('Panel,Department,Status,Seat,Faculty name');
    expect(panelLines).toHaveLength(1 + 10 * 3); // header + 3 members per panel

    const assignmentsCsv = await PanelService.exportCsv(track._id, 'assignments');
    const assignmentLines = assignmentsCsv.split('\n');
    expect(assignmentLines[0]).toContain('Date,Slot,Order,Panel,Project ID');
    expect(assignmentLines).toHaveLength(1 + 4);
  });
});
