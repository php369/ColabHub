/**
 * P3 application-phase types — mirrors /api/v1/application-phase responses.
 */

export interface TrackRef {
  _id: string;
  projectTypeId?: { _id: string; code: string; label: string } | string;
  groupRules?: GroupRules;
  status?: string;
}

export interface GroupRules {
  allowSolo: boolean;
  minSize: number;
  maxSize: number;
  maxGroupsPerFaculty: number;
  maxApplicationsPerStudent: number;
}

/**
 * Members a group needs before it can submit an application. A group may *form*
 * with just its leader, but the server won't let it apply below 2 — it clamps
 * to this regardless of the admin's configured minSize (which can be 1).
 */
export const minMembersToApply = (rules: Pick<GroupRules, 'minSize'>): number =>
  Math.max(rules.minSize, 2);

export interface EnrollmentInfo {
  _id: string;
  termId: { _id: string; academicYear: string; name: string } | string;
  trackId: TrackRef | string;
  applicationPath?: 'solo' | 'group';
  groupId?: string;
  projectId?: string;
}

export interface PersonRef {
  _id: string;
  name: string;
  email: string;
  studentId?: string;
  facultyId?: string;
  department?: string;
  cabinLocation?: string;
  cgpa?: number;
}

export interface GroupInfo {
  _id: string;
  groupCode: string;
  groupName?: string;
  status: string;
  maxSizeOverride?: number;
  leaderId: PersonRef;
  members: PersonRef[];
  assignedFacultyId?: PersonRef;
  assignedProjectId?: { _id: string; projectId: string; title: string; brief?: string; facultyName?: string };
}

export interface ApplicationInfo {
  _id: string;
  status: 'pending' | 'approved' | 'rejected' | 'released';
  projectId: {
    _id: string;
    projectId: string;
    title: string;
    brief?: string;
    facultyName?: string;
    department?: string;
    status?: string;
  };
  groupId?: string | GroupInfo;
  studentId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PhaseState {
  enrollment: EnrollmentInfo;
  track: { _id: string; groupRules: GroupRules; status: string };
  group: GroupInfo | null;
  applications: ApplicationInfo[];
  quota: { max: number; pending: number; remaining: number };
}

export interface MarketplaceProject {
  _id: string;
  projectId: string;
  title: string;
  brief: string;
  department: string;
  researchAreas?: string[];
  facultyName: string;
  status: 'published' | 'assigned';
  /** Assigned group id (or solo student id) when status === 'assigned' */
  assignedTo?: string;
  vacancy:
    | { kind: 'open' }
    | { kind: 'assigned'; memberCap?: number; memberCount?: number; memberVacancies?: number };
}

export interface MarketplaceFacultyEntry {
  faculty: {
    _id: string;
    name: string;
    email?: string;
    facultyId?: string;
    department?: string;
    designation?: string;
    cabinLocation?: string;
  };
  groupSlots: { max: number; accepted: number; remaining: number };
  projects: MarketplaceProject[];
}

export interface MarketplaceData {
  trackId: string;
  groupRules: GroupRules;
  facultyCount: number;
  projectCount: number;
  faculty: MarketplaceFacultyEntry[];
}

export interface JoinRequestInfo {
  _id: string;
  /** Raw track id — not populated; used to scope the incoming inbox per track. */
  trackId: string;
  kind: 'team-up' | 'join-group' | 'invite-student' | 'merge-group' | 'faculty-pick';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  initiatorId: PersonRef | string;
  targetUserId?: PersonRef | string;
  sourceGroupId?: { _id: string; groupName?: string; groupCode: string; members: string[] };
  targetGroupId?: { _id: string; groupName?: string; groupCode: string; members: string[] };
  targetProjectId?: { _id: string; projectId: string; title: string };
  message?: string;
  consents: Array<{ role: string; userId: string; status: string }>;
  createdAt: string;
}

export interface MeetingRequestInfo {
  _id: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'counter-proposed';
  facultyId: PersonRef | string;
  requesterId?: PersonRef | string;
  groupId?: { _id: string; groupName?: string; groupCode: string } | string;
  projectId?: { _id: string; projectId: string; title: string };
  purpose?: string;
  proposedSlots: Array<{ start: string; durationMinutes?: number; note?: string }>;
  mode?: 'online' | 'in-person';
  meetUrl?: string;
  location?: string;
  confirmedSlotIndex?: number;
  facultyNote?: string;
  counterSlot?: { start: string; durationMinutes?: number };
  counterMode?: 'online' | 'in-person';
  counterMeetUrl?: string;
  counterLocation?: string;
  counterNote?: string;
  createdAt: string;
}

export interface ExtensionRequestInfo {
  _id: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  facultyId: PersonRef | string;
  projectId: { _id: string; projectId: string; title: string } | string;
  groupId?: { _id: string; groupName?: string; groupCode: string; members: Array<{ name: string }>; maxSizeOverride?: number };
  currentMaxSize: number;
  requestedMaxSize: number;
  reason: string;
  decisionNote?: string;
  decidedBy?: PersonRef;
  createdAt: string;
}

export interface StudentLookupResult extends PersonRef {
  inGroup: boolean;
}

// P7 — carry-forward + project continuity (D6/D7)

export interface EligibleSourceProjectInfo {
  sourceProjectId: string;
  sourceTermId: string;
  sourceTrackId: string;
  sourceGroupId?: string;
  project: { projectId: string; title: string; brief: string; department: string };
  term: { academicYear: string; name: string };
}

export interface CarryForwardMemberSnapshot {
  userId: string;
  eligible: boolean;
  reason?: string;
}

export interface CarryForwardRequestInfo {
  _id: string;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  sourceProjectId: { _id: string; projectId: string; title: string; brief?: string } | string;
  facultyId: PersonRef | string;
  memberSnapshot: CarryForwardMemberSnapshot[];
  decisionReason?: string;
  createdAt: string;
}

export const KIND_LABELS: Record<JoinRequestInfo['kind'], string> = {
  'team-up': 'Team-up request',
  'join-group': 'Join request',
  'invite-student': 'Group invitation',
  'merge-group': 'Group merge request',
  'faculty-pick': 'Project invitation',
};
