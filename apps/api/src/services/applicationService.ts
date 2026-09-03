import { Application, IApplication } from '../models/Application';
import { Group } from '../models/Group';
import { Project } from '../models/Project';
import { TermTrack } from '../models/TermTrack';
import { Enrollment } from '../models/Enrollment';
import { User, IUser } from '../models/User';
import { generateProjectId } from './projectIdService';
import { pendingJoinGroupCount } from './applicationPhaseService';
import { audit, AuditActor } from './auditService';
import { sendNotification } from './notifications/notificationService';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';

/**
 * Resolve a student's batch year for the D14 project-ID pattern without
 * assuming any institution-specific registration-number format: first
 * four-digit 20xx year found in the registration number or email wins,
 * falling back to the current year.
 */
export function resolveBatchYear(user: Pick<IUser, 'studentId' | 'email'> | null): string {
  const sources = [user?.studentId, user?.email];
  for (const source of sources) {
    const match = source?.match(/20\d{2}/);
    if (match) return match[0];
  }
  return String(new Date().getFullYear());
}

/** Everyone an application speaks for: the solo student or all group members. */
async function applicantUserIds(application: IApplication): Promise<mongoose.Types.ObjectId[]> {
  if (application.studentId) return [application.studentId as mongoose.Types.ObjectId];
  if (application.groupId) {
    const group = await Group.findById(application.groupId).select('members');
    return (group?.members ?? []) as mongoose.Types.ObjectId[];
  }
  return [];
}

/**
 * Create multiple applications (one per project)
 * @param data - Application data
 * @returns Created applications
 */
export async function createApplications(data: {
  studentId?: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId | string;
  selectedProjects: mongoose.Types.ObjectId[];
  department: string;
  stream?: string;
  specialization?: string;
  cgpa?: number;
  semester: number;
  researchAreas?: string[];
  researchAreasOther?: string;
}, actor?: AuditActor): Promise<IApplication[]> {
  try {
    const { studentId, groupId, trackId, selectedProjects, department, stream, specialization, cgpa, semester, researchAreas, researchAreasOther } = data;

    // Validate that either studentId or groupId is provided
    if (!studentId && !groupId) {
      throw new Error('Either studentId or groupId must be provided');
    }

    if (studentId && groupId) {
      throw new Error('Cannot provide both studentId and groupId');
    }

    // Application quota comes from the track's rules (D3), not a hardcoded limit.
    // The quota caps CONCURRENT pending applications: rejected/released slots
    // are regained, so re-applying after a rejection or cascade release works.
    const track = await TermTrack.findById(trackId);
    if (!track) {
      throw new Error('Track not found');
    }
    const maxApplications = track.groupRules.maxApplicationsPerStudent;
    if (selectedProjects.length === 0 || selectedProjects.length > maxApplications) {
      throw new Error(`Must select between 1 and ${maxApplications} projects`);
    }

    const quotaQuery: any = { trackId: track._id, status: 'pending' };
    if (studentId) quotaQuery.studentId = studentId; else quotaQuery.groupId = groupId;
    // A pending join-group request to an already-assigned project's group is
    // functionally an open application too — it counts against the same quota.
    const pendingJoinRequests = studentId ? await pendingJoinGroupCount(studentId, track._id) : 0;
    const pendingCount = await Application.countDocuments(quotaQuery) + pendingJoinRequests;
    if (pendingCount + selectedProjects.length > maxApplications) {
      throw new Error(
        `Application quota exceeded: ${pendingCount} pending of a maximum ${maxApplications}. ` +
        `Revoke a pending application or wait for a decision before applying again.`
      );
    }

    // Validate specialization requirement for semester >= 6
    if (semester >= 6 && !specialization) {
      throw new Error('Specialization is required for semester 6 and above');
    }

    // CGPA now lives on the student's profile and is required from semester 2
    // onwards (semester-1 freshers have none yet) — forced to undefined here
    // regardless of what's passed in, since this service may gain other callers.
    const resolvedCgpa = semester === 1 ? undefined : cgpa;
    if (semester !== 1 && (resolvedCgpa === undefined || resolvedCgpa === null)) {
      throw new Error('CGPA is required for semester 2 and above');
    }

    // If group application, verify user is the group leader
    let group: InstanceType<typeof Group> | null = null;
    if (groupId) {
      group = await Group.findById(groupId);
      if (!group) {
        throw new Error('Group not found');
      }

      // Every member needs their own CGPA on file before the group can apply
      // (semester-1 freshers exempt) — the submitter's is covered by
      // resolvedCgpa above; teammates don't fill this form, so theirs must
      // already be set from their own Profile page.
      if (semester !== 1) {
        const otherMemberIds = group.members.filter(
          m => !actor?.userId || m.toString() !== actor.userId.toString()
        );
        if (otherMemberIds.length > 0) {
          const otherMembers = await User.find({ _id: { $in: otherMemberIds } }).select('name cgpa');
          const missing = otherMembers.filter(m => m.cgpa === undefined || m.cgpa === null);
          if (missing.length > 0) {
            throw new Error(
              `CGPA is required for semester 2 and above — missing for: ${missing.map(m => m.name).join(', ')}. ` +
              `Each member must set their CGPA from their Profile page before the group can apply.`
            );
          }
        }
      }

      // Clear draft projects on final submission
      group.draftProjects = [];
      await group.save();
    }

    // Verify all selected projects exist on this track and are published
    const projects = await Project.find({
      _id: { $in: selectedProjects },
      trackId: track._id,
      status: 'published'
    });

    if (projects.length !== selectedProjects.length) {
      throw new Error('One or more selected projects are not available');
    }

    // An already-accepted applicant is out of the marketplace entirely.
    const approvedQuery: any = { trackId: track._id, status: 'approved' };
    if (studentId) approvedQuery.studentId = studentId; else approvedQuery.groupId = groupId;
    if (await Application.exists(approvedQuery)) {
      throw new Error('You already have an approved application on this track');
    }

    // Check for existing pending or approved applications (allow reapplication after rejection)
    const existingQuery: any = {
      projectId: { $in: selectedProjects },
      status: { $in: ['pending', 'approved'] }
    };
    if (studentId) {
      existingQuery.studentId = studentId;
    } else {
      existingQuery.groupId = groupId;
    }

    const existingApplications = await Application.find(existingQuery);
    if (existingApplications.length > 0) {
      const existingProjects = await Project.find({
        _id: { $in: existingApplications.map(app => app.projectId) }
      }).select('title');
      const projectTitles = existingProjects.map(p => p.title).join(', ');
      throw new Error(`You already have pending or approved applications for: ${projectTitles}`);
    }

    // Create one application per project. The loop is not atomic (one save at a
    // time), and the {applicant, projectId} partial-unique index can now reject
    // a save mid-loop under a concurrent submit that the pre-checks above
    // didn't see — so on a duplicate-key error, roll back the rows this call
    // already inserted before surfacing it as the normal "already exists" 409.
    const applications: IApplication[] = [];
    try {
      for (const projectId of selectedProjects) {
        const application = new Application({
          studentId,
          groupId,
          termId: track.termId,
          trackId: track._id,
          projectId,
          department,
          stream,
          specialization,
          cgpa: resolvedCgpa,
          semester,
          researchAreas,
          researchAreasOther,
          status: 'pending',
          isFrozen: true,
          submittedAt: new Date()
        });

        await application.save();
        applications.push(application);
      }
    } catch (error: any) {
      if (error?.code === 11000) {
        if (applications.length > 0) {
          await Application.deleteMany({ _id: { $in: applications.map(a => a._id) } });
        }
        throw new Error(
          'An application for one or more of the selected projects already exists — ' +
          'it may have just been submitted from another tab. Reload and check your applications.'
        );
      }
      throw error;
    }

    await audit({
      actor: actor ?? (studentId ? { userId: studentId } : null),
      action: 'application.create',
      entity: 'Application',
      after: {
        applicationIds: applications.map(a => a._id.toString()),
        projectIds: selectedProjects.map(p => p.toString()),
        groupId: groupId?.toString(),
        studentId: studentId?.toString(),
      },
      termId: track.termId,
    });

    // Notify the receiving faculty of each new application, and every other
    // group member (a group application speaks for the whole group, but only
    // the leader submits it) that it was submitted on their behalf.
    const projectTitles = projects.map(p => p.title).join(', ');
    const submitterName = actor?.userId
      ? (await User.findById(actor.userId).select('name').lean())?.name ?? 'A student'
      : 'A student';

    for (const application of applications) {
      const project = projects.find(p => p._id.equals(application.projectId));
      if (!project) continue;
      const applicantLabel = studentId
        ? submitterName
        : `Group ${group?.groupName || group?.groupCode || ''}`.trim();
      await sendNotification({
        userId: project.facultyId,
        templateKey: 'application.received',
        data: { projectTitle: project.title, applicantLabel },
      }).catch(() => undefined);
    }

    if (group && actor?.userId) {
      const otherMembers = group.members.filter(m => m.toString() !== actor.userId!.toString());
      for (const memberId of otherMembers) {
        await sendNotification({
          userId: memberId,
          templateKey: 'application.submitted',
          data: { submitterName, projectTitles },
        }).catch(() => undefined);
      }
    }

    logger.info(`Created ${applications.length} applications`);
    return applications;
  } catch (error) {
    logger.error('Error creating applications:', error);
    throw error;
  }
}

/**
 * Get application by ID
 * @param applicationId - Application ID
 * @returns Application with populated fields
 */
export async function getApplicationById(
  applicationId: string | mongoose.Types.ObjectId
): Promise<IApplication | null> {
  try {
    return await Application.findById(applicationId)
      .populate('studentId', 'name email studentId department')
      .populate('groupId')
      .populate('projectPreferences', 'title abstract facultyName department')
      .populate('assignedProject', 'title abstract facultyName');
  } catch (error) {
    logger.error('Error getting application:', error);
    return null;
  }
}

/**
 * Get all applications for a user (by user ID)
 * @param userId - User ID
 * @returns Array of applications
 */
export async function getApplicationsForUser(
  userId: mongoose.Types.ObjectId
): Promise<IApplication[]> {
  try {
    // Applications belong either to the user directly (solo) or to any group
    // they are a member of (membership resolves via Group, not User fields — P1)
    const userGroups = await Group.find({ members: userId }).select('_id');
    const groupIds = userGroups.map(g => g._id);

    const query: any = groupIds.length > 0
      ? { $or: [{ studentId: userId }, { groupId: { $in: groupIds } }] }
      : { studentId: userId };

    const applications = await Application.find(query)
      .populate('projectId', 'title brief facultyName department')
      .populate({
        path: 'groupId',
        populate: [
          { path: 'members', select: 'name email studentId' },
          { path: 'leaderId', select: 'name email studentId' }
        ]
      })
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 });

    logger.info('Applications query result for user:', {
      userId: userId.toString(),
      count: applications.length,
      applicationIds: applications.map(app => app._id?.toString()),
      statuses: applications.map(app => app.status)
    });

    return applications;
  } catch (error) {
    logger.error('Error getting applications for user:', error);
    return [];
  }
}

/**
 * Get all applications for a student or group
 * @param studentId - Student ID
 * @param groupId - Group ID
 * @returns Array of applications
 */
export async function getUserApplications(
  studentId?: mongoose.Types.ObjectId,
  groupId?: mongoose.Types.ObjectId
): Promise<IApplication[]> {
  try {
    const query: any = {};
    if (studentId) query.studentId = studentId;
    if (groupId) query.groupId = groupId;

    logger.info('Querying applications with:', {
      query,
      studentId: studentId?.toString(),
      groupId: groupId?.toString()
    });

    const applications = await Application.find(query)
      .populate('projectId', 'title brief facultyName department')
      .populate({
        path: 'groupId',
        populate: [
          { path: 'members', select: 'name email studentId' },
          { path: 'leaderId', select: 'name email studentId' }
        ]
      })
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 });

    logger.info('Applications query result:', {
      count: applications.length,
      applicationIds: applications.map(app => app._id?.toString()),
      statuses: applications.map(app => app.status)
    });

    return applications;
  } catch (error) {
    logger.error('Error getting user applications:', error);
    return [];
  }
}

/**
 * Get approved application for a student or group
 * @param studentId - Student ID
 * @param groupId - Group ID
 * @returns Approved application or null
 */
export async function getApprovedApplication(
  studentId?: mongoose.Types.ObjectId,
  groupId?: mongoose.Types.ObjectId
): Promise<IApplication | null> {
  try {
    const query: any = { status: 'approved' };
    if (studentId) query.studentId = studentId;
    if (groupId) query.groupId = groupId;

    logger.info('Querying approved application with:', {
      query,
      studentId: studentId?.toString(),
      groupId: groupId?.toString()
    });

    const application = await Application.findOne(query)
      .populate('projectId', 'title brief facultyName department')
      .populate('reviewedBy', 'name email')
      .populate({
        path: 'groupId',
        populate: [
          { path: 'members', select: 'name email studentId' },
          { path: 'leaderId', select: 'name email studentId' }
        ]
      })
      .populate('studentId', 'name email studentId');

    logger.info('Approved application query result:', {
      found: !!application,
      applicationId: application?._id?.toString(),
      status: application?.status,
      projectId: application?.projectId?._id?.toString()
    });

    return application;
  } catch (error) {
    logger.error('Error getting approved application:', error);
    return null;
  }
}

/**
 * Get applications for a faculty member's projects
 * @param facultyId - Faculty ID
 * @param projectType - Optional project type filter
 * @returns Array of applications
 */
export async function getFacultyApplications(
  facultyId: mongoose.Types.ObjectId,
  trackId?: mongoose.Types.ObjectId | string,
  filters?: { status?: IApplication['status']; projectId?: string; q?: string }
): Promise<IApplication[]> {
  try {
    // Get faculty's projects
    const query: any = { facultyId };
    if (trackId) query.trackId = trackId;
    const projects = await Project.find(query).select('_id');
    let projectIds = projects.map(p => p._id);
    if (filters?.projectId) {
      projectIds = projectIds.filter(id => id.toString() === filters.projectId);
    }

    const applicationQuery: any = { projectId: { $in: projectIds } };
    if (filters?.status) applicationQuery.status = filters.status;

    // Get applications for these projects only. Group members' own cgpa/
    // department/specialisation come straight from their User doc — there is
    // no separate per-member submission step, so this is always up to date.
    const applications = await Application.find(applicationQuery)
      .populate('studentId', 'name email studentId department')
      .populate({
        path: 'groupId',
        populate: [
          { path: 'leaderId', select: 'name email studentId' },
          { path: 'members', select: 'name email studentId cgpa department specialisation' }
        ]
      })
      .populate('projectId', 'title brief facultyName')
      .sort({ createdAt: -1 })
      .lean();

    // Authoritative "already assigned to a project" flag — independent of
    // THIS application's own status, since a group/solo student can be
    // assigned via a completely different application (the accept-cascade
    // releases every other pending one, but a *rejected* one is never
    // touched by that cascade and can go stale). Groups: the group populate
    // above has no field-limiting `select`, so `assignedProjectId` is already
    // on `app.groupId`. Solo: batched Enrollment lookup, since Enrollment is
    // a separate collection keyed by (userId, trackId).
    const soloPairs = applications
      .filter((a: any) => a.studentId && !a.groupId)
      .map((a: any) => ({ userId: String(a.studentId._id ?? a.studentId), trackId: String(a.trackId) }));
    const soloUserIds = [...new Set(soloPairs.map(p => p.userId))];
    const soloTrackIds = [...new Set(soloPairs.map(p => p.trackId))];
    const soloEnrollments = soloUserIds.length
      ? await Enrollment.find({
          userId: { $in: soloUserIds }, trackId: { $in: soloTrackIds }, status: 'active',
        }).select('userId trackId projectId').lean()
      : [];
    const assignedProjectByUserTrack = new Map(
      soloEnrollments.map((e: any) => [`${String(e.userId)}:${String(e.trackId)}`, e.projectId])
    );

    const withAssignment = applications.map((a: any) => ({
      ...a,
      alreadyAssigned: a.groupId
        ? !!a.groupId.assignedProjectId
        : !!assignedProjectByUserTrack.get(`${String(a.studentId?._id ?? a.studentId)}:${String(a.trackId)}`),
    }));

    // Free-text triage search across applicant/member names, emails and reg numbers
    if (filters?.q) {
      const rx = new RegExp(filters.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const matches = (u: any) => u && (rx.test(u.name ?? '') || rx.test(u.email ?? '') || rx.test(u.studentId ?? ''));
      return withAssignment.filter((app: any) =>
        matches(app.studentId)
        || matches(app.groupId?.leaderId)
        || (app.groupId?.members ?? []).some(matches)
        || rx.test(app.projectId?.title ?? '')
      ) as any;
    }

    return withAssignment as any;
  } catch (error) {
    logger.error('Error getting faculty applications:', error);
    return [];
  }
}

/**
 * Accept an application
 * @param applicationId - Application ID
 * @param projectId - Project to assign
 * @param facultyId - Faculty ID accepting the application
 * @returns Updated application
 */
export async function acceptApplication(
  applicationId: string | mongoose.Types.ObjectId,
  projectId: mongoose.Types.ObjectId,
  facultyId: mongoose.Types.ObjectId,
  actor?: AuditActor
): Promise<IApplication> {
  try {
    const application = await Application.findById(applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    if (application.status !== 'pending') {
      throw new Error('Application is not in pending status');
    }

    // Verify project matches the application's project
    if (application.projectId.toString() !== projectId.toString()) {
      throw new Error('Project does not match this application');
    }

    // Verify project belongs to faculty
    const project = await Project.findOne({ _id: projectId, facultyId });
    if (!project) {
      throw new Error('Project not found or does not belong to faculty');
    }

    // Check if project is already assigned
    if (project.status === 'assigned') {
      throw new Error('Project is already assigned to another student/group');
    }

    // Official project ID (D14) is generated at acceptance from the track's
    // token pattern, replacing the interim listing ID assigned at creation.
    const leadStudentId = application.studentId
      ?? (await Group.findById(application.groupId).select('leaderId'))?.leaderId;
    const leadStudent = leadStudentId
      ? await User.findById(leadStudentId).select('studentId email')
      : null;
    const interimProjectId = project.projectId;
    const officialProjectId = await generateProjectId(application.trackId, {
      batchYear: resolveBatchYear(leadStudent),
      facultyIdNumber: project.facultyIdNumber,
    });

    // Update application
    application.status = 'approved';
    application.reviewedBy = facultyId;
    application.reviewedAt = new Date();
    await application.save();

    // Update project status
    project.projectId = officialProjectId;
    project.status = 'assigned';
    project.assignedTo = application.groupId || application.studentId;
    await project.save();

    await audit({
      actor: actor ?? { userId: facultyId },
      action: 'application.accept',
      entity: 'Application',
      entityId: application._id,
      before: { status: 'pending', projectListingId: interimProjectId },
      after: { status: 'approved', projectCode: officialProjectId, projectId: projectId.toString() },
      termId: application.termId,
    });

    // Update group status and enrollment assignments if group application
    if (application.groupId) {
      // Get the next group number within this track
      const maxGroupNumber = await Group.findOne({
        trackId: application.trackId,
        groupNumber: { $exists: true }
      })
        .sort({ groupNumber: -1 })
        .select('groupNumber');

      const nextGroupNumber = maxGroupNumber ? maxGroupNumber.groupNumber! + 1 : 1;

      // Update group
      await Group.findByIdAndUpdate(application.groupId, {
        status: 'approved',
        assignedProjectId: projectId,
        assignedFacultyId: facultyId,
        groupNumber: nextGroupNumber
      });

      // Record project/faculty assignment on each member's enrollment (P1)
      const group = await Group.findById(application.groupId);
      if (group && group.members) {
        await Enrollment.updateMany(
          { userId: { $in: group.members }, trackId: application.trackId },
          {
            projectId,
            facultyId,
            groupId: application.groupId
          }
        );
        logger.info(`Updated ${group.members.length} member enrollments with project assignment`);
      }

      logger.info(`Assigned group number ${nextGroupNumber} to group ${application.groupId}`);
    } else if (application.studentId) {
      // Record project/faculty assignment on the solo student's enrollment
      await Enrollment.updateOne(
        { userId: application.studentId, trackId: application.trackId },
        {
          projectId,
          facultyId,
          $unset: { groupId: 1 }
        }
      );
      logger.info(`Updated solo student ${application.studentId} enrollment with project assignment`);
    }

    // Cascade 1 — the winners leave the marketplace: release ALL other pending
    // applications from the same student/group (other projects, other faculty).
    const ownOthersQuery: any = {
      _id: { $ne: applicationId },
      status: 'pending'
    };
    if (application.groupId) {
      ownOthersQuery.groupId = application.groupId;
    } else if (application.studentId) {
      ownOthersQuery.studentId = application.studentId;
    }
    const ownOthers = await Application.updateMany(
      ownOthersQuery,
      {
        status: 'released',
        reviewedBy: facultyId,
        reviewedAt: new Date(),
        $set: {
          'metadata.cascade': 'own-acceptance',
          'metadata.releaseReason': 'Accepted to another project'
        }
      }
    );

    // Cascade 2 (P3 item 6) — the project leaves the marketplace: every other
    // pending application on project Y is released, each applicant notified,
    // and their quota slot regained (quota counts pending applications only).
    const competitors = await Application.find({
      _id: { $ne: application._id },
      projectId: project._id,
      status: 'pending'
    });
    for (const competitor of competitors) {
      competitor.status = 'released';
      competitor.reviewedBy = facultyId;
      competitor.reviewedAt = new Date();
      competitor.metadata = {
        ...competitor.metadata,
        cascade: 'project-assigned',
        releaseReason: 'Project assigned to another applicant'
      };
      await competitor.save();

      await audit({
        actor: actor ?? { userId: facultyId },
        action: 'application.release.cascade',
        entity: 'Application',
        entityId: competitor._id,
        before: { status: 'pending' },
        after: { status: 'released', reason: 'project-assigned' },
        termId: competitor.termId,
      });

      for (const userId of await applicantUserIds(competitor)) {
        await sendNotification({
          userId,
          templateKey: 'application.released',
          data: { projectTitle: project.title },
        }).catch(() => undefined);
      }
    }

    // Notify every accepted applicant with the official project ID.
    for (const userId of await applicantUserIds(application)) {
      await sendNotification({
        userId,
        templateKey: 'application.accepted',
        data: {
          projectTitle: project.title,
          facultyName: project.facultyName,
          projectCode: officialProjectId,
        },
      }).catch(() => undefined);
    }

    logger.info(
      `Application ${applicationId} accepted for project ${projectId} as ${officialProjectId}. ` +
      `Released ${ownOthers.modifiedCount} own and ${competitors.length} competing applications.`
    );
    return application;
  } catch (error) {
    logger.error('Error accepting application:', error);
    throw error;
  }
}

/**
 * Reject an application
 * @param applicationId - Application ID
 * @param facultyId - Faculty ID rejecting the application
 * @param reason - Optional rejection reason
 * @returns Updated application
 */
export async function rejectApplication(
  applicationId: string | mongoose.Types.ObjectId,
  facultyId: mongoose.Types.ObjectId,
  reason?: string,
  actor?: AuditActor
): Promise<IApplication> {
  try {
    const application = await Application.findById(applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    if (application.status !== 'pending') {
      throw new Error('Application is not in pending status');
    }

    application.status = 'rejected';
    application.reviewedBy = facultyId;
    application.reviewedAt = new Date();
    if (reason) {
      application.metadata = { ...application.metadata, rejectionReason: reason };
    }
    await application.save();

    await audit({
      actor: actor ?? { userId: facultyId },
      action: 'application.reject',
      entity: 'Application',
      entityId: application._id,
      before: { status: 'pending' },
      after: { status: 'rejected', reason },
      termId: application.termId,
    });

    const project = await Project.findById(application.projectId).select('title');
    for (const userId of await applicantUserIds(application)) {
      await sendNotification({
        userId,
        templateKey: 'application.rejected',
        data: { projectTitle: project?.title ?? 'the project', reason },
      }).catch(() => undefined);
    }

    logger.info(`Application ${applicationId} rejected`);
    return application;
  } catch (error) {
    logger.error('Error rejecting application:', error);
    throw error;
  }
}

/**
 * Revoke an application
 * @param applicationId - Application ID to revoke
 * @param userId - ID of the user requesting revocation
 * @returns Object indicating success
 */
export async function revokeApplication(
  applicationId: string | mongoose.Types.ObjectId,
  userId: mongoose.Types.ObjectId
): Promise<{ success: boolean; message: string }> {
  try {
    const application = await Application.findById(applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    // Only pending applications can be revoked
    if (application.status !== 'pending') {
      throw new Error(`Cannot revoke application with status: ${application.status}`);
    }

    // Verify ownership. Member-initiated revoke (P3 item 4): ANY group member
    // may revoke a pending group application — it is reversible within quota —
    // with every member notified and the actor recorded in the audit trail.
    let notifyUserIds: mongoose.Types.ObjectId[] = [];
    if (application.groupId) {
      const group = await Group.findById(application.groupId);
      if (!group) {
        throw new Error('Group associated with application not found');
      }

      const isMember = group.members.some(m => (m as any)._id?.toString?.() === userId.toString() || m.toString() === userId.toString());
      if (!isMember) {
        throw new Error('Only members of the applying group can revoke this application');
      }
      notifyUserIds = group.members.filter(m => m.toString() !== userId.toString()) as mongoose.Types.ObjectId[];
    } else {
      // For solo applications, only the student who applied can revoke
      if (application.studentId!.toString() !== userId.toString()) {
        throw new Error('You do not have permission to revoke this application');
      }
    }

    await audit({
      actor: { userId },
      action: 'application.revoke',
      entity: 'Application',
      entityId: application._id,
      before: {
        status: application.status,
        projectId: application.projectId.toString(),
        groupId: application.groupId?.toString(),
        studentId: application.studentId?.toString(),
      },
      termId: application.termId,
    });

    await Application.findByIdAndDelete(applicationId);

    const project = await Project.findById(application.projectId).select('title');
    const actorUser = await User.findById(userId).select('name');
    for (const memberId of notifyUserIds) {
      await sendNotification({
        userId: memberId,
        templateKey: 'application.revoked',
        data: { projectTitle: project?.title ?? 'the project', actorName: actorUser?.name ?? 'a group member' },
      }).catch(() => undefined);
    }

    logger.info(`Application ${applicationId} revoked by user ${userId}`);

    return { success: true, message: 'Application revoked successfully' };
  } catch (error: any) {
    logger.error('Error revoking application:', error);
    throw error;
  }
}

/**
 * Unfreeze an application (coordinator only)
 * @param applicationId - Application ID
 * @returns Updated application
 */
export async function unfreezeApplication(
  applicationId: string | mongoose.Types.ObjectId
): Promise<IApplication> {
  try {
    const application = await Application.findById(applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    application.isFrozen = false;
    await application.save();

    logger.info(`Application ${applicationId} unfrozen`);
    return application;
  } catch (error) {
    logger.error('Error unfreezing application:', error);
    throw error;
  }
}

/**
 * Get all applications (coordinator/admin)
 * @param filters - Optional filters
 * @returns Array of applications
 */
export async function getAllApplications(filters?: {
  trackId?: mongoose.Types.ObjectId | string;
  status?: IApplication['status'];
  semester?: number;
  instituteId?: string;
}): Promise<IApplication[]> {
  try {
    const query: any = {};
    if (filters?.trackId) query.trackId = filters.trackId;
    if (filters?.status) query.status = filters.status;
    if (filters?.semester) query.semester = filters.semester;
    if (filters?.instituteId) query.instituteId = filters.instituteId;

    return await Application.find(query)
      .populate('studentId', 'name email studentId department')
      .populate('groupId')
      .populate('projectId', 'title abstract facultyName')
      .populate('assignedProject', 'title abstract facultyName')
      .sort({ submittedAt: -1 });
  } catch (error) {
    logger.error('Error getting all applications:', error);
    return [];
  }
}
