import { Group, IGroup } from '../models/Group';
import { TermTrack, ITermTrack } from '../models/TermTrack';
import { Enrollment } from '../models/Enrollment';
import { User } from '../models/User';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { assignGroupLeaderRole } from './roleService';
import { sendNotification } from './notifications/notificationService';

/** The label every group notification uses for this group. */
function groupLabel(group: Pick<IGroup, 'groupName' | 'groupCode'>): string {
  return group.groupName ?? group.groupCode;
}

/**
 * Notify a set of members about a group event. Never throws — a failed
 * notification must not fail the membership mutation that triggered it
 * (mirrors joinRequestService's absorbIntoGroup).
 */
async function notifyMembers(
  memberIds: Array<mongoose.Types.ObjectId | string>,
  templateKey: string,
  data: Record<string, string>,
  exclude: Array<mongoose.Types.ObjectId | string> = []
): Promise<void> {
  const excluded = new Set(exclude.map(id => id.toString()));
  for (const memberId of memberIds) {
    if (excluded.has(memberId.toString())) continue;
    await sendNotification({ userId: memberId, templateKey, data }).catch(() => undefined);
  }
}

async function userName(userId: mongoose.Types.ObjectId | string): Promise<string> {
  const user = await User.findById(userId).select('name').lean();
  return user?.name ?? 'A student';
}

/**
 * Group service (P1): groups are keyed by (termId, trackId); size limits and solo
 * rules come from the track's groupRules — never hardcoded. Membership state lives
 * on Enrollment (userId, termId, trackId), replacing User.currentGroupId.
 */

async function requireTrack(trackId: string | mongoose.Types.ObjectId): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new Error('Track not found');
  if (track.status === 'archived') throw new Error('This track has been archived');
  return track;
}

/**
 * Generate a unique 6-character alphanumeric group code (globally unique).
 */
export async function generateGroupCode(): Promise<string> {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let attempts = 0;
  const maxAttempts = 10;

  while (attempts < maxAttempts) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += characters.charAt(Math.floor(Math.random() * characters.length));
    }

    const existing = await Group.findOne({ groupCode: code });
    if (!existing) return code;
    attempts++;
  }

  throw new Error('Failed to generate unique group code after maximum attempts');
}

/**
 * Create a new group within a track. The leader must hold an active Enrollment
 * on the track; group-size rules come from the track's groupRules.
 */
export async function createGroup(data: {
  leaderId: mongoose.Types.ObjectId;
  trackId: string | mongoose.Types.ObjectId;
  groupName?: string;
}): Promise<IGroup> {
  try {
    const { leaderId, trackId, groupName } = data;
    const track = await requireTrack(trackId);

    const enrollment = await Enrollment.findOne({ userId: leaderId, trackId, status: 'active' });
    if (!enrollment) {
      throw new Error('You are not enrolled in this track');
    }

    // Check if user is already leading or in a group on this track
    const existingGroup = await Group.findOne({
      members: leaderId,
      trackId,
      status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
    });

    if (existingGroup) {
      throw new Error('You are already in a group for this track');
    }

    const groupCode = await generateGroupCode();
    const groupId = `GRP-${groupCode}`;

    const group = new Group({
      groupId,
      groupCode,
      groupName,
      leaderId,
      members: [leaderId], // Leader is automatically a member
      termId: track.termId,
      trackId: track._id,
      status: 'forming'
    });

    await group.save();

    // Record membership on the leader's enrollment
    enrollment.groupId = group._id;
    await enrollment.save();

    // Assign Group_Leader role
    await assignGroupLeaderRole(leaderId, group._id);

    logger.info(`Group created: ${groupId} by user ${leaderId} on track ${trackId}`);
    return group;
  } catch (error) {
    logger.error('Error creating group:', error);
    throw error;
  }
}

/**
 * Join a group using group code. Enforces the track's maxSize rule.
 */
export async function joinGroup(
  userId: mongoose.Types.ObjectId,
  groupCode: string,
  trackId: string | mongoose.Types.ObjectId
): Promise<IGroup> {
  try {
    const track = await requireTrack(trackId);

    const enrollment = await Enrollment.findOne({ userId, trackId, status: 'active' });
    if (!enrollment) {
      throw new Error('You are not enrolled in this track');
    }

    // Check if user is a group leader on this track
    const isLeader = await Group.findOne({
      leaderId: userId,
      trackId,
      status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
    });

    if (isLeader) {
      throw new Error('Group leaders cannot join other groups');
    }

    // Check if user is already in a group for this track
    const existingMembership = await Group.findOne({
      members: userId,
      trackId,
      status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
    });

    if (existingMembership) {
      throw new Error('You are already in a group for this track');
    }

    // Find the group
    const group = await Group.findOne({
      groupCode,
      trackId,
      status: { $in: ['forming', 'complete'] } // Can join groups that are still forming or complete (but not yet full)
    });

    if (!group) {
      throw new Error('Group not found or no longer accepting members');
    }

    // Group size cap comes from the track's rules (D3)
    const maxSize = track.groupRules.maxSize;
    if (group.members.length >= maxSize) {
      throw new Error(`Group is full (maximum ${maxSize} members)`);
    }

    // Add user to group
    group.members.push(userId);

    // Update status to 'complete' once the track's minimum size is reached
    if (group.members.length >= track.groupRules.minSize && group.members.length >= 2) {
      group.status = 'complete';
    }

    await group.save();

    // Record membership on the enrollment
    enrollment.groupId = group._id;
    await enrollment.save();

    // Delete any solo application the user might have on this track
    // They will now be linked to the group's application instead
    try {
      const { Application } = await import('../models/Application');
      const deletedApp = await Application.findOneAndDelete({
        studentId: userId,
        trackId: group.trackId
      });

      if (deletedApp) {
        logger.info(`Deleted solo application for user ${userId} as they joined group ${group.groupId}`);
      }
    } catch (error) {
      logger.error('Error deleting solo application:', error);
      // Don't fail the join operation if application deletion fails
    }

    // Tell the existing members (leader included) that someone joined —
    // parity with the join-request engine's group.member-joined (P3).
    await notifyMembers(
      group.members,
      'group.member-joined',
      { memberName: await userName(userId), groupName: groupLabel(group) },
      [userId]
    );

    logger.info(`User ${userId} joined group ${group.groupId}`);
    return group;
  } catch (error) {
    logger.error('Error joining group:', error);
    throw error;
  }
}

/**
 * Leave a group
 * @param userId - Student ID leaving the group
 * @param groupId - Group ID
 * @returns Updated group or null if group was deleted
 */
export async function leaveGroup(
  userId: mongoose.Types.ObjectId,
  groupId: string | mongoose.Types.ObjectId
): Promise<IGroup | null> {
  try {
    const group = await Group.findById(groupId);

    if (!group) {
      throw new Error('Group not found');
    }

    // Check if user is the leader
    if (group.leaderId.toString() === userId.toString()) {
      // Detach the group from all members' enrollments
      await Enrollment.updateMany(
        { groupId: group._id },
        { $unset: { groupId: 1 } }
      );

      await Group.findByIdAndDelete(groupId);

      // The leader leaving disbands the group — every other member loses it.
      await notifyMembers(
        group.members,
        'group.dissolved',
        { groupName: groupLabel(group), actorName: await userName(userId) },
        [userId]
      );

      logger.info(`Group ${group.groupId} deleted as leader left`);
      return null;
    }

    // Remove user from members
    group.members = group.members.filter(
      memberId => memberId.toString() !== userId.toString()
    );

    // Update status against the track's minimum size
    const track = await TermTrack.findById(group.trackId);
    const minSize = Math.max(track?.groupRules.minSize ?? 2, 2);
    if (group.members.length < minSize) {
      group.status = 'forming';
    }

    await group.save();

    // Detach the group from the leaver's enrollment
    await Enrollment.updateOne(
      { userId, groupId: group._id },
      { $unset: { groupId: 1 } }
    );

    // Let the members who stayed know the group shrank.
    await notifyMembers(
      group.members,
      'group.member-left',
      { memberName: await userName(userId), groupName: groupLabel(group) }
    );

    logger.info(`User ${userId} left group ${group.groupId}`);
    return group;
  } catch (error) {
    logger.error('Error leaving group:', error);
    throw error;
  }
}

/**
 * Get group by ID
 * @param groupId - Group ID
 * @returns Group with populated members
 */
export async function getGroupById(
  groupId: string | mongoose.Types.ObjectId
): Promise<IGroup | null> {
  try {
    return await Group.findById(groupId)
      .populate('leaderId', 'name email studentId')
      .populate('members', 'name email studentId')
      .populate('assignedFacultyId', 'name email facultyId');
  } catch (error) {
    logger.error('Error getting group:', error);
    return null;
  }
}

/**
 * Get group by code within a track
 */
export async function getGroupByCode(
  groupCode: string,
  trackId: string | mongoose.Types.ObjectId
): Promise<IGroup | null> {
  try {
    return await Group.findOne({
      groupCode,
      trackId
    })
      .populate('leaderId', 'name email studentId')
      .populate('members', 'name email studentId');
  } catch (error) {
    logger.error('Error getting group by code:', error);
    return null;
  }
}

/**
 * Get user's group (optionally scoped to a track)
 */
export async function getUserGroup(
  userId: mongoose.Types.ObjectId,
  trackId?: string | mongoose.Types.ObjectId
): Promise<IGroup | null> {
  try {
    const query: any = {
      members: userId,
      status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
    };
    if (trackId) query.trackId = trackId;

    const group = await Group.findOne(query)
      .populate('leaderId', 'name email studentId')
      .populate('members', 'name email studentId')
      .populate('assignedFacultyId', 'name email facultyId')
      .populate('draftProjects', 'title brief facultyName department');

    return group;
  } catch (error) {
    logger.error('Error getting user group:', error);
    return null;
  }
}

/**
 * Check if user is in a group
 * @param userId - User ID
 * @returns true if user is in a group
 */
export async function isUserInGroup(
  userId: mongoose.Types.ObjectId
): Promise<boolean> {
  try {
    const group = await Group.findOne({
      members: userId,
      status: { $in: ['forming', 'complete', 'applied', 'approved', 'frozen'] }
    });
    return !!group;
  } catch (error) {
    logger.error('Error checking user group membership:', error);
    return false;
  }
}

/**
 * Validate group size against the group's track rules
 */
export async function validateGroupSize(
  groupId: string | mongoose.Types.ObjectId
): Promise<boolean> {
  try {
    const group = await Group.findById(groupId);
    if (!group) return false;

    const track = await TermTrack.findById(group.trackId);
    if (!track) return false;

    const { minSize, maxSize, allowSolo } = track.groupRules;
    const effectiveMin = allowSolo ? 1 : Math.max(minSize, 2);
    return group.members.length >= effectiveMin && group.members.length <= maxSize;
  } catch (error) {
    logger.error('Error validating group size:', error);
    return false;
  }
}

/**
 * Get all groups for a track
 */
export async function getGroupsByTrack(
  trackId: string | mongoose.Types.ObjectId
): Promise<IGroup[]> {
  try {
    return await Group.find({ trackId })
      .populate('leaderId', 'name email studentId')
      .populate('members', 'name email studentId')
      .sort({ createdAt: -1 });
  } catch (error) {
    logger.error('Error getting groups by track:', error);
    return [];
  }
}

/**
 * Update draft projects for a group
 * @param leaderId - ID of the leader updating the drafts
 * @param groupId - Group ID
 * @param projectIds - Array of Project IDs
 * @returns Updated group
 */
export async function updateDraftProjects(
  leaderId: mongoose.Types.ObjectId,
  groupId: string | mongoose.Types.ObjectId,
  projectIds: (string | mongoose.Types.ObjectId)[]
): Promise<IGroup> {
  try {
    const group = await Group.findById(groupId);
    if (!group) throw new Error('Group not found');

    // Authorization check
    if (group.leaderId.toString() !== leaderId.toString()) {
      throw new Error('Only the group leader can update draft projects');
    }

    // Convert string IDs to ObjectIds if necessary
    const objectIds = projectIds.map(id =>
      typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id
    );

    group.draftProjects = objectIds;
    await group.save();

    logger.info(`Draft projects updated for group ${group.groupId} by leader ${leaderId}`);
    return group;
  } catch (error) {
    logger.error('Error updating draft projects:', error);
    throw error;
  }
}
