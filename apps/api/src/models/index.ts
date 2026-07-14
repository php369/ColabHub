// Export all models for easy importing
export { User } from './User';
export { ProjectType } from './ProjectType';
export { Term } from './Term';
export { TermTrack } from './TermTrack';
export { Enrollment } from './Enrollment';
export { Project } from './Project';
export { Group } from './Group';
export { GroupSubmission } from './GroupSubmission';
export { GroupMemberDetails } from './GroupMemberDetails';
export { Application } from './Application';
export { Window } from './Window';
export { StudentEvaluation } from './StudentEvaluation';
export { Assessment } from './Assessment';
export { MeetingLog } from './MeetingLog';
export { Submission } from './Submission';
export { Feedback } from './Feedback';
export { SystemConfig } from './SystemConfig';
export { AuditLog } from './AuditLog';
export { Notification } from './Notification';
export { JoinRequest } from './JoinRequest';
export { GroupSizeExtensionRequest } from './GroupSizeExtensionRequest';
export { MeetingRequest } from './MeetingRequest';
export { RescheduleRequest } from './RescheduleRequest';
export { GoogleCalendarToken } from './GoogleCalendarToken';

// Export types separately
export type { IUser, UserRole } from './User';
export type { IProjectType } from './ProjectType';
export type { ITerm } from './Term';
export type { ITermTrack, IDomComponent, IFieldLimit } from './TermTrack';
export type { IEnrollment } from './Enrollment';
export type { IProject } from './Project';
export type { IGroup } from './Group';
export type { IGroupSubmission } from './GroupSubmission';
export type { IGroupMemberDetails } from './GroupMemberDetails';
export type { IApplication } from './Application';
export type { IWindow } from './Window';
export type { IStudentEvaluation } from './StudentEvaluation';
export type { IAssessment } from './Assessment';
export type { IMeetingLog, MeetingType, MeetingStatus } from './MeetingLog';
export type { ISubmission } from './Submission';
export type { IFeedback } from './Feedback';
export type { ISystemConfig } from './SystemConfig';
export type { IAuditLog } from './AuditLog';
export type { INotification } from './Notification';
export type { IJoinRequest, IJoinConsent, JoinRequestKind, ConsentRole } from './JoinRequest';
export type { IGroupSizeExtensionRequest } from './GroupSizeExtensionRequest';
export type { IMeetingRequest, IProposedSlot } from './MeetingRequest';
export type { IRescheduleRequest } from './RescheduleRequest';
export type { IGoogleCalendarToken } from './GoogleCalendarToken';

// Re-export mongoose types for convenience
export { Types as MongooseTypes } from 'mongoose';