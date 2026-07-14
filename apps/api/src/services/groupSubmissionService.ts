import { GroupSubmission, IGroupSubmission } from '../models/GroupSubmission';
import { Group } from '../models/Group';
import { Application } from '../models/Application';
import { TermTrack } from '../models/TermTrack';

export interface CreateGroupSubmissionData {
  groupId: string;
  componentKey: string;
  githubUrl: string;
  presentationUrl?: string;
  comments?: string;
  submittedBy: string;
  reportFile?: { url: string; name: string; size: number; contentType: string; storagePath: string };
  presentationFile?: { url: string; name: string; size: number; contentType: string; storagePath: string };
  reportTexUrl?: string;
  metadata: { ipAddress: string; userAgent: string };
}

export class GroupSubmissionError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'GroupSubmissionError';
  }
}

/**
 * Validates and creates a GroupSubmission (DOM-component-keyed, P1: no enums).
 * Extracted from routes/groupSubmissions.ts so the LaTeX report pipeline (P5, item 29)
 * can create the same document shape without duplicating the validation chain.
 */
export class GroupSubmissionService {
  static async createGroupSubmission(data: CreateGroupSubmissionData): Promise<IGroupSubmission> {
    const group = await Group.findById(data.groupId);
    if (!group) throw new GroupSubmissionError(404, 'Group not found');

    const track = await TermTrack.findById(group.trackId);
    if (!track || !track.dom.components.some(c => c.key === data.componentKey)) {
      throw new GroupSubmissionError(400, `Component "${data.componentKey}" is not in this track's DOM`);
    }

    const application = await Application.findOne({ groupId: data.groupId, status: 'approved' });
    if (!application) {
      throw new GroupSubmissionError(404, 'No approved application found for this group');
    }

    const existingSubmission = await GroupSubmission.findOne({ groupId: data.groupId, componentKey: data.componentKey });
    if (existingSubmission) {
      throw new GroupSubmissionError(409, `Group has already submitted for ${data.componentKey}`);
    }

    const submissionData: any = {
      groupId: data.groupId,
      termId: group.termId,
      trackId: group.trackId,
      componentKey: data.componentKey,
      githubUrl: data.githubUrl,
      presentationUrl: data.presentationUrl,
      comments: data.comments,
      submittedBy: data.submittedBy,
      status: 'submitted',
      reportTexUrl: data.reportTexUrl,
      metadata: { ...data.metadata, totalFileSize: 0 },
    };
    if (data.reportFile) submissionData.reportFile = data.reportFile;
    if (data.presentationFile) submissionData.presentationFile = data.presentationFile;

    const submission = new GroupSubmission(submissionData);
    await submission.save();
    return submission;
  }
}

export default GroupSubmissionService;
