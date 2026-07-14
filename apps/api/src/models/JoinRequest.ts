import mongoose, { Document, Schema } from 'mongoose';

/**
 * JoinRequest — the single consent-driven record behind the P3 join/merge engine
 * (MASTER_PLAN P3 item 6). Every student-initiated join, group merge, vacancy
 * application and faculty cherry-pick flows through one of these kinds:
 *
 *   team-up        solo student → solo student; on accept a new group forms and
 *                  both enrollments' applicationPath flips to 'group' (the one
 *                  sanctioned solo→group transition besides restart).
 *   join-group     student → existing group (by code or marketplace vacancy).
 *   invite-student group (leader) → solo student ("group→solo").
 *   merge-group    group (leader) → group; all source members move into the
 *                  target and the source group dissolves.
 *   faculty-pick   faculty → individual student, pulling them into the group
 *                  assigned to one of the faculty's projects.
 *
 * Consents are computed at creation from the case rules (target student/leader,
 * plus the supervising faculty whenever the target group already holds an
 * accepted project). The request resolves 'accepted' only when every consent is
 * accepted; any decline resolves it 'declined'. Execution (the actual member
 * moves) happens in joinRequestService.executeJoin — never here.
 */

export type JoinRequestKind =
  | 'team-up'
  | 'join-group'
  | 'invite-student'
  | 'merge-group'
  | 'faculty-pick';

export type ConsentRole = 'target-student' | 'target-leader' | 'faculty';

export interface IJoinConsent {
  role: ConsentRole;
  userId: mongoose.Types.ObjectId;
  status: 'pending' | 'accepted' | 'declined';
  decidedAt?: Date;
}

export interface IJoinRequest extends Document {
  _id: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  kind: JoinRequestKind;
  /** User who created the request (student leader, solo student, or faculty) */
  initiatorId: mongoose.Types.ObjectId;
  /** Group the initiator represents (merge-group / invite-student) */
  sourceGroupId?: mongoose.Types.ObjectId;
  /** Solo student being targeted (team-up / invite-student / faculty-pick) */
  targetUserId?: mongoose.Types.ObjectId;
  /** Group being targeted (join-group / merge-group / faculty-pick destination) */
  targetGroupId?: mongoose.Types.ObjectId;
  /** Project context when the target group holds an accepted project */
  targetProjectId?: mongoose.Types.ObjectId;
  message?: string;
  consents: IJoinConsent[];
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const JoinConsentSchema = new Schema<IJoinConsent>({
  role: {
    type: String,
    enum: ['target-student', 'target-leader', 'faculty'],
    required: true,
  },
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined'],
    required: true,
    default: 'pending',
  },
  decidedAt: { type: Date },
}, { _id: false });

const JoinRequestSchema = new Schema<IJoinRequest>({
  termId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  kind: {
    type: String,
    enum: ['team-up', 'join-group', 'invite-student', 'merge-group', 'faculty-pick'],
    required: true,
  },
  initiatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  sourceGroupId: { type: Schema.Types.ObjectId, ref: 'Group' },
  targetUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  targetGroupId: { type: Schema.Types.ObjectId, ref: 'Group' },
  targetProjectId: { type: Schema.Types.ObjectId, ref: 'Project' },
  message: { type: String, trim: true, maxlength: 500 },
  consents: { type: [JoinConsentSchema], default: [] },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined', 'cancelled', 'expired'],
    required: true,
    default: 'pending',
  },
  resolvedAt: { type: Date },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

JoinRequestSchema.index({ trackId: 1, status: 1 });
JoinRequestSchema.index({ initiatorId: 1, trackId: 1, status: 1 });
JoinRequestSchema.index({ targetUserId: 1, status: 1 });
JoinRequestSchema.index({ targetGroupId: 1, status: 1 });
JoinRequestSchema.index({ 'consents.userId': 1, status: 1 });

export const JoinRequest = mongoose.model<IJoinRequest>('JoinRequest', JoinRequestSchema);
export default JoinRequest;
