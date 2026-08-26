import mongoose from 'mongoose';
import { User, IUser } from '../models/User';
import { logger } from '../utils/logger';
import { audit } from './auditService';
import { CustomError } from '../middleware/errorHandler';
import { invalidateAuthContext } from './authContextCache';
import { resolveInstituteForEmail } from './systemConfigService';

export class RoleUpdateError extends CustomError {
  constructor(code: string, message: string, statusCode = 400) {
    super(message, statusCode, code);
  }
}

export interface UserSearchFilters {
  role?: 'student' | 'faculty' | 'admin' | 'view-only' | 'coordinator' | 'institute-admin';
  department?: string;
  year?: number;
  search?: string; // Search by name or email
  limit?: number;
  skip?: number;
}

/**
 * Get all users with optional filtering and search
 * @param filters - Search and filter criteria
 * @returns List of users
 */
export async function getUsers(filters: UserSearchFilters = {}): Promise<IUser[]> {
  try {
    const query: any = {};

    // Role filter
    if (filters.role) {
      query.role = filters.role;
    }

    // Search filter (name or email)
    if (filters.search) {
      query.$or = [
        { name: { $regex: filters.search, $options: 'i' } },
        { email: { $regex: filters.search, $options: 'i' } }
      ];
    }

    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .limit(filters.limit || 50)
      .skip(filters.skip || 0);

    return users;

  } catch (error) {
    logger.error('Failed to get users:', error);
    throw error;
  }
}

/**
 * Update user role — global admin (Master Control) or, since M3, an
 * institute-admin managing their own institute's scoped user list.
 * MD13's institute-side admin *transfer* is a distinct atomic operation
 * (see transferInstituteAdmin below); this plain PATCH must never be how
 * the institute-admin role itself changes hands when the caller isn't the
 * global admin — enforced below via `callerInstituteId`.
 * @param userId - User ID to update
 * @param newRole - New role to assign
 * @param adminId - Actor performing the update
 * @param callerInstituteId - Set when the caller is an institute-admin (not
 *   the global admin): pins the target to the caller's own institute (404 on
 *   a cross-institute target, same as every other M1-widened route) and
 *   blocks any transition into/out of 'institute-admin' via this route —
 *   that role can only move via the atomic transfer, never a plain set.
 * @returns Updated user, plus a non-blocking warning when assigning/removing
 *   'institute-admin' would leave the institute with >1 or 0 institute-admins
 *   (MD13: only the global-admin path may ever increase the count,
 *   deliberately, with an audit entry and this warning — never blocked
 *   outright).
 */
export async function updateUserRole(
  userId: string,
  newRole: 'student' | 'faculty' | 'admin' | 'view-only' | 'coordinator' | 'institute-admin',
  adminId: string,
  callerInstituteId?: string
): Promise<{ user: IUser; warning?: string }> {
  try {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const oldRole = user.role;
    const oldIsCoordinator = user.isCoordinator;

    if (callerInstituteId) {
      if (!user.instituteId || user.instituteId.toString() !== callerInstituteId) {
        throw new RoleUpdateError('USER_NOT_FOUND', 'User not found', 404);
      }
      if (newRole === 'institute-admin' || oldRole === 'institute-admin') {
        throw new RoleUpdateError('USE_TRANSFER_FLOW', 'Institute-admin role changes must go through the transfer flow, not a direct role edit.');
      }
      // A platform-wide global-admin grant is not an institute-scoped decision at all — only the
      // global admin's own Master Control (no callerInstituteId) may create or remove one.
      if (newRole === 'admin' || oldRole === 'admin') {
        throw new RoleUpdateError('ADMIN_ROLE_FORBIDDEN', 'Only the global admin can grant or remove the admin role.', 403);
      }
    }

    // MD13: students can never be institute-admin — server-side, not just a
    // filtered dropdown.
    if (newRole === 'institute-admin' && oldRole === 'student') {
      throw new RoleUpdateError('STUDENT_CANNOT_BE_INSTITUTE_ADMIN', 'Students cannot be assigned the institute-admin role');
    }

    // 'coordinator' is a faculty flag, not a base role (D10)
    const isCoordinatorSelection = newRole === 'coordinator';
    const finalRole: IUser['role'] = isCoordinatorSelection ? 'faculty' : newRole;

    // Only a GD8 global-admin account (no instituteId by design) can reach
    // this with `instituteId` unset — every other role already carries one.
    // A role change never crosses institutes, so there's nothing to ask the
    // caller for: resolve the destination straight from the account's own
    // email (same domain/allowlist resolution every other provisioning path
    // uses), the same way it'll resolve once this person actually logs in.
    // Relying on the pre-save hook's getSoleInstitute() fallback instead
    // would throw an opaque 500 the moment more than one institute is
    // resolvable — exactly the case in production today.
    if (!user.instituteId && finalRole !== 'admin') {
      const institute = await resolveInstituteForEmail(user.email);
      if (!institute) {
        throw new RoleUpdateError(
          'INSTITUTE_UNRESOLVABLE',
          `Can't determine which institute ${user.email} belongs to — it matches no institute's email domain or allowlist. Add it to one first.`
        );
      }
      user.instituteId = institute._id;
    }

    let warning: string | undefined;
    if (user.instituteId) {
      if (finalRole === 'institute-admin' && oldRole !== 'institute-admin') {
        const existingCount = await User.countDocuments({ instituteId: user.instituteId, role: 'institute-admin' });
        if (existingCount >= 1) {
          warning = `This institute will now have ${existingCount + 1} institute-admins.`;
        }
      } else if (oldRole === 'institute-admin' && finalRole !== 'institute-admin') {
        const remaining = await User.countDocuments({ instituteId: user.instituteId, role: 'institute-admin', _id: { $ne: user._id } });
        if (remaining === 0) {
          warning = 'This institute will be left with no institute-admin.';
        }
      }
    }

    // MD14: isCoordinator is independent of which base role gets selected here,
    // except at its two edges — explicitly picking the "Coordinator" pseudo-role
    // forces it true (and the base role to faculty, as before), and moving to a
    // role that can never carry it (student/view-only/admin) forces it false.
    // Selecting 'faculty' or 'institute-admin' directly *preserves* whatever the
    // user already had — this is what lets an institute-admin keep coordinator
    // status across a plain role edit instead of every unrelated change to
    // their role silently wiping it (and symmetrically, what lets a role edit
    // that merely confirms 'institute-admin' pick up a coordinator grant intended
    // alongside it, via the caller setting isCoordinator before calling save()
    // elsewhere is not this function's concern — see setCoordinatorFlag below).
    const nextIsCoordinator = isCoordinatorSelection
      ? true
      : (finalRole === 'faculty' || finalRole === 'institute-admin')
        ? !!user.isCoordinator
        : false;

    // Apply changes
    user.role = finalRole;
    user.isCoordinator = nextIsCoordinator;

    // Reset faculty/institute-admin-specific flags if moving to a role that
    // can never carry them.
    if (finalRole === 'student' || finalRole === 'view-only' || finalRole === 'admin') {
      user.coordinatorProjectTypeId = undefined;
      // We keep facultyId if it exists as it might be useful for historical tracking,
      // but role-based access will now block faculty features.
    }

    await user.save();

    logger.info(`User role updated: ${userId} from ${oldRole}${oldIsCoordinator ? ' (Coordinator)' : ''} to ${newRole} by admin ${adminId}`);

    await audit({
      actor: { userId: adminId },
      action: 'user.role-update',
      entity: 'User',
      entityId: userId,
      before: { role: oldRole, isCoordinator: oldIsCoordinator },
      after: { role: finalRole, isCoordinator: nextIsCoordinator },
    });

    return { user, warning };

  } catch (error) {
    logger.error(`Failed to update user role for ${userId}:`, error);
    throw error;
  }
}

export class CoordinatorFlagError extends CustomError {
  constructor(code: string, message: string, statusCode = 400) {
    super(message, statusCode, code);
  }
}

/**
 * MD14: grants or revokes the coordinator flag independently of base role —
 * the mechanism that lets an institute-admin also hold coordinator access
 * (dual-role, switchable dashboard), on top of the pre-existing faculty
 * coordinator flag. Only 'faculty' and 'institute-admin' can carry it: every
 * other role either can't meaningfully use it (student/view-only) or already
 * has strictly broader access without it (admin — see roleService.ts).
 *
 * Two callers: the global admin's Master Control (any user, any institute —
 * see PATCH /admin/users/:userId/coordinator-flag), and an institute-admin's
 * own self-service toggle (always self-targeted — see
 * PATCH /institutes/me/coordinator-flag). `callerInstituteId` is set only for
 * the latter's institute-scoping equivalent if ever needed by a future
 * non-self caller; today's self path passes no cross-institute risk since it
 * only ever acts on the caller's own id.
 */
export async function setCoordinatorFlag(
  userId: string,
  isCoordinator: boolean,
  actorId: string,
  opts: { callerInstituteId?: string } = {}
): Promise<IUser> {
  const user = await User.findById(userId);
  if (!user) {
    throw new CoordinatorFlagError('USER_NOT_FOUND', 'User not found', 404);
  }
  if (opts.callerInstituteId && user.instituteId?.toString() !== opts.callerInstituteId) {
    throw new CoordinatorFlagError('USER_NOT_FOUND', 'User not found', 404);
  }
  if (user.role !== 'faculty' && user.role !== 'institute-admin') {
    throw new CoordinatorFlagError(
      'ROLE_CANNOT_COORDINATE',
      'Only faculty and institute-admin users can hold the coordinator flag'
    );
  }

  const before = !!user.isCoordinator;
  if (before === isCoordinator) {
    return user; // Idempotent no-op — nothing to save or audit.
  }

  user.isCoordinator = isCoordinator;
  await user.save();

  await audit({
    actor: { userId: actorId },
    action: 'user.coordinator-flag-change',
    entity: 'User',
    entityId: user._id,
    before: { isCoordinator: before },
    after: { isCoordinator },
  });

  return user;
}

export class InstituteAdminTransferError extends CustomError {
  constructor(code: string, message: string, statusCode = 400) {
    super(message, statusCode, code);
  }
}

/**
 * MD13: the institute-side path to reassigning institute-admin — an atomic
 * transfer (promote target, demote actor to faculty), never a plain role
 * set, and never able to increase the institute-admin count. Rejects
 * transfer-to-self, transfer to a student, and cross-institute transfer with
 * specific errors.
 *
 * MD14: `isCoordinator` is deliberately NOT touched by either write below —
 * it's per-person, not tied to which "slot" (institute-admin vs faculty)
 * someone currently occupies. An actor who was institute-admin-and-coordinator
 * stays a coordinator after demoting to faculty; a target who was already a
 * faculty-coordinator keeps that status the instant they become
 * institute-admin (immediately dual-role, no separate grant needed). Only the
 * `role` field itself changes hands here.
 *
 * No DB transaction: the app's Mongo deployment isn't guaranteed to be a
 * replica set (mongodb-memory-server's default test topology isn't one
 * either — verified directly, `startTransaction` fails there). A single
 * `bulkWrite`, ordered, **promote-target-first**: a transient window with two
 * institute-admins is a bounded, self-correcting over-grant; a window with
 * zero is a lockout. The plan already accepts this exact trade-off elsewhere
 * (MD9, coordinator scoping) — never do it the other way around.
 */
export async function transferInstituteAdmin(
  actorId: string,
  actorInstituteId: string,
  targetUserId: string
): Promise<{ actor: IUser; target: IUser }> {
  if (targetUserId === actorId) {
    throw new InstituteAdminTransferError('TRANSFER_SELF', 'You are already this institute\'s admin.');
  }

  const target = await User.findById(targetUserId);
  if (!target) {
    throw new InstituteAdminTransferError('USER_NOT_FOUND', 'Target user not found', 404);
  }
  if (target.instituteId?.toString() !== actorInstituteId) {
    throw new InstituteAdminTransferError('CROSS_INSTITUTE_TRANSFER', 'Cannot transfer institute-admin to a user outside your institute');
  }
  if (target.role === 'student') {
    throw new InstituteAdminTransferError('STUDENT_CANNOT_BE_ADMIN', 'Students cannot be assigned the institute-admin role');
  }

  await User.bulkWrite([
    {
      updateOne: {
        filter: { _id: target._id, instituteId: new mongoose.Types.ObjectId(actorInstituteId), role: { $ne: 'student' } },
        update: { $set: { role: 'institute-admin' } },
      },
    },
    {
      updateOne: {
        filter: { _id: new mongoose.Types.ObjectId(actorId), role: 'institute-admin' },
        update: { $set: { role: 'faculty' } },
      },
    },
  ], { ordered: true });

  // bulkWrite bypasses document middleware — the post('save')/post(
  // 'findOneAndUpdate') hooks that normally invalidate the auth-context
  // cache never fire, so both entries are dropped explicitly. This is the
  // one thing that makes "the demoted actor's next request resolves as
  // faculty immediately" (MD13) actually true. Done before the result check
  // below since a partial write can still have changed either document.
  invalidateAuthContext(actorId);
  invalidateAuthContext(target._id);

  const [updatedActor, updatedTarget] = await Promise.all([
    User.findById(actorId),
    User.findById(target._id),
  ]);

  // Assert the resulting document state rather than trusting
  // result.modifiedCount: MongoDB reports 0 modified (though matched) for a
  // $set writing a value that already equals what's stored. A duplicate
  // request (double-click, retry after a dropped response) whose first
  // attempt already applied one or both writes would undercount here even
  // though the state coming out the other end is exactly right — checking
  // the actual documents instead means a genuinely-idempotent retry
  // succeeds, and only a truly wrong end state (a concurrent mutation raced
  // one of the two filters above) still 409s.
  if (updatedTarget?.role !== 'institute-admin' || updatedActor?.role !== 'faculty') {
    throw new InstituteAdminTransferError(
      'TRANSFER_FAILED',
      'Transfer did not complete as expected — institute-admin state may have changed concurrently. Please retry.',
      409
    );
  }

  logger.info(`Institute-admin transferred: ${actorId} -> ${targetUserId} (institute ${actorInstituteId})`);

  return { actor: updatedActor!, target: updatedTarget! };
}

/**
 * Delete a user (global admin, or since M3 an institute-admin deleting
 * within their own institute), with safety checks.
 * @param userId - User ID to delete
 * @param adminId - Actor performing the deletion
 * @param callerInstituteId - Set when the caller is an institute-admin: 404s
 *   a cross-institute target rather than deleting/leaking it, same pattern
 *   as updateUserRole above.
 */
export async function deleteUser(userId: string, adminId: string, callerInstituteId?: string): Promise<void> {
  try {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    if (callerInstituteId && (!user.instituteId || user.instituteId.toString() !== callerInstituteId)) {
      throw new Error('User not found');
    }

    // Safety check: don't allow deleting the last admin
    if (user.role === 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        throw new Error('Cannot delete the last admin user');
      }
    }

    // MD13: institute-admin count can only ever change via the atomic
    // transfer or the global-admin role-edit route — never a delete, which
    // would silently leave the institute admin-less with no warning at all.
    if (user.role === 'institute-admin') {
      throw new Error('Cannot delete an institute-admin — transfer the role to someone else first');
    }

    const userEmail = user.email.toLowerCase();
    const userRole = user.role;

    // Delete the user
    await User.findByIdAndDelete(userId);

    logger.info(`User permanently deleted: ${userId} (${userEmail}) by admin ${adminId}`);

    await audit({
      actor: { userId: adminId },
      action: 'user.delete',
      entity: 'User',
      entityId: userId,
      before: { email: userEmail, role: userRole },
    });

  } catch (error) {
    logger.error(`Failed to delete user ${userId}:`, error);
    throw error;
  }
}

// Eligibility and Faculty Roster functions removed - collections dropped from database
// Authorization now based on User model fields: role, isCoordinator, department

/**
 * Get system statistics
 * @returns System statistics
 */
export async function getSystemStats(): Promise<{
  users: { total: number; byRole: Record<string, number> };
  projects: { total: number; published: number; byType: Record<string, number> };
  applications: { total: number; pending: number; approved: number; rejected: number };
  groups: { total: number; byStatus: Record<string, number> };
}> {
  try {
    // Get user statistics
    const totalUsers = await User.countDocuments();
    const usersByRole = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);

    // Get project statistics (placeholder - will be implemented when Project model is available)
    const projectStats = {
      total: 0,
      published: 0,
      byType: {} as Record<string, number>
    };

    // Get application statistics (placeholder)
    const applicationStats = {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0
    };

    // Get group statistics (placeholder)
    const groupStats = {
      total: 0,
      byStatus: { forming: 0, applied: 0, approved: 0 }
    };

    return {
      users: {
        total: totalUsers,
        byRole: usersByRole.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {} as Record<string, number>)
      },
      projects: projectStats,
      applications: applicationStats,
      groups: groupStats
    };

  } catch (error) {
    logger.error('Failed to get system stats:', error);
    throw error;
  }
}

/**
 * Create a new course (DISABLED - model removed)
 * @param courseData - Course data
 * @param adminId - Admin creating the course
 * @returns Error - functionality disabled
 */
export async function createCourse(
  courseData: {
    code: string;
    title: string;
    description?: string;
    credits: number;
    facultyId: string;
    semester: 'Fall' | 'Spring' | 'Summer';
    year: number;
  },
  adminId: string
): Promise<any> {
  throw new Error('Course functionality has been disabled - model removed');
}

/**
 * Generate reports (placeholder implementation)
 * @param reportType - Type of report to generate
 * @param filters - Report filters
 * @returns Report data
 */
export async function generateReports(
  reportType: 'users' | 'projects' | 'applications' | 'evaluations',
  filters: Record<string, any> = {}
): Promise<{
  assessmentReport?: any[];
  gradingLatencyReport?: any[];
  activityReport?: any[];
}> {
  try {
    logger.info(`Generating ${reportType} report with filters:`, filters);

    // Placeholder implementation - will be enhanced in future tasks
    const reports = {
      assessmentReport: [],
      gradingLatencyReport: [],
      activityReport: []
    };

    return reports;
  } catch (error) {
    logger.error('Failed to generate reports:', error);
    throw error;
  }
}

// All eligibility and faculty roster functions removed
// Authorization is now based on User model fields: role, isCoordinator, department
