import mongoose, { Document, Schema } from 'mongoose';

export interface IAssessment extends Document {
  _id: mongoose.Types.ObjectId;
  title: string;
  description: string;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  dueDate: Date;
  facultyId: mongoose.Types.ObjectId;
  status: 'draft' | 'published' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const AssessmentSchema = new Schema<IAssessment>({
  title: {
    type: String,
    required: true,
    maxlength: 200
  },
  description: {
    type: String,
    required: true,
    maxlength: 2000
  },
  termId: {
    type: Schema.Types.ObjectId,
    ref: 'Term',
    required: true
  },
  trackId: {
    type: Schema.Types.ObjectId,
    ref: 'TermTrack',
    required: true
  },
  dueDate: {
    type: Date,
    required: true
  },
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    default: 'draft'
  }
}, {
  timestamps: true,
  collection: 'assessments'
});

// Indexes
AssessmentSchema.index({ facultyId: 1, status: 1 });
AssessmentSchema.index({ trackId: 1, status: 1 });
AssessmentSchema.index({ dueDate: 1 });

export const Assessment = mongoose.model<IAssessment>('Assessment', AssessmentSchema);