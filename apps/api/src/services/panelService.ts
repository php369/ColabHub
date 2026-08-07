import mongoose from 'mongoose';
import { Panel, IPanel, IPanelMember } from '../models/Panel';
import { PanelAssignment, IPanelAssignment, PanelSlot } from '../models/PanelAssignment';
import { ExternalMark, IExternalMark } from '../models/ExternalMark';
import { TermTrack, ITermTrack, IDomComponent } from '../models/TermTrack';
import { Group } from '../models/Group';
import { Enrollment } from '../models/Enrollment';
import { Project } from '../models/Project';
import { User, IUser } from '../models/User';
import { StudentEvaluation } from '../models/StudentEvaluation';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import { getInstituteIdForTrack } from './instituteService';
import { logger } from '../utils/logger';

/**
 * Panel service — the P6 external evaluation engine (D8/D9), replacing the
 * retired single-evaluator externalEvaluatorId logic entirely.
 *
 * Formation: eligible faculty (track panelConfig, D9) ordered by designation
 * rank then dateOfJoining seniority, split into 3 equal tiers; panel i takes
 * member i of each tier (the "1st, 51st, 101st" pattern).
 *
 * Assignment: evaluable units (groups/solos with an assigned project on the
 * track) are distributed equally + randomly across panels under one hard
 * constraint — a panelist never evaluates a unit they supervise. Scheduling is
 * date + forenoon/afternoon slots at ~20 minutes per unit.
 *
 * Marks: each of the 3 panelists enters independently; every write re-averages
 * the marks present into the student's StudentEvaluation external component (D8).
 */

const round1 = (n: number) => Math.round(n * 10) / 10;

export class PanelServiceError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'PanelServiceError';
  }
}

const err = (code: string, message: string) => new PanelServiceError(code, message);

type Id = mongoose.Types.ObjectId;
const asId = (v: string | Id): Id => typeof v === 'string' ? new mongoose.Types.ObjectId(v) : v;

interface ActorContext {
  actor: AuditActor;
  /** effective role of the caller ('coordinator' | 'admin') for post-publish gating */
  role: string;
  /** G8: caller's institute (undefined for admin, deliberately cross-institute per GD8) — used to gate the two mutation routes (swap/move) that key off panelId/assignmentId rather than a route-level trackId param. */
  instituteId?: string;
  req?: any;
}

/** G8: non-admin caller acting on a panel/assignment they don't own — 404s the same way `requireTrackInInstitute` does for trackId-param routes, since these two mutations key off panelId/assignmentId instead. */
async function assertTrackOwnedByCaller(trackId: string | Id, ctx: ActorContext): Promise<void> {
  if (ctx.role === 'admin') return;
  const owningInstituteId = await getInstituteIdForTrack(trackId.toString());
  if (!owningInstituteId || owningInstituteId !== ctx.instituteId) {
    throw err('PANEL_NOT_FOUND', 'Panel not found');
  }
}

/** One evaluated unit: a group or a solo student, identified by its project. */
export interface EvaluableUnit {
  projectId: Id;
  groupId?: Id;
  studentIds: Id[];
  supervisorFacultyId: Id;
  /** Supervisor's department — the "project department" for D9 same-as-project mode */
  department?: string;
}

export interface FormPanelsOptions {
  /** Wipe existing draft panels/assignments and re-form (blocked once published or marked) */
  force?: boolean;
}

export interface AutoAssignOptions {
  /** Evaluation dates (calendar days); each provides a forenoon and an afternoon slot */
  dates: Date[];
  /** Minutes per evaluated unit (plan: ~20) */
  minutesPerUnit?: number;
  /** Length of one half-day slot in minutes */
  slotMinutes?: number;
}

/** Fisher–Yates shuffle (in place, returns the array). */
function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Designation rank from the User schema's own enum order (most senior first) —
 * the enum is data on the model, so nothing institution-specific is hardcoded here.
 */
function designationRank(designation?: string): number {
  const enumValues: string[] = (User.schema.path('designation') as any)?.enumValues ?? [];
  const idx = designation ? enumValues.indexOf(designation) : -1;
  return idx === -1 ? enumValues.length : idx;
}

/** Seniority comparator: designation rank, then dateOfJoining (earlier = senior), then name. */
function bySeniority(a: IUser, b: IUser): number {
  const rank = designationRank(a.designation) - designationRank(b.designation);
  if (rank !== 0) return rank;
  const aDate = a.dateOfJoining?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const bDate = b.dateOfJoining?.getTime() ?? Number.MAX_SAFE_INTEGER;
  if (aDate !== bDate) return aDate - bDate;
  return (a.name ?? '').localeCompare(b.name ?? '');
}

function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function loadTrackForPanels(trackId: string | Id): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw err('TRACK_NOT_FOUND', 'Track not found');
  const externalComponents = track.dom.components.filter(c => c.kind === 'external');
  if (track.dom.gradingMode !== 'internal-external' || externalComponents.length === 0) {
    throw err('EXTERNAL_NOT_CONFIGURED', 'This track has no external evaluation component in its DOM');
  }
  return track;
}

export class PanelService {

  /**
   * All evaluable units on a track: groups with an assigned project, plus solo
   * students (active enrollment with a project and no group).
   */
  static async getEvaluableUnits(trackId: string | Id): Promise<EvaluableUnit[]> {
    const [groups, soloEnrollments] = await Promise.all([
      Group.find({ trackId, assignedProjectId: { $exists: true } })
        .populate('assignedFacultyId', 'department'),
      Enrollment.find({
        trackId,
        status: 'active',
        projectId: { $exists: true },
        groupId: { $exists: false },
      }).populate('facultyId', 'department'),
    ]);

    const units: EvaluableUnit[] = [];
    for (const group of groups) {
      if (!group.assignedFacultyId) continue; // cannot exist without a supervisor post-P3, but stay safe
      const supervisor = group.assignedFacultyId as any;
      units.push({
        projectId: group.assignedProjectId!,
        groupId: group._id,
        studentIds: group.members,
        supervisorFacultyId: supervisor._id ?? supervisor,
        department: supervisor.department,
      });
    }
    for (const enrollment of soloEnrollments) {
      if (!enrollment.facultyId) continue;
      const supervisor = enrollment.facultyId as any;
      units.push({
        projectId: enrollment.projectId!,
        studentIds: [enrollment.userId],
        supervisorFacultyId: supervisor._id ?? supervisor,
        department: supervisor.department,
      });
    }
    return units;
  }

  /**
   * Tier-based panel formation (D9). In 'custom' mode one faculty pool is drawn
   * from the configured departments; in 'same-as-project' mode a pool is formed
   * per department that has evaluable projects, and panels stay departmental so
   * assignment can match a project's department.
   */
  static async formPanels(
    trackId: string | Id,
    ctx: ActorContext,
    options: FormPanelsOptions = {}
  ): Promise<IPanel[]> {
    const track = await loadTrackForPanels(trackId);

    const existing = await Panel.find({ trackId: track._id });
    if (existing.length > 0) {
      if (existing.some(p => p.status === 'published')) {
        throw err('PANELS_PUBLISHED', 'Panels are already published for this track; they cannot be re-formed');
      }
      const marks = await ExternalMark.countDocuments({ trackId: track._id });
      if (marks > 0) {
        throw err('MARKS_EXIST', 'External marks have already been entered; panels cannot be re-formed');
      }
      if (!options.force) {
        throw err('PANELS_EXIST', 'Panels already exist for this track. Pass force to wipe and re-form them.');
      }
      await PanelAssignment.deleteMany({ trackId: track._id });
      await Panel.deleteMany({ trackId: track._id });
    }

    const units = await this.getEvaluableUnits(track._id);

    // Resolve department buckets (D9)
    let buckets: Array<{ department?: string; departments: string[] }>;
    if (track.panelConfig.mode === 'custom') {
      if (track.panelConfig.eligibleDepartments.length === 0) {
        throw err('PANEL_DEPARTMENTS_NOT_CONFIGURED', 'panelConfig is set to custom but has no eligible departments');
      }
      buckets = [{ departments: track.panelConfig.eligibleDepartments }];
    } else {
      const departments = [...new Set(units.map(u => u.department).filter((d): d is string => !!d))];
      if (departments.length === 0) {
        throw err('NO_EVALUABLE_UNITS', 'No assigned groups or solo students found on this track to derive project departments from');
      }
      buckets = departments.map(d => ({ department: d, departments: [d] }));
    }

    const panels: IPanel[] = [];
    let panelNumber = 1;

    for (const bucket of buckets) {
      const pool = (await User.find({
        role: 'faculty',
        department: { $in: bucket.departments },
      })).sort(bySeniority);

      if (pool.length < 3) {
        const scope = bucket.department ? ` in department "${bucket.department}"` : '';
        throw err('INSUFFICIENT_FACULTY',
          `Panel formation needs at least 3 eligible faculty${scope}; found ${pool.length}`);
      }

      // Three equal contiguous tiers by seniority; N % 3 most-junior faculty stay unused.
      const tierSize = Math.floor(pool.length / 3);
      const tiers: IUser[][] = [
        pool.slice(0, tierSize),
        pool.slice(tierSize, tierSize * 2),
        pool.slice(tierSize * 2, tierSize * 3),
      ];

      for (let i = 0; i < tierSize; i++) {
        const members: IPanelMember[] = tiers.map((tier, seatIdx) => ({
          facultyId: tier[i]._id,
          seat: (seatIdx + 1) as 1 | 2 | 3,
        }));
        const panel = new Panel({
          termId: track.termId,
          trackId: track._id,
          panelNumber: panelNumber++,
          department: bucket.department,
          members,
        });
        await panel.save();
        panels.push(panel);
      }
    }

    await audit({
      actor: ctx.actor,
      req: ctx.req,
      action: 'panel.form',
      entity: 'Panel',
      termId: track.termId,
      after: {
        trackId: track._id.toString(),
        panelCount: panels.length,
        mode: track.panelConfig.mode,
        forced: !!options.force,
      },
    });

    logger.info(`Panels formed: track=${track._id} count=${panels.length} mode=${track.panelConfig.mode}`);
    return panels;
  }

  /**
   * Distribute evaluable units equally + randomly across the track's panels
   * (hard constraint: no panelist evaluates their own supervised unit), then
   * schedule each panel's units into date + forenoon/afternoon slots at
   * ~minutesPerUnit each.
   */
  static async autoAssign(
    trackId: string | Id,
    ctx: ActorContext,
    options: AutoAssignOptions
  ): Promise<IPanelAssignment[]> {
    const track = await loadTrackForPanels(trackId);
    const panels = await Panel.find({ trackId: track._id }).sort({ panelNumber: 1 });
    if (panels.length === 0) {
      throw err('NO_PANELS', 'Form panels before running auto-assignment');
    }
    if (panels.some(p => p.status === 'published')) {
      throw err('PANELS_PUBLISHED', 'Assignments are published; use the admin move/swap tooling instead of re-assigning');
    }
    const marksCount = await ExternalMark.countDocuments({ trackId: track._id });
    if (marksCount > 0) {
      throw err('MARKS_EXIST', 'External marks have already been entered; assignments cannot be regenerated');
    }
    if (!options.dates || options.dates.length === 0) {
      throw err('DATES_REQUIRED', 'At least one evaluation date is required');
    }

    const minutesPerUnit = options.minutesPerUnit ?? 20;
    const slotMinutes = options.slotMinutes ?? 180;
    const unitsPerSlot = Math.floor(slotMinutes / minutesPerUnit);
    if (unitsPerSlot < 1) {
      throw err('INVALID_SLOT_CONFIG', 'Slot length must fit at least one unit');
    }

    const units = await this.getEvaluableUnits(track._id);
    if (units.length === 0) {
      throw err('NO_EVALUABLE_UNITS', 'No assigned groups or solo students found on this track');
    }

    // Capacity check up-front so the coordinator gets one clear error.
    const dates = [...options.dates].sort((a, b) => a.getTime() - b.getTime());
    const slotsPerPanel = dates.length * 2;
    const capacityPerPanel = slotsPerPanel * unitsPerSlot;
    const maxLoad = Math.ceil(units.length / panels.length);
    if (maxLoad > capacityPerPanel) {
      throw err('INSUFFICIENT_CAPACITY',
        `${units.length} units across ${panels.length} panels means up to ${maxLoad} per panel, ` +
        `but ${dates.length} date(s) × 2 slots × ${unitsPerSlot} units/slot only fit ${capacityPerPanel}. Add more dates.`);
    }

    await PanelAssignment.deleteMany({ trackId: track._id });

    // Equal + random distribution honoring the no-self-evaluation constraint:
    // shuffled units each go to the least-loaded conflict-free panel (random tie-break).
    const load = new Map<string, EvaluableUnit[]>(panels.map(p => [p._id.toString(), []]));
    for (const unit of shuffle([...units])) {
      const candidates = panels.filter(p => {
        if (track.panelConfig.mode === 'same-as-project' && p.department !== unit.department) return false;
        return !p.members.some(m => m.facultyId.toString() === unit.supervisorFacultyId.toString());
      });
      if (candidates.length === 0) {
        throw err('UNASSIGNABLE_UNIT',
          `No conflict-free panel available for project ${unit.projectId} ` +
          `(supervisor sits on every eligible panel). Swap a panelist or add faculty and re-form.`);
      }
      const minLoad = Math.min(...candidates.map(p => load.get(p._id.toString())!.length));
      const leastLoaded = candidates.filter(p => load.get(p._id.toString())!.length === minLoad);
      const chosen = leastLoaded[Math.floor(Math.random() * leastLoaded.length)];
      load.get(chosen._id.toString())!.push(unit);
    }

    // Schedule each panel's units into (date × slot) at unitsPerSlot each.
    const assignments: IPanelAssignment[] = [];
    for (const panel of panels) {
      const panelUnits = load.get(panel._id.toString())!;
      let cursor = 0;
      for (const unit of panelUnits) {
        const slotIndex = Math.floor(cursor / unitsPerSlot);
        const date = dates[Math.floor(slotIndex / 2)];
        const slot: PanelSlot = slotIndex % 2 === 0 ? 'forenoon' : 'afternoon';
        const order = (cursor % unitsPerSlot) + 1;
        const assignment = new PanelAssignment({
          panelId: panel._id,
          termId: track.termId,
          trackId: track._id,
          projectId: unit.projectId,
          groupId: unit.groupId,
          studentIds: unit.studentIds,
          supervisorFacultyId: unit.supervisorFacultyId,
          date,
          slot,
          order,
        });
        await assignment.save();
        assignments.push(assignment);
        cursor++;
      }
    }

    await audit({
      actor: ctx.actor,
      req: ctx.req,
      action: 'panel.auto-assign',
      entity: 'PanelAssignment',
      termId: track.termId,
      after: {
        trackId: track._id.toString(),
        units: units.length,
        panels: panels.length,
        dates: dates.map(formatDate),
      },
    });

    // Faculty notification: panel + date + slot only — never the student list or exact times.
    await this.notifyPanelistsOfDuties(panels, assignments);

    logger.info(`Panel auto-assignment: track=${track._id} units=${units.length} panels=${panels.length}`);
    return assignments;
  }

  /** Per-panelist duty notification (panel number + its date/slot schedule only). */
  private static async notifyPanelistsOfDuties(panels: IPanel[], assignments: IPanelAssignment[]): Promise<void> {
    for (const panel of panels) {
      const panelAssignments = assignments.filter(a => a.panelId.toString() === panel._id.toString());
      if (panelAssignments.length === 0) continue;
      const scheduleKeys = [...new Set(panelAssignments.map(a => `${formatDate(a.date)} (${a.slot})`))].sort();
      for (const member of panel.members) {
        await sendNotification({
          userId: member.facultyId,
          templateKey: 'panel.duty-assigned',
          data: {
            panelNumber: panel.panelNumber,
            department: panel.department,
            schedule: scheduleKeys.join(', '),
          },
        });
      }
    }
  }

  /**
   * Publish all of a track's panels: assignments become visible on student home
   * pages, and further edits become admin-only.
   */
  static async publish(trackId: string | Id, ctx: ActorContext): Promise<{ panels: number; studentsNotified: number }> {
    const track = await loadTrackForPanels(trackId);
    const panels = await Panel.find({ trackId: track._id });
    if (panels.length === 0) throw err('NO_PANELS', 'No panels to publish on this track');
    const assignmentCount = await PanelAssignment.countDocuments({ trackId: track._id });
    if (assignmentCount === 0) throw err('NO_ASSIGNMENTS', 'Run auto-assignment before publishing');

    const publishedBy = ctx.actor.userId ? asId(ctx.actor.userId) : undefined;
    let published = 0;
    for (const panel of panels) {
      if (panel.status === 'published') continue;
      panel.status = 'published';
      panel.publishedBy = publishedBy;
      await panel.save();
      published++;
    }

    await audit({
      actor: ctx.actor,
      req: ctx.req,
      action: 'panel.publish',
      entity: 'Panel',
      termId: track.termId,
      after: { trackId: track._id.toString(), panels: panels.length, newlyPublished: published },
    });

    // Students learn their evaluation date/slot — in-app only (D19 email budget).
    const assignments = await PanelAssignment.find({ trackId: track._id });
    let studentsNotified = 0;
    for (const assignment of assignments) {
      const panel = panels.find(p => p._id.toString() === assignment.panelId.toString());
      for (const studentId of assignment.studentIds) {
        await sendNotification({
          userId: studentId,
          templateKey: 'panel.published-student',
          channels: ['in-app'],
          data: {
            panelNumber: panel?.panelNumber ?? 0,
            date: formatDate(assignment.date),
            slot: assignment.slot,
          },
        });
        studentsNotified++;
      }
    }

    logger.info(`Panels published: track=${track._id} panels=${panels.length}`);
    return { panels: panels.length, studentsNotified };
  }

  /**
   * Replace one panel member (unavailability/absence tooling). Pre-publish this
   * is coordinator/admin; post-publish it is admin-only (enforced here and at
   * the route). The replacement must not supervise any unit assigned to the panel.
   */
  static async swapPanelist(
    panelId: string | Id,
    oldFacultyId: string | Id,
    newFacultyId: string | Id,
    ctx: ActorContext
  ): Promise<IPanel> {
    const panel = await Panel.findById(panelId);
    if (!panel) throw err('PANEL_NOT_FOUND', 'Panel not found');
    await assertTrackOwnedByCaller(panel.trackId, ctx);
    if (panel.status === 'published' && ctx.role !== 'admin') {
      throw err('ADMIN_ONLY_POST_PUBLISH', 'Published panels can only be modified by an admin');
    }

    const member = panel.members.find(m => m.facultyId.toString() === oldFacultyId.toString());
    if (!member) throw err('MEMBER_NOT_FOUND', 'That faculty is not a member of this panel');
    if (panel.members.some(m => m.facultyId.toString() === newFacultyId.toString())) {
      throw err('ALREADY_MEMBER', 'The replacement faculty is already on this panel');
    }

    const replacement = await User.findById(newFacultyId);
    if (!replacement || replacement.role !== 'faculty') {
      throw err('NOT_FACULTY', 'The replacement must be a faculty member');
    }

    // Hard constraint: the replacement must not supervise anything this panel evaluates.
    const conflict = await PanelAssignment.findOne({
      panelId: panel._id,
      supervisorFacultyId: replacement._id,
    });
    if (conflict) {
      throw err('SELF_EVALUATION_CONFLICT',
        'The replacement faculty supervises a project assigned to this panel; move that assignment first');
    }

    const before = panel.members.map(m => ({ facultyId: m.facultyId.toString(), seat: m.seat }));
    member.facultyId = replacement._id;
    panel.markModified('members');
    await panel.save();

    await audit({
      actor: ctx.actor,
      req: ctx.req,
      action: 'panel.swap-member',
      entity: 'Panel',
      entityId: panel._id,
      termId: panel.termId,
      before: { members: before },
      after: {
        members: panel.members.map(m => ({ facultyId: m.facultyId.toString(), seat: m.seat })),
        postPublish: panel.status === 'published',
      },
    });

    // Duty notifications for both sides (panel + schedule only)
    const assignments = await PanelAssignment.find({ panelId: panel._id });
    const scheduleKeys = [...new Set(assignments.map(a => `${formatDate(a.date)} (${a.slot})`))].sort();
    await sendNotification({
      userId: replacement._id,
      templateKey: 'panel.duty-assigned',
      data: {
        panelNumber: panel.panelNumber,
        department: panel.department,
        schedule: scheduleKeys.join(', ') || 'to be scheduled',
      },
    });
    await sendNotification({
      userId: asId(oldFacultyId),
      templateKey: 'panel.duty-removed',
      data: { panelNumber: panel.panelNumber },
    });

    return panel;
  }

  /**
   * Move one assignment to a different panel and/or date/slot (unavailability,
   * conflict resolution). Post-publish this is admin-only; changes reflect live
   * on all dashboards since every view reads current data.
   */
  static async moveAssignment(
    assignmentId: string | Id,
    changes: { panelId?: string; date?: Date; slot?: PanelSlot },
    ctx: ActorContext
  ): Promise<IPanelAssignment> {
    const assignment = await PanelAssignment.findById(assignmentId);
    if (!assignment) throw err('ASSIGNMENT_NOT_FOUND', 'Assignment not found');

    const currentPanel = await Panel.findById(assignment.panelId);
    if (!currentPanel) throw err('PANEL_NOT_FOUND', 'Assigned panel not found');
    await assertTrackOwnedByCaller(currentPanel.trackId, ctx);
    if (currentPanel.status === 'published' && ctx.role !== 'admin') {
      throw err('ADMIN_ONLY_POST_PUBLISH', 'Published assignments can only be modified by an admin');
    }

    const before = {
      panelId: assignment.panelId.toString(),
      date: formatDate(assignment.date),
      slot: assignment.slot,
      order: assignment.order,
    };

    let targetPanel = currentPanel;
    if (changes.panelId && changes.panelId !== assignment.panelId.toString()) {
      const panel = await Panel.findById(changes.panelId);
      if (!panel) throw err('PANEL_NOT_FOUND', 'Target panel not found');
      if (panel.trackId.toString() !== assignment.trackId.toString()) {
        throw err('TRACK_MISMATCH', 'Target panel belongs to a different track');
      }
      if (panel.status === 'published' && ctx.role !== 'admin') {
        throw err('ADMIN_ONLY_POST_PUBLISH', 'Published assignments can only be modified by an admin');
      }
      // Hard constraint stays hard on manual moves too.
      if (panel.members.some(m => m.facultyId.toString() === assignment.supervisorFacultyId.toString())) {
        throw err('SELF_EVALUATION_CONFLICT', 'The project supervisor sits on the target panel');
      }
      assignment.panelId = panel._id;
      targetPanel = panel;
    }

    if (changes.date) assignment.date = changes.date;
    if (changes.slot) assignment.slot = changes.slot;

    // Re-slot at the end of the target (panel, date, slot)
    const last = await PanelAssignment.findOne({
      panelId: assignment.panelId,
      date: assignment.date,
      slot: assignment.slot,
      _id: { $ne: assignment._id },
    }).sort({ order: -1 });
    assignment.order = (last?.order ?? 0) + 1;

    await assignment.save();

    await audit({
      actor: ctx.actor,
      req: ctx.req,
      action: 'panel.assignment-move',
      entity: 'PanelAssignment',
      entityId: assignment._id,
      termId: assignment.termId,
      before,
      after: {
        panelId: assignment.panelId.toString(),
        date: formatDate(assignment.date),
        slot: assignment.slot,
        order: assignment.order,
        postPublish: targetPanel.status === 'published',
      },
    });

    return assignment;
  }

  /**
   * Programmatic self-evaluation conflict check: returns every assignment whose
   * supervisor sits on its own panel (must always be empty).
   */
  static async findSelfEvaluationConflicts(trackId: string | Id): Promise<Array<{
    assignmentId: Id; panelId: Id; projectId: Id; supervisorFacultyId: Id;
  }>> {
    const assignments = await PanelAssignment.find({ trackId });
    const panels = await Panel.find({ trackId });
    const panelMap = new Map(panels.map(p => [p._id.toString(), p]));
    const conflicts = [];
    for (const a of assignments) {
      const panel = panelMap.get(a.panelId.toString());
      if (panel?.members.some(m => m.facultyId.toString() === a.supervisorFacultyId.toString())) {
        conflicts.push({
          assignmentId: a._id,
          panelId: a.panelId,
          projectId: a.projectId,
          supervisorFacultyId: a.supervisorFacultyId,
        });
      }
    }
    return conflicts;
  }

  /**
   * One panelist's independent mark for one student (D8). Every write re-averages
   * all marks present for (assignment, student, component) into the student's
   * StudentEvaluation external component, so co-panelist dashboards see the
   * evolving average in near-realtime via polling.
   */
  static async enterMark(params: {
    assignmentId: string | Id;
    studentId: string | Id;
    componentKey: string;
    conduct: number;
    comments?: string;
    panelistId: string | Id;
    ctx: ActorContext;
  }): Promise<{ mark: IExternalMark; average: number; marksEntered: number }> {
    const assignment = await PanelAssignment.findById(params.assignmentId);
    if (!assignment) throw err('ASSIGNMENT_NOT_FOUND', 'Assignment not found');

    const panel = await Panel.findById(assignment.panelId);
    if (!panel) throw err('PANEL_NOT_FOUND', 'Panel not found');
    if (panel.status !== 'published') {
      throw err('NOT_PUBLISHED', 'Marks can be entered only after panel assignments are published');
    }
    if (!panel.members.some(m => m.facultyId.toString() === params.panelistId.toString())) {
      throw err('NOT_PANELIST', 'You are not a member of this panel');
    }
    if (!assignment.studentIds.some(s => s.toString() === params.studentId.toString())) {
      throw err('STUDENT_NOT_IN_ASSIGNMENT', 'That student is not part of this assignment');
    }

    const track = await TermTrack.findById(assignment.trackId);
    if (!track) throw err('TRACK_NOT_FOUND', 'Track not found');
    const component = track.dom.components.find(c => c.key === params.componentKey);
    if (!component || component.kind !== 'external') {
      throw err('NOT_EXTERNAL_COMPONENT', `"${params.componentKey}" is not an external component of this track's DOM`);
    }
    if (params.conduct < 0 || params.conduct > component.conductedMarks) {
      throw err('SCORE_OUT_OF_RANGE', `${component.name} score must be between 0 and ${component.conductedMarks}`);
    }

    // Block once the evaluation is released to students.
    const evaluation = await StudentEvaluation.findOne({
      studentId: params.studentId,
      projectId: assignment.projectId,
    });
    if (evaluation?.isPublished) {
      throw err('EVALUATION_PUBLISHED', 'Cannot modify external marks on a published evaluation');
    }

    const mark = await ExternalMark.findOneAndUpdate(
      {
        assignmentId: assignment._id,
        studentId: params.studentId,
        panelistId: params.panelistId,
        componentKey: params.componentKey,
      },
      {
        $set: {
          conduct: params.conduct,
          comments: params.comments,
          panelId: panel._id,
          projectId: assignment.projectId,
          termId: assignment.termId,
          trackId: assignment.trackId,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const { average, marksEntered } = await this.syncAverageIntoEvaluation(
      assignment, params.studentId, component
    );

    await audit({
      actor: params.ctx.actor,
      req: params.ctx.req,
      action: 'external-mark.enter',
      entity: 'ExternalMark',
      entityId: mark._id,
      termId: assignment.termId,
      after: {
        assignmentId: assignment._id.toString(),
        studentId: params.studentId.toString(),
        componentKey: params.componentKey,
        conduct: params.conduct,
        average,
        marksEntered,
      },
    });

    return { mark, average, marksEntered };
  }

  /**
   * Average the marks present (1–3 panelists) into the student's evaluation as
   * the external component score (D8): conduct = mean, convert via DOM formula.
   */
  private static async syncAverageIntoEvaluation(
    assignment: IPanelAssignment,
    studentId: string | Id,
    component: IDomComponent
  ): Promise<{ average: number; marksEntered: number }> {
    const marks = await ExternalMark.find({
      assignmentId: assignment._id,
      studentId,
      componentKey: component.key,
    });
    const average = round1(marks.reduce((sum, m) => sum + m.conduct, 0) / marks.length);
    const convert = Math.min(
      component.convertedWeight,
      round1(average * component.convertedWeight / component.conductedMarks)
    );

    let evaluation = await StudentEvaluation.findOne({
      studentId,
      projectId: assignment.projectId,
    });
    if (!evaluation) {
      evaluation = new StudentEvaluation({
        studentId,
        groupId: assignment.groupId,
        projectId: assignment.projectId,
        facultyId: assignment.supervisorFacultyId,
        termId: assignment.termId,
        trackId: assignment.trackId,
        components: [],
      });
    }

    const existing = evaluation.components.find(c => c.componentKey === component.key);
    if (existing) {
      existing.conduct = average;
      existing.convert = convert;
      existing.kind = 'external';
      existing.absent = false;
      existing.absentReason = undefined;
      evaluation.markModified('components');
    } else {
      evaluation.components.push({
        componentKey: component.key,
        kind: 'external',
        conduct: average,
        convert,
      });
    }
    await evaluation.save(); // totals recomputed by the model hook

    return { average, marksEntered: marks.length };
  }

  /**
   * Panels + assignments overview for coordinator/admin dashboards.
   */
  static async getTrackOverview(trackId: string | Id): Promise<{
    panels: any[];
    assignments: any[];
    unitCount: number;
  }> {
    const [panels, assignments, units] = await Promise.all([
      Panel.find({ trackId }).sort({ panelNumber: 1 })
        .populate('members.facultyId', 'name email facultyId department designation'),
      PanelAssignment.find({ trackId }).sort({ date: 1, slot: 1, order: 1 })
        .populate('projectId', 'title projectId')
        .populate('groupId', 'groupCode groupName')
        .populate('studentIds', 'name email studentId')
        .populate('supervisorFacultyId', 'name email department'),
      this.getEvaluableUnits(trackId),
    ]);
    return { panels, assignments, unitCount: units.length };
  }

  /**
   * A faculty member's own panel duties. Schedule (date + slot) is always
   * visible to the panelist; the evaluated groups/students are attached only
   * once the panel is published (the duty notification never includes them).
   */
  static async getFacultyDuties(facultyId: string | Id): Promise<any[]> {
    const panels = await Panel.find({ 'members.facultyId': facultyId })
      .sort({ panelNumber: 1 })
      .populate('members.facultyId', 'name email department designation');

    const duties = [];
    for (const panel of panels) {
      const assignments = await PanelAssignment.find({ panelId: panel._id })
        .sort({ date: 1, slot: 1, order: 1 })
        .populate('projectId', 'title projectId')
        .populate('groupId', 'groupCode groupName')
        .populate('studentIds', 'name email studentId');

      const published = panel.status === 'published';
      duties.push({
        panel,
        schedule: [...new Set(assignments.map(a => `${formatDate(a.date)} (${a.slot})`))],
        // Student/group details stay hidden until publish
        assignments: published ? assignments : [],
        assignmentCount: assignments.length,
        published,
      });
    }
    return duties;
  }

  /**
   * All three panelists' marks for one assignment (near-realtime sync view).
   * Caller must be a panelist on the assignment's panel (or coordinator/admin).
   */
  static async getAssignmentMarks(
    assignmentId: string | Id,
    requesterId: string | Id,
    requesterRole: string
  ): Promise<{
    assignment: any;
    panel: any;
    externalComponents: IDomComponent[];
    marks: IExternalMark[];
    averages: any[];
  }> {
    const assignment = await PanelAssignment.findById(assignmentId)
      .populate('projectId', 'title projectId')
      .populate('groupId', 'groupCode groupName')
      .populate('studentIds', 'name email studentId');
    if (!assignment) throw err('ASSIGNMENT_NOT_FOUND', 'Assignment not found');

    const panel = await Panel.findById(assignment.panelId)
      .populate('members.facultyId', 'name email');
    if (!panel) throw err('PANEL_NOT_FOUND', 'Panel not found');

    const privileged = requesterRole === 'coordinator' || requesterRole === 'admin';
    const isPanelist = panel.members.some(m =>
      ((m.facultyId as any)._id ?? m.facultyId).toString() === requesterId.toString());
    if (!privileged && !isPanelist) {
      throw err('NOT_PANELIST', 'You are not a member of this panel');
    }

    const track = await TermTrack.findById(assignment.trackId);
    const externalComponents = (track?.dom.components ?? [])
      .filter(c => c.kind === 'external')
      .sort((a, b) => a.order - b.order);

    const marks = await ExternalMark.find({ assignmentId: assignment._id })
      .populate('panelistId', 'name email');

    // Per-(student, component) running averages
    const byKey = new Map<string, { studentId: string; componentKey: string; conducts: number[] }>();
    for (const m of marks) {
      const key = `${m.studentId}:${m.componentKey}`;
      if (!byKey.has(key)) {
        byKey.set(key, { studentId: m.studentId.toString(), componentKey: m.componentKey, conducts: [] });
      }
      byKey.get(key)!.conducts.push(m.conduct);
    }
    const averages = [...byKey.values()].map(v => ({
      studentId: v.studentId,
      componentKey: v.componentKey,
      average: round1(v.conducts.reduce((a, b) => a + b, 0) / v.conducts.length),
      marksEntered: v.conducts.length,
    }));

    return { assignment, panel, externalComponents, marks, averages };
  }

  /**
   * A student's published panel assignment for their home page: panel members +
   * date + slot. Returns null until the coordinator/admin publishes (the
   * pre-publish student view must show nothing).
   */
  static async getStudentPanelView(studentId: string | Id): Promise<any | null> {
    const assignments = await PanelAssignment.find({ studentIds: studentId })
      .populate('projectId', 'title projectId');
    for (const assignment of assignments) {
      const panel = await Panel.findOne({ _id: assignment.panelId, status: 'published' })
        .populate('members.facultyId', 'name designation department cabinLocation');
      if (!panel) continue;
      return {
        project: assignment.projectId,
        panelNumber: panel.panelNumber,
        panelists: panel.members.map(m => m.facultyId),
        date: formatDate(assignment.date),
        slot: assignment.slot,
      };
    }
    return null;
  }

  /**
   * CSV export of panels or assignments for coordinator/admin (feeds the P8
   * export framework; ships standalone here per the plan).
   */
  static async exportCsv(trackId: string | Id, kind: 'panels' | 'assignments'): Promise<string> {
    const escapeCsv = (value: unknown): string => {
      const s = String(value ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const row = (cells: unknown[]) => cells.map(escapeCsv).join(',');

    if (kind === 'panels') {
      const panels = await Panel.find({ trackId }).sort({ panelNumber: 1 })
        .populate('members.facultyId', 'name email facultyId department designation');
      const lines = [row(['Panel', 'Department', 'Status', 'Seat', 'Faculty name', 'Faculty ID', 'Email', 'Faculty department', 'Designation'])];
      for (const panel of panels) {
        for (const member of [...panel.members].sort((a, b) => a.seat - b.seat)) {
          const f = member.facultyId as any;
          lines.push(row([
            panel.panelNumber, panel.department ?? '', panel.status, member.seat,
            f?.name, f?.facultyId, f?.email, f?.department, f?.designation,
          ]));
        }
      }
      return lines.join('\n');
    }

    const assignments = await PanelAssignment.find({ trackId }).sort({ date: 1, slot: 1, order: 1 })
      .populate('projectId', 'title projectId')
      .populate('groupId', 'groupCode groupName')
      .populate('studentIds', 'name email studentId')
      .populate('supervisorFacultyId', 'name email');
    const panels = await Panel.find({ trackId });
    const panelMap = new Map(panels.map(p => [p._id.toString(), p]));

    const lines = [row(['Date', 'Slot', 'Order', 'Panel', 'Project ID', 'Project title', 'Group code', 'Students', 'Registration numbers', 'Supervisor'])];
    for (const a of assignments) {
      const students = a.studentIds as any[];
      lines.push(row([
        formatDate(a.date), a.slot, a.order,
        panelMap.get(a.panelId.toString())?.panelNumber ?? '',
        (a.projectId as any)?.projectId, (a.projectId as any)?.title,
        (a.groupId as any)?.groupCode ?? 'SOLO',
        students.map(s => s?.name).join('; '),
        students.map(s => s?.studentId).join('; '),
        (a.supervisorFacultyId as any)?.name,
      ]));
    }
    return lines.join('\n');
  }
}

export default PanelService;
