import mongoose, { Document, Schema } from 'mongoose';

export interface ISubmission extends Document {
  _id: mongoose.Types.ObjectId;
  submissionId: string; // Unique identifier
  groupId?: mongoose.Types.ObjectId; // For group submissions
  studentId?: mongoose.Types.ObjectId; // For solo submissions
  projectId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  /** DOM component key from the track (e.g. "cla-1" at SRM — pure data) */
  componentKey: string;
  /** Denormalized from the DOM component at creation time */
  componentKind: 'internal' | 'external';
  githubLink: string;
  reportUrl: string; // Cloudinary URL for PDF
  /** .tex source for the LaTeX-compiled report, when produced via the report pipeline (item 29) */
  reportTexUrl?: string;
  pptUrl?: string; // Cloudinary URL or external link (required for External only)
  presentationUrl?: string; // Alternative field name for compatibility
  submittedBy: mongoose.Types.ObjectId; // Group leader or solo student
  submittedAt: Date;
  isFrozen: boolean;
  facultyId: mongoose.Types.ObjectId;
  externalEvaluatorId?: mongoose.Types.ObjectId; // For external assessment
  facultyGrade?: number; // Out of 100
  externalGrade?: number; // Out of 100
  finalGrade?: number; // Combined grade
  facultyComments?: string; // Faculty feedback
  externalComments?: string; // External evaluator feedback
  isGraded: boolean;
  isGradeReleased: boolean;
  gradeReleased: boolean; // Alternative field name for compatibility
  meetUrl?: string; // Meeting URL for discussions
  comments?: string; // Optional comments from submitter
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const SubmissionSchema = new Schema<ISubmission>({
  submissionId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  groupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group'
  },
  studentId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
    required: true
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
  componentKey: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 50
  },
  componentKind: {
    type: String,
    enum: ['internal', 'external'],
    required: true,
    default: 'internal'
  },
  githubLink: {
    type: String,
    required: true,
    trim: true,
    validate: {
      validator: (url: string) => url.startsWith('https://github.com/'),
      message: 'GitHub link must be a valid GitHub repository URL'
    }
  },
  reportUrl: {
    type: String,
    required: true,
    trim: true
  },
  reportTexUrl: {
    type: String,
    trim: true
  },
  pptUrl: {
    type: String,
    trim: true
  },
  presentationUrl: {
    type: String,
    trim: true
  },
  submittedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  submittedAt: {
    type: Date,
    default: Date.now
  },
  isFrozen: {
    type: Boolean,
    default: true
  },
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  externalEvaluatorId: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  },
  facultyGrade: {
    type: Number,
    min: 0,
    max: 100
  },
  externalGrade: {
    type: Number,
    min: 0,
    max: 100
  },
  finalGrade: {
    type: Number,
    min: 0,
    max: 100
  },
  facultyComments: {
    type: String,
    trim: true
  },
  externalComments: {
    type: String,
    trim: true
  },
  isGraded: {
    type: Boolean,
    default: false
  },
  isGradeReleased: {
    type: Boolean,
    default: false
  },
  gradeReleased: {
    type: Boolean,
    default: false
  },
  meetUrl: {
    type: String,
    trim: true
  },
  comments: {
    type: String,
    trim: true
  },
  metadata: {
    ipAddress: String,
    userAgent: String
  }
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance optimization
SubmissionSchema.index({ groupId: 1, componentKey: 1 }); // Group submissions by component
SubmissionSchema.index({ studentId: 1, componentKey: 1 }); // Student submissions by component
SubmissionSchema.index({ termId: 1, trackId: 1 }); // Submissions by term/track
SubmissionSchema.index({ facultyId: 1, isGraded: 1 }); // Faculty grading queue
SubmissionSchema.index({ externalEvaluatorId: 1 }); // External evaluator queue
SubmissionSchema.index({ projectId: 1 }); // Project submissions
SubmissionSchema.index({ submittedAt: -1 }); // Recent submissions

// Validation: Must have either groupId OR studentId (not both, not neither)
SubmissionSchema.pre('save', function (next) {
  const hasGroup = !!this.groupId;
  const hasStudent = !!this.studentId;

  if (hasGroup && hasStudent) {
    return next(new Error('Submission cannot have both groupId and studentId'));
  }
  if (!hasGroup && !hasStudent) {
    return next(new Error('Submission must have either groupId or studentId'));
  }
  next();
});

// Final-grade bookkeeping. Internal components take the faculty grade directly;
// external components are graded by the P6 panel engine (weights come from the
// track's DOM, never from hardcoded splits).
SubmissionSchema.pre('save', function (next) {
  if (this.componentKind === 'internal' && this.facultyGrade !== undefined) {
    this.finalGrade = this.facultyGrade;
    this.isGraded = true;
  }
  next();
});

export const Submission = mongoose.model<ISubmission>('Submission', SubmissionSchema);
export default Submission;
