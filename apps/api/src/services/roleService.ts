import { Group } from '../models/Group';
import { User } from '../models/User';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import {
  AuthContext,
  getCachedAuthContext,
  setCachedAuthContext,
} from './authContextCache';

export type { AuthContext } from './authContextCache';
export { invalidateAuthContext, clearAuthContextCache } from './authContextCache';

/**
 * Resolve everything the auth middleware needs about a user in ≤2 queries,
 * cached in-process for 60s (9B.1 readiness sweep item 1 — replaces the
 * former getEnhancedUserRole cascade that re-fetched the User and probed
 * coordinator status with separate queries on every request).
 * Returns null when the user no longer exists.
 */
export async function getAuthContext(userId: string): Promise<AuthContext | null> {
  const cached = getCachedAuthContext(userId);
  if (cached) return cached;

  const user = await User.findById(userId)
    .select('email name role isCoordinator instituteId')
    .lean();
  if (!user) return null;

  // Coordinator derives from the already-loaded doc (no second User query);
  // the only extra query is the Group-leader probe, and only for students.
  // MD14: institute-admin can now carry the flag too (dual-role) — unlike
  // faculty, this never coerces `role` to 'coordinator' (auth.ts's billing/
  // export-grant gates and MD13's admin-count query both key off the literal
  // 'institute-admin' role; coercing it away would silently break both).
  const isCoordinatorRole = user.role === 'admin'
    || (user.role === 'faculty' && !!user.isCoordinator)
    || (user.role === 'institute-admin' && !!user.isCoordinator);
  const groupLeader = user.role === 'student'
    ? !!(await Group.findOne({
        leaderId: user._id,
        status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
      }).select('_id').lean())
    : false;

  const ctx: AuthContext = {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role === 'faculty' && isCoordinatorRole ? 'coordinator' : user.role,
    isGroupLeader: groupLeader,
    isCoordinator: isCoordinatorRole,
    instituteId: user.instituteId?.toString(),
  };

  setCachedAuthContext(userId, ctx);
  return ctx;
}

/**
 * Verify a user really is the leader of a group (used by groupService after
 * group creation as a consistency assertion).
 */
export async function assignGroupLeaderRole(
    userId: string | mongoose.Types.ObjectId,
    groupId: string | mongoose.Types.ObjectId
): Promise<void> {
    try {
        const objectUserId = typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;
        const objectGroupId = typeof groupId === 'string' ? new mongoose.Types.ObjectId(groupId) : groupId;

        const group = await Group.findById(objectGroupId);
        if (!group) {
            throw new Error('Group not found');
        }

        if (group.leaderId.toString() !== objectUserId.toString()) {
            throw new Error('User is not the leader of this group');
        }

        logger.info(`Group leader role confirmed for user ${userId} in group ${groupId}`);
    } catch (error) {
        logger.error('Error assigning group leader role:', error);
        throw error;
    }
}

// The legacy single-evaluator assign/remove helpers (externalEvaluatorId on
// Group) were retired in P6 — panel membership lives on the Panel model.
