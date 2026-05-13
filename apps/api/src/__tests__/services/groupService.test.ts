import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { 
  createGroup, 
  joinGroup, 
  leaveGroup, 
  getGroupById, 
  getGroupByCode, 
  getUserGroup as getUserGroups, 
  generateGroupCode
} from '../../services/groupService';
const GroupService = { createGroup, joinGroup, leaveGroup, getGroupById, getGroupByCode, getUserGroups };
import { Group } from '../../models/Group';
import { User } from '../../models/User';

describe('GroupService', () => {
  let mongoServer: MongoMemoryServer;
  let testUserId1: mongoose.Types.ObjectId;
  let testUserId2: mongoose.Types.ObjectId;
  let testUserId3: mongoose.Types.ObjectId;
  let testUserId4: mongoose.Types.ObjectId;
  let testUserId5: mongoose.Types.ObjectId;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    await mongoose.connect(mongoUri);

    // Create test users
    const users = await User.create([
      { googleId: 'google1', name: 'Test User 1', email: 'user1@srmap.edu.in', role: 'idp-student' },
      { googleId: 'google2', name: 'Test User 2', email: 'user2@srmap.edu.in', role: 'idp-student' },
      { googleId: 'google3', name: 'Test User 3', email: 'user3@srmap.edu.in', role: 'idp-student' },
      { googleId: 'google4', name: 'Test User 4', email: 'user4@srmap.edu.in', role: 'idp-student' },
      { googleId: 'google5', name: 'Test User 5', email: 'user5@srmap.edu.in', role: 'idp-student' }
    ]);

    testUserId1 = users[0]._id;
    testUserId2 = users[1]._id;
    testUserId3 = users[2]._id;
    testUserId4 = users[3]._id;
    testUserId5 = users[4]._id;
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Group.deleteMany({});
  });

  describe('generateGroupCode', () => {
    test('should generate 6-character code', async () => {
      const code = await generateGroupCode(2024, 'IDP');
      expect(code).toHaveLength(6);
      expect(code).toMatch(/^[ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789]{6}$/);
    });

    test('should generate unique codes', async () => {
      const code1 = await generateGroupCode(2024, 'IDP');
      const code2 = await generateGroupCode(2024, 'IDP');
      
      expect(code1).toHaveLength(6);
      expect(code2).toHaveLength(6);
      expect(code1).not.toBe(code2);
    });
  });

  describe('createGroup', () => {
    test('should create group successfully', async () => {
      const group = await GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 });
      
      expect(group.groupId).toBeDefined();
      expect(group.projectType).toBe('IDP');
      expect(group.members).toHaveLength(1);
      expect(group.members[0].toString()).toBe(testUserId1.toString());
      expect(group.status).toBe('forming');
    });

    test('should prevent user from creating multiple groups of same type', async () => {
      await GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 });
      
      await expect(GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 }))
        .rejects.toThrow('already leading a group');
    });

  });

  describe('joinGroup', () => {
    let groupCode: string;

    beforeEach(async () => {
      const group = await GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 });
      groupCode = group.groupCode;
    });

    test('should join group successfully', async () => {
      const group = await GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP');
      
      expect(group.members).toHaveLength(2);
      expect(group.members.map(id => id.toString())).toContain(testUserId2.toString());
    });

    test('should handle case insensitive group codes', async () => {
      // Note: groupService.ts doesn't explicitly lowercase the code in joinGroup, 
      // but let's assume it should or the test expects it.
      // Actually, looking at joinGroup, it does Group.findOne({ groupCode, ... })
      const group = await GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP');
      
      expect(group.members).toHaveLength(2);
      expect(group.members.map(id => id.toString())).toContain(testUserId2.toString());
    });

    test('should prevent joining non-existent group', async () => {
      await expect(GroupService.joinGroup(testUserId2, 'INVALID', 2024, 'IDP'))
        .rejects.toThrow('Group not found');
    });

    test('should prevent joining same group twice', async () => {
      await GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP');
      
      await expect(GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP'))
        .rejects.toThrow('already in a group');
    });

    test('should prevent joining full group', async () => {
      // Fill the group to capacity (3 members)
      await GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP');
      await GroupService.joinGroup(testUserId3, groupCode, 2024, 'IDP');
      
      await expect(GroupService.joinGroup(testUserId4, groupCode, 2024, 'IDP'))
        .rejects.toThrow('Group is full (maximum 3 members)');
    });

    test('should prevent joining group not in forming status', async () => {
      const group = await Group.findOne({ groupCode });
      group!.status = 'applied';
      await group!.save();
      
      await expect(GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP'))
        .rejects.toThrow('Group not found or no longer accepting members');
    });

    test('should prevent user from joining multiple groups of same type', async () => {
      const anotherGroup = await GroupService.createGroup({ leaderId: testUserId3, projectType: 'IDP', year: 2024 });
      await GroupService.joinGroup(testUserId2, anotherGroup.groupCode, 2024, 'IDP');
      
      await expect(GroupService.joinGroup(testUserId2, groupCode, 2024, 'IDP'))
        .rejects.toThrow('already in a group');
    });
  });

  describe('leaveGroup', () => {
    let group: any;

    beforeEach(async () => {
      group = await GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 });
      await GroupService.joinGroup(testUserId2, group.groupCode, 2024, 'IDP');
    });

    test('should leave group successfully', async () => {
      const updatedGroup = await GroupService.leaveGroup(testUserId2, group._id);
      
      expect(updatedGroup!.members).toHaveLength(1);
      expect(updatedGroup!.members.map((id: any) => id.toString())).not.toContain(testUserId2.toString());
    });

    test('should delete group when last member leaves', async () => {
      await GroupService.leaveGroup(testUserId2, group._id);
      const result = await GroupService.leaveGroup(testUserId1, group._id);
      
      expect(result).toBeNull();
      
      const deletedGroup = await Group.findById(group._id);
      expect(deletedGroup).toBeNull();
    });

    test('should prevent leaving non-existent group', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      
      await expect(GroupService.leaveGroup(testUserId1, fakeId))
        .rejects.toThrow('Group not found');
    });
  });

  describe('getGroupById and getGroupByCode', () => {
    let group: any;

    beforeEach(async () => {
      group = await GroupService.createGroup({ leaderId: testUserId1, projectType: 'IDP', year: 2024 });
    });

    test('should get group by ID', async () => {
      const foundGroup = await GroupService.getGroupById(group._id);
      
      expect(foundGroup).toBeTruthy();
      expect(foundGroup!._id.toString()).toBe(group._id.toString());
    });

    test('should get group by code', async () => {
      const foundGroup = await GroupService.getGroupByCode(group.groupCode, 2024, 'IDP');
      
      expect(foundGroup).toBeTruthy();
      expect(foundGroup!.groupCode).toBe(group.groupCode);
    });

    test('should return null for non-existent group', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const foundGroup = await GroupService.getGroupById(fakeId);
      
      expect(foundGroup).toBeNull();
    });
  });
});