import mongoose, { Document, Schema } from 'mongoose';

/**
 * StudentEvaluation — per-student marks, keyed by the track's DOM components (P1).
 * The old hardcoded cla1/cla2/cla3/reportPresentation structure is gone: components
 * are rows referencing the DOM by componentKey. Conversions (conduct → convert) and
 * totals are computed by the service layer against the track's DOM, since the model
 * cannot know component weights on its own.
 */

export interface IEvaluationComponentScore {
  /** DOM component key from the track (e.g. "cla-1" at SRM — pure data) */
  componentKey: string;
  /** Denormalized from the DOM component for aggregation */
  kind: 'internal' | 'external';
  /** Raw score out of the component's conductedMarks */
  conduct: number;
  /** Converted score out of the component's convertedWeight (service-computed) */
  convert: number;
  comments?: string;
  /** Student was marked absent for this component — conduct/convert are forced to 0 */
  absent?: boolean;
  /** Required when absent is true; persisted for admin/audit visibility */
  absentReason?: string;
}

export interface IStudentEvaluation extends Document {
  _id: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  facultyId: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId;
  components: IEvaluationComponentScore[];
  totalInternal: number;
  totalExternal: number;
  total: number;
  isPublished: boolean;
  publishedAt?: Date;
  publishedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const EvaluationComponentScoreSchema = new Schema<IEvaluationComponentScore>({
  componentKey: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 50
  },
  kind: {
    type: String,
    enum: ['internal', 'external'],
    required: true
  },
  conduct: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },
  convert: {
    type: Number,
    required: true,
    min: 0,
    default: 0
  },
  comments: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  absent: {
    type: Boolean,
    default: false
  },
  absentReason: {
    type: String,
    trim: true,
    maxlength: 500
  }
}, { _id: false });

const StudentEvaluationSchema = new Schema<IStudentEvaluation>({
  studentId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  groupId: {
    type: Schema.Types.ObjectId,
    ref: 'Group',
    required: false
  },
  projectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project',
    required: true
  },
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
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
  components: {
    type: [EvaluationComponentScoreSchema],
    default: []
  },
  totalInternal: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  totalExternal: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  total: {
    type: Number,
    required: true,
    default: 0,
    min: 0
  },
  isPublished: {
    type: Boolean,
    required: true,
    default: false
  },
  publishedAt: {
    type: Date
  },
  publishedBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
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

// Component keys must be unique within one evaluation document
StudentEvaluationSchema.pre('validate', function (next) {
  const keys = this.components.map(c => c.componentKey);
  if (new Set(keys).size !== keys.length) {
    return next(new Error('Evaluation component keys must be unique'));
  }
  const missingReason = this.components.find(c => c.absent && !c.absentReason?.trim());
  if (missingReason) {
    return next(new Error(`absentReason is required when a component is marked absent (${missingReason.componentKey})`));
  }
  next();
});

// Absent components always score 0 regardless of what conduct/convert were set to
StudentEvaluationSchema.pre('save', function (next) {
  for (const c of this.components) {
    if (c.absent) {
      c.conduct = 0;
      c.convert = 0;
    }
  }
  next();
});

// Totals are re-derived from component rows on every save (weights already applied
// by the service into `convert`; the model only sums, so no DOM lookup is needed).
StudentEvaluationSchema.pre('save', function (next) {
  const round1 = (n: number) => Math.round(n * 10) / 10;
  this.totalInternal = round1(this.components
    .filter(c => c.kind === 'internal')
    .reduce((sum, c) => sum + c.convert, 0));
  this.totalExternal = round1(this.components
    .filter(c => c.kind === 'external')
    .reduce((sum, c) => sum + c.convert, 0));
  this.total = round1(this.totalInternal + this.totalExternal);
  next();
});

// Set publishedAt when isPublished changes to true
StudentEvaluationSchema.pre('save', function (next) {
  if (this.isModified('isPublished') && this.isPublished && !this.publishedAt) {
    this.publishedAt = new Date();
  }
  next();
});

// Compound indexes for performance optimization (unique per student-project)
StudentEvaluationSchema.index({ studentId: 1, groupId: 1, projectId: 1 }, { unique: true });
StudentEvaluationSchema.index({ facultyId: 1 });
StudentEvaluationSchema.index({ groupId: 1 });
StudentEvaluationSchema.index({ termId: 1, trackId: 1 });
StudentEvaluationSchema.index({ isPublished: 1 });

export const StudentEvaluation = mongoose.model<IStudentEvaluation>('StudentEvaluation', StudentEvaluationSchema);
export default StudentEvaluation;
