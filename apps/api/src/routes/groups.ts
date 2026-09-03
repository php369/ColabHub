import express, { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import {
  createGroup,
  joinGroup,
  leaveGroup,
  getGroupById,
  getGroupByCode,
  getUserGroup,
  getGroupsByTrack,
  updateDraftProjects
} from '../services/groupService';
import { logger } from '../utils/logger';
import mongoose from 'mongoose';
import Group from '../models/Group';
import { User } from '../models/User';
import { Enrollment } from '../models/Enrollment';
import { sendNotification } from '../services/notifications/notificationService';
import { requireTrackInInstitute } from '../middleware/instituteScopeGuard';
import { audit } from '../services/auditService';
import { invalidateAuthContext } from '../services/authContextCache';

const router: Router = express.Router();

/**
 * POST /api/groups
 * Create a new group
 * Accessible by: students only
 */
router.post('/', authenticate, authorize('student'), async (req, res) => {
  try {
    const { trackId, groupName } = req.body;

    if (!trackId || !mongoose.Types.ObjectId.isValid(trackId)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_REQUIRED_FIELDS',
          message: 'A valid trackId is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const group = await createGroup({
      leaderId: new mongoose.Types.ObjectId(req.user!.id),
      trackId,
      groupName
    });

    res.status(201).json({
      success: true,
      data: group,
      message: 'Group created successfully. You are now the group leader.',
    });
  } catch (error: any) {
    logger.error('Error creating group:', error);

    if (error.message?.includes('already leading a group') || error.message?.includes('already a group leader')) {
      res.status(409).json({
        success: false,
        error: {
          code: 'ALREADY_GROUP_LEADER',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (error.message?.includes('already a member')) {
      res.status(409).json({
        success: false,
        error: {
          code: 'ALREADY_IN_GROUP',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'CREATE_GROUP_FAILED',
        message: 'Failed to create group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * POST /api/groups/join
 * Join a group using group code
 * Accessible by: students only
 */
router.post('/join', authenticate, authorize('student'), async (req, res) => {
  try {
    const { groupCode, trackId } = req.body;

    if (!groupCode || !trackId || !mongoose.Types.ObjectId.isValid(trackId)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_REQUIRED_FIELDS',
          message: 'groupCode and a valid trackId are required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const group = await joinGroup(
      new mongoose.Types.ObjectId(req.user!.id),
      groupCode.toUpperCase(),
      trackId
    );

    res.json({
      success: true,
      data: group,
      message: 'Successfully joined the group',
    });
  } catch (error: any) {
    logger.error('Error joining group:', error);

    if (error.message?.includes('Group leaders cannot join')) {
      res.status(403).json({
        success: false,
        error: {
          code: 'GROUP_LEADER_CANNOT_JOIN',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (error.message?.includes('already a member')) {
      res.status(409).json({
        success: false,
        error: {
          code: 'ALREADY_IN_GROUP',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (error.message?.includes('not found')) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (error.message?.includes('full')) {
      res.status(409).json({
        success: false,
        error: {
          code: 'GROUP_FULL',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'JOIN_GROUP_FAILED',
        message: 'Failed to join group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * POST /api/groups/:id/leave
 * Leave a group
 * Accessible by: students only
 */
router.post('/:id/leave', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;

    const group = await leaveGroup(
      new mongoose.Types.ObjectId(req.user!.id),
      id
    );

    if (group === null) {
      res.json({
        success: true,
        message: 'Group was disbanded as the leader left',
      });
      return;
    }

    res.json({
      success: true,
      data: group,
      message: 'Successfully left the group',
    });
  } catch (error: any) {
    logger.error('Error leaving group:', error);

    if (error.message?.includes('not found')) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'LEAVE_GROUP_FAILED',
        message: 'Failed to leave group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * POST /api/groups/:id/remove-member
 * Remove a member from group (leader only)
 * Accessible by: students (group leaders only)
 */
router.post('/:id/remove-member', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;
    const { memberId } = req.body;

    if (!memberId) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_MEMBER_ID',
          message: 'Member ID is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Get the group
    const group = await Group.findById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if requester is the group leader
    if (group.leaderId.toString() !== req.user!.id) {
      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_GROUP_LEADER',
          message: 'Only the group leader can remove members',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Cannot remove the leader
    if (memberId === group.leaderId.toString()) {
      res.status(400).json({
        success: false,
        error: {
          code: 'CANNOT_REMOVE_LEADER',
          message: 'Cannot remove the group leader',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const lockedStatuses = ['applied', 'approved', 'frozen'];
    if (lockedStatuses.includes(group.status) || group.assignedProjectId) {
      res.status(403).json({
        success: false,
        error: {
          code: 'GROUP_LOCKED',
          message: 'Members cannot be removed after the application has been submitted or a project is assigned',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Remove member from the group
    group.members = group.members.filter(m => m.toString() !== memberId);

    // Update status if needed
    if (group.members.length < 2 && group.status === 'complete') {
      group.status = 'forming';
    }

    await group.save();

    // Detach the group from the removed member's enrollment so they no
    // longer read as "in a group" (carry-forward eligibility, deadline
    // reminders and group lookups all key off enrollment.groupId).
    await Enrollment.updateOne(
      { userId: memberId, groupId: group._id },
      { $unset: { groupId: 1 } }
    );

    // Notify the removed member.
    const removerName = (await User.findById(req.user!.id).select('name').lean())?.name ?? 'The group leader';
    await sendNotification({
      userId: memberId,
      templateKey: 'group.member-removed',
      data: { actorName: removerName, groupName: group.groupName ?? group.groupCode },
    }).catch(() => undefined);

    logger.info(`Member ${memberId} removed from group ${group.groupId} by leader ${req.user!.id}`);

    res.json({
      success: true,
      data: group,
      message: 'Member removed successfully',
    });
  } catch (error: any) {
    logger.error('Error removing member:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'REMOVE_MEMBER_FAILED',
        message: 'Failed to remove member',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * POST /api/groups/:id/transfer-leadership
 * Transfer group leadership to another member
 * Accessible by: students (group leaders only)
 */
router.post('/:id/transfer-leadership', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;
    const { newLeaderId } = req.body;

    if (!newLeaderId || !mongoose.Types.ObjectId.isValid(newLeaderId)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_NEW_LEADER_ID',
          message: 'A valid new leader ID is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Get the group
    const group = await Group.findById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if requester is the current group leader
    if (group.leaderId.toString() !== req.user!.id) {
      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_GROUP_LEADER',
          message: 'Only the current group leader can transfer leadership',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // No-op transfer to yourself — reject rather than fire spurious "you are
    // now the leader" notifications.
    if (newLeaderId === group.leaderId.toString()) {
      res.status(400).json({
        success: false,
        error: {
          code: 'ALREADY_LEADER',
          message: 'That member is already the group leader',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // A frozen group is locked for the term — leadership included.
    if (group.status === 'frozen') {
      res.status(403).json({
        success: false,
        error: {
          code: 'GROUP_FROZEN',
          message: 'This group is frozen — leadership cannot be transferred',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if new leader is a member of the group
    const isMember = group.members.some(m => m.toString() === newLeaderId);
    if (!isMember) {
      res.status(400).json({
        success: false,
        error: {
          code: 'NOT_A_MEMBER',
          message: 'New leader must be a member of the group',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Transfer leadership
    const oldLeaderId = group.leaderId;
    group.leaderId = new mongoose.Types.ObjectId(newLeaderId);
    await group.save();

    // The Group post-save hook drops the *incoming* leader's cached auth
    // context; the outgoing leader's must be dropped too so their now-revoked
    // leader-only actions lock immediately instead of after the 60s TTL.
    invalidateAuthContext(oldLeaderId);

    await audit({
      req,
      action: 'group.transfer-leadership',
      entity: 'Group',
      entityId: group._id,
      before: { leaderId: oldLeaderId.toString() },
      after: { leaderId: newLeaderId },
      termId: group.termId,
    });

    // Notify the incoming leader (they've just picked up real responsibility)
    // and let the other members know who's now in charge.
    const groupName = group.groupName ?? group.groupCode;
    const [outgoingName, incomingName] = await Promise.all([
      User.findById(req.user!.id).select('name').lean().then(u => u?.name ?? 'The previous leader'),
      User.findById(newLeaderId).select('name').lean().then(u => u?.name ?? 'A member'),
    ]);

    await sendNotification({
      userId: newLeaderId,
      templateKey: 'group.leadership-transferred',
      data: { isNewLeader: true, actorName: outgoingName, groupName },
    }).catch(() => undefined);

    for (const memberId of group.members) {
      const idStr = memberId.toString();
      if (idStr === newLeaderId || idStr === req.user!.id) continue;
      await sendNotification({
        userId: memberId,
        templateKey: 'group.leadership-transferred',
        data: { isNewLeader: false, newLeaderName: incomingName, groupName },
      }).catch(() => undefined);
    }

    logger.info(`Leadership transferred in group ${group.groupId} from ${oldLeaderId} to ${newLeaderId}`);

    res.json({
      success: true,
      data: group,
      message: 'Leadership transferred successfully',
    });
  } catch (error: any) {
    logger.error('Error transferring leadership:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'TRANSFER_LEADERSHIP_FAILED',
        message: 'Failed to transfer leadership',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * PATCH /api/groups/:id
 * Update group details (name, description, avatar)
 * Accessible by: students (group leaders only)
 */
router.patch('/:id', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;
    const { groupName, description, avatarUrl } = req.body;

    // Get the group
    const group = await Group.findById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if requester is the group leader
    if (group.leaderId.toString() !== req.user!.id) {
      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_GROUP_LEADER',
          message: 'Only the group leader can update group details',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Update fields if provided
    if (groupName !== undefined) group.groupName = groupName;
    if (description !== undefined) group.description = description;
    if (avatarUrl !== undefined) group.avatarUrl = avatarUrl;

    await group.save();

    logger.info(`Group ${group.groupId} updated by leader ${req.user!.id}`);

    res.json({
      success: true,
      data: group,
      message: 'Group updated successfully',
    });
  } catch (error: any) {
    logger.error('Error updating group:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'UPDATE_GROUP_FAILED',
        message: 'Failed to update group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/:id/analytics
 * Get group analytics (submission stats, grades, etc.)
 * Accessible by: students (group members), faculty, coordinator
 */
router.get('/:id/analytics', authenticate, async (req, res) => {
  try {
    const { id } = req.params;

    // Get the group
    const group = await Group.findById(id)
      .populate('members', 'name email studentId')
      .populate('leaderId', 'name email studentId');

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if user has access (member, faculty, or coordinator)
    const isMember = group.members.some((m: any) => m._id.toString() === req.user!.id);
    const isFaculty = req.user!.role === 'faculty' || req.user!.role === 'coordinator';

    if (!isMember && !isFaculty) {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCESS_DENIED',
          message: 'You do not have access to this group analytics',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Get submissions count
    const { Submission } = await import('../models/Submission');
    const submissions = await Submission.find({ groupId: id });

    // Get evaluations/grades
    const { StudentEvaluation } = await import('../models/StudentEvaluation');
    const evaluations = await StudentEvaluation.find({ groupId: id });

    // Calculate analytics
    const analytics = {
      group: {
        id: group._id,
        name: group.groupName,
        code: group.groupCode,
        status: group.status,
        memberCount: group.members.length,
        createdAt: group.createdAt
      },
      submissions: {
        total: submissions.length,
        byType: submissions.reduce((acc: any, sub: any) => {
          acc[sub.componentKey] = (acc[sub.componentKey] || 0) + 1;
          return acc;
        }, {}),
        latest: submissions.length > 0 ? submissions[submissions.length - 1] : null
      },
      evaluations: {
        total: evaluations.length,
        averageGrade: evaluations.length > 0
          ? evaluations.reduce((sum: number, ev: any) => sum + (ev.totalMarks || 0), 0) / evaluations.length
          : 0,
        graded: evaluations.filter((ev: any) => ev.isGraded).length,
        pending: evaluations.filter((ev: any) => !ev.isGraded).length
      },
      members: group.members.map((member: any) => ({
        id: member._id,
        name: member.name,
        email: member.email,
        studentId: member.studentId,
        isLeader: member._id.toString() === group.leaderId.toString()
      }))
    };

    res.json({
      success: true,
      data: analytics,
    });
  } catch (error: any) {
    logger.error('Error fetching group analytics:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_ANALYTICS_FAILED',
        message: 'Failed to fetch group analytics',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/my-groups
 * Get all groups for current user
 * Accessible by: students only
 */
router.get('/my-groups', authenticate, authorize('student'), async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user!.id);

    // Find all groups where user is a member or leader
    const groups = await Group.find({
      $or: [
        { members: userId },
        { leaderId: userId }
      ]
    })
      .populate('leaderId', 'name email avatar')
      .populate('members', 'name email avatar')
      .populate('assignedProjectId')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: groups,
    });
  } catch (error) {
    logger.error('Error getting user groups:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_GROUPS_FAILED',
        message: 'Failed to get user groups',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/my-group
 * Get current user's group (for backward compatibility - returns first group)
 * Accessible by: students only
 */
router.get('/my-group', authenticate, authorize('student'), async (req, res) => {
  try {
    logger.info('🔍 Getting group for user:', {
      userId: req.user!.id,
      userRole: req.user!.role
    });

    const group = await getUserGroup(
      new mongoose.Types.ObjectId(req.user!.id)
    );

    logger.info('📊 Group query result:', {
      found: !!group,
      groupId: group?._id?.toString(),
      groupCode: group?.groupCode,
      status: group?.status,
      leaderId: group?.leaderId?.toString(),
      memberCount: group?.members?.length
    });

    if (!group) {
      logger.info('🚶 No group found for user, returning null');
      res.json({
        success: true,
        data: null,
        message: 'User is not in any group',
      });
      return;
    }

    logger.info('👥 Returning group data for user');
    res.json({
      success: true,
      data: group,
    });
  } catch (error) {
    logger.error('❌ Error getting user group:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_GROUP_FAILED',
        message: 'Failed to get user group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/:id
 * Get group by ID
 * Accessible by: authenticated users
 */
router.get('/:id', authenticate, async (req, res) => {
  try {
    const { id } = req.params;

    const group = await getGroupById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    res.json({
      success: true,
      data: group,
    });
  } catch (error) {
    logger.error('Error getting group:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_GROUP_FAILED',
        message: 'Failed to get group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/code/:code
 * Get group by code
 * Accessible by: students only
 */
router.get('/code/:code', authenticate, authorize('student'), async (req, res) => {
  try {
    const { code } = req.params;
    const { trackId } = req.query;

    if (!trackId || !mongoose.Types.ObjectId.isValid(trackId as string)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_PARAMETERS',
          message: 'A valid trackId is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const group = await getGroupByCode(
      code.toUpperCase(),
      trackId as string
    );

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found with the provided code',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    res.json({
      success: true,
      data: group,
    });
  } catch (error) {
    logger.error('Error getting group by code:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_GROUP_FAILED',
        message: 'Failed to get group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups
 * Get all groups (filtered by project type)
 * Accessible by: faculty, coordinator, admin
 */
router.get('/', authenticate, authorize('faculty', 'coordinator', 'admin', 'view-only'),
  requireTrackInInstitute((req) => (typeof req.query.trackId === 'string' ? req.query.trackId : undefined)),
  async (req, res) => {
  try {
    const { trackId } = req.query;

    if (!trackId || !mongoose.Types.ObjectId.isValid(trackId as string)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_TRACK_ID',
          message: 'A valid trackId is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const groups = await getGroupsByTrack(trackId as string);

    res.json({
      success: true,
      data: groups,
      count: groups.length,
    });
  } catch (error) {
    logger.error('Error getting groups:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'GET_GROUPS_FAILED',
        message: 'Failed to get groups',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * POST /api/groups/:id/remove-member
 * Remove a member from group (leader only) - Enhanced version
 * Accessible by: students (group leaders only)
 */
router.post('/:id/remove-member-enhanced', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;
    const { memberId } = req.body;

    if (!memberId) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_MEMBER_ID',
          message: 'Member ID is required',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Get the group
    const group = await Group.findById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if requester is the group leader
    if (group.leaderId.toString() !== req.user!.id) {
      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_GROUP_LEADER',
          message: 'Only the group leader can remove members',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Cannot remove the leader
    if (memberId === group.leaderId.toString()) {
      res.status(400).json({
        success: false,
        error: {
          code: 'CANNOT_REMOVE_LEADER',
          message: 'Cannot remove the group leader',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const lockedStatuses = ['applied', 'approved', 'frozen'];
    if (lockedStatuses.includes(group.status) || group.assignedProjectId) {
      res.status(403).json({
        success: false,
        error: {
          code: 'GROUP_LOCKED',
          message: 'Members cannot be removed after the application has been submitted or a project is assigned',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Remove member from the group
    group.members = group.members.filter(m => m.toString() !== memberId);

    // Update status if needed
    if (group.members.length < 2 && group.status === 'complete') {
      group.status = 'forming';
    }

    await group.save();

    // Detach the group from the removed member's enrollment so they no
    // longer read as "in a group" (carry-forward eligibility, deadline
    // reminders and group lookups all key off enrollment.groupId).
    await Enrollment.updateOne(
      { userId: memberId, groupId: group._id },
      { $unset: { groupId: 1 } }
    );

    // Notify the removed member.
    const removerName = (await User.findById(req.user!.id).select('name').lean())?.name ?? 'The group leader';
    await sendNotification({
      userId: memberId,
      templateKey: 'group.member-removed',
      data: { actorName: removerName, groupName: group.groupName ?? group.groupCode },
    }).catch(() => undefined);

    logger.info(`Member ${memberId} removed from group ${group.groupId} by leader ${req.user!.id}`);

    res.json({
      success: true,
      data: group,
      message: 'Member removed successfully',
    });
  } catch (error: any) {
    logger.error('Error removing member:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'REMOVE_MEMBER_FAILED',
        message: 'Failed to remove member',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * DELETE /api/groups/:id
 * Delete a group (enhanced to allow deletion during application period)
 * Accessible by: students (group leaders only)
 */
router.delete('/:id', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_GROUP_ID',
          message: 'Invalid group ID format',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const { Group } = await import('../models/Group');
    const group = await Group.findById(id);

    if (!group) {
      res.status(404).json({
        success: false,
        error: {
          code: 'GROUP_NOT_FOUND',
          message: 'Group not found',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Check if requester is the group leader
    if (group.leaderId.toString() !== req.user!.id) {
      res.status(403).json({
        success: false,
        error: {
          code: 'NOT_GROUP_LEADER',
          message: 'Only the group leader can delete the group',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Allow deletion if group is in 'forming', 'complete' status (before application submission)
    if (!['forming', 'complete'].includes(group.status)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_GROUP_STATUS',
          message: `Cannot delete group with status '${group.status}'. Only groups that haven't submitted applications can be deleted.`,
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    // Delete the group
    await Group.findByIdAndDelete(id);

    // Detach the group from every member's enrollment (parity with the
    // leader-leaves path in groupService.leaveGroup).
    await Enrollment.updateMany(
      { groupId: group._id },
      { $unset: { groupId: 1 } }
    );

    // Remove Group_Leader role from the user
    await User.findByIdAndUpdate(req.user!.id, {
      $pull: { roles: 'Group_Leader' }
    });

    // Deleting the group disbands it — notify every other member.
    const deleterName = (await User.findById(req.user!.id).select('name').lean())?.name ?? 'The group leader';
    for (const memberId of group.members) {
      if (memberId.toString() === req.user!.id) continue;
      await sendNotification({
        userId: memberId,
        templateKey: 'group.dissolved',
        data: { groupName: group.groupName ?? group.groupCode, actorName: deleterName },
      }).catch(() => undefined);
    }

    logger.info(`Group deleted: ${group.groupId} by user ${req.user!.id}`);

    res.json({
      success: true,
      message: 'Group deleted successfully',
    });
  } catch (error: any) {
    logger.error('Error deleting group:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'DELETE_GROUP_FAILED',
        message: 'Failed to delete group',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * PATCH /api/groups/:id/draft-projects
 * Update draft project selection (leader only)
 * Accessible by: students (group leaders only)
 */
router.patch('/:id/draft-projects', authenticate, authorize('student'), async (req, res) => {
  try {
    const { id } = req.params;
    const { projectIds } = req.body;

    if (!projectIds || !Array.isArray(projectIds)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_PROJECT_IDS',
          message: 'projectIds must be an array of project IDs',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    const group = await updateDraftProjects(
      new mongoose.Types.ObjectId(req.user!.id),
      id,
      projectIds
    );

    res.json({
      success: true,
      data: group,
      message: 'Draft projects updated successfully',
    });
  } catch (error: any) {
    logger.error('Error updating draft projects:', error);
    res.status(error.message?.includes('Only the group leader') ? 403 : 500).json({
      success: false,
      error: {
        code: 'UPDATE_DRAFTS_FAILED',
        message: error.message || 'Failed to update draft projects',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

/**
 * GET /api/groups/faculty
 * Get groups assigned to faculty's projects
 * Accessible by: faculty, coordinator
 */
router.get('/faculty', authenticate, authorize('faculty', 'coordinator'), async (req, res) => {
  try {
    const { Group } = await import('../models/Group');
    const { Project } = await import('../models/Project');

    const facultyId = new mongoose.Types.ObjectId(req.user!.id);

    // Get faculty's projects
    const projects = await Project.find({ facultyId, status: 'assigned' }).select('_id');
    const projectIds = projects.map(p => p._id);

    // Get groups assigned to these projects
    const groups = await Group.find({
      assignedProjectId: { $in: projectIds },
      status: 'approved'
    })
      .populate('assignedProjectId', 'title')
      .populate('members', 'name email studentId')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: groups,
      count: groups.length,
    });
  } catch (error) {
    logger.error('Error fetching faculty groups:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_GROUPS_FAILED',
        message: 'Failed to fetch groups',
        timestamp: new Date().toISOString(),
      },
    });
  }
});

export default router;
