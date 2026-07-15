import { Group } from '../models/Group';
import { User } from '../models/User';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';

/**
 * Check if a student is a group leader
 * @param userId - User ID to check
 * @returns true if user is a group leader
 */
export async function isGroupLeader(userId: string | mongoose.Types.ObjectId): Promise<boolean> {
    try {
        const objectId = typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;

        const group = await Group.findOne({
            leaderId: objectId,
            status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
        });

        return !!group;
    } catch (error) {
        logger.error('Error checking group leader status:', error);
        return false;
    }
}

/**
 * Check if a faculty member is a coordinator
 * @param userId - User ID to check
 * @returns true if user is a coordinator
 */
export async function isCoordinator(userId: string | mongoose.Types.ObjectId): Promise<boolean> {
    try {
        const user = await User.findById(userId);
        if (!user) {
            return false;
        }

        // Check if user is faculty with isCoordinator flag or is admin
        return (user.role === 'faculty' && user.isCoordinator) || user.role === 'admin';
    } catch (error) {
        logger.error('Error checking coordinator status:', error);
        return false;
    }
}

/**
 * Get enhanced user role information including sub-roles.
 * External-evaluator status is no longer a role concern: panel membership is
 * data on the P6 Panel model, resolved by panelService where needed.
 */
export async function getEnhancedUserRole(userId: string | mongoose.Types.ObjectId) {
    try {
        const user = await User.findById(userId);
        if (!user) {
            return null;
        }

        const [groupLeader, coordinator] = await Promise.all([
            user.role === 'student' ? isGroupLeader(userId) : Promise.resolve(false),
            user.role === 'faculty' ? isCoordinator(userId) : Promise.resolve(false)
        ]);

        // Admin users should have coordinator privileges
        const isCoordinatorRole = user.role === 'admin' || coordinator;

        // Determine effective role: admin stays admin, otherwise use coordinator if applicable
        let effectiveRole: import('./authService').EffectiveRole = user.role;
        if (user.role === 'faculty' && isCoordinatorRole) {
            effectiveRole = 'coordinator';
        }

        return {
            baseRole: user.role,
            isGroupLeader: groupLeader,
            isCoordinator: isCoordinatorRole,
            effectiveRole: effectiveRole
        };
    } catch (error) {
        logger.error('Error getting enhanced user role:', error);
        return null;
    }
}

/**
 * Assign Group_Leader role to a student when they create a group
 * This is handled automatically by the Group model, but this function
 * can be used to verify or update the status
 * @param userId - User ID
 * @param groupId - Group ID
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
