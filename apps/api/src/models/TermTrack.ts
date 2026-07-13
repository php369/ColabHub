import mongoose, { Document, Schema } from 'mongoose';

/**
 * TermTrack — one project-type track inside a term; the heart of configurability (D3).
 * Owns the DOM (assessment components), group rules, validation limits, templates,
 * panel config and the project-ID pattern. The DOM locks at finalization (D4): after
 * that, nobody — not even admin — edits it. Changing it means archiving the track and
 * creating a new one.
 */

export interface IDomComponent {
  /** Stable slug used as the reference key everywhere (windows, submissions, marks) */
  key: string;
  /** Display name, e.g. "CLA-1" or "Review-2" — pure data, never hardcoded */
  name: string;
  kind: 'internal' | 'external';
  /** Marks the component is conducted for (e.g. 20) */
  conductedMarks: number;
  /** Weight the conducted score converts to in the final total (e.g. 10) */
  convertedWeight: number;
  order: number;
  rubricUrl?: string;
  rubricText?: string;
}

export interface IFieldLimit {
  /** Field identifier, e.g. "proposal.description", "mom.notes" */
  field: string;
  minChars?: number;
  maxChars?: number;
}

export interface ITexTemplate {
  /** Storage URL of the uploaded .tex template (P2 uploads; P4/P5 consume) */
  templateUrl?: string;
  /** Field spec the student-facing form renders from */
  fields: Array<{ key: string; label: string; minChars?: number; maxChars?: number; required?: boolean }>;
}

export interface ITermTrack extends Document {
  _id: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  projectTypeId: mongoose.Types.ObjectId;
  /** Track-level validity window (defaults to the term's dates) */
  validityFrom?: Date;
  validityTo?: Date;
  dom: {
    components: IDomComponent[];
    gradingMode: 'internal-only' | 'internal-external';
    /** Percentage split when gradingMode is internal-external (must sum to 100) */
    internalSplit?: number;
    externalSplit?: number;
  };
  groupRules: {
    allowSolo: boolean;
    minSize: number;
    maxSize: number;
    maxGroupsPerFaculty: number;
    maxApplicationsPerStudent: number;
  };
  visibility: {
    internalMarksVisibleToStudents: boolean;
  };
  /** Per-field min/max character limits for free-text fields */
  fieldLimits: IFieldLimit[];
  templates: {
    mom?: ITexTemplate;
    report?: ITexTemplate;
  };
  panelConfig: {
    /** D9: 'same-as-project' (default) or an explicit department list */
    mode: 'same-as-project' | 'custom';
    eligibleDepartments: string[];
  };
  /** D14 token pattern, e.g. "{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}" */
  projectIdPattern: string;
  /** D4: true from finalization; the DOM and core config become immutable */
  domLocked: boolean;
  status: 'draft' | 'finalized' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const DomComponentSchema = new Schema<IDomComponent>({
  key: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 50,
    validate: {
      validator: (key: string) => /^[a-z0-9][a-z0-9-]*$/.test(key),
      message: 'Component key must be a lowercase slug (a-z, 0-9, "-")',
    },
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  kind: {
    type: String,
    enum: ['internal', 'external'],
    required: true,
  },
  conductedMarks: {
    type: Number,
    required: true,
    min: 1,
    max: 1000,
  },
  convertedWeight: {
    type: Number,
    required: true,
    min: 0,
    max: 1000,
  },
  order: {
    type: Number,
    required: true,
    min: 0,
  },
  rubricUrl: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
  rubricText: {
    type: String,
    trim: true,
    maxlength: 20000,
  },
}, { _id: false });

const FieldLimitSchema = new Schema<IFieldLimit>({
  field: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  minChars: {
    type: Number,
    min: 0,
  },
  maxChars: {
    type: Number,
    min: 1,
  },
}, { _id: false });

const TexTemplateSchema = new Schema<ITexTemplate>({
  templateUrl: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
  fields: [{
    _id: false,
    key: { type: String, required: true, trim: true, maxlength: 50 },
    label: { type: String, required: true, trim: true, maxlength: 200 },
    minChars: { type: Number, min: 0 },
    maxChars: { type: Number, min: 1 },
    required: { type: Boolean, default: false },
  }],
}, { _id: false });

const TermTrackSchema = new Schema<ITermTrack>({
  termId: {
    type: Schema.Types.ObjectId,
    ref: 'Term',
    required: true,
  },
  projectTypeId: {
    type: Schema.Types.ObjectId,
    ref: 'ProjectType',
    required: true,
  },
  validityFrom: {
    type: Date,
  },
  validityTo: {
    type: Date,
  },
  dom: {
    components: {
      type: [DomComponentSchema],
      default: [],
    },
    gradingMode: {
      type: String,
      enum: ['internal-only', 'internal-external'],
      default: 'internal-only',
    },
    internalSplit: {
      type: Number,
      min: 0,
      max: 100,
    },
    externalSplit: {
      type: Number,
      min: 0,
      max: 100,
    },
  },
  groupRules: {
    allowSolo: { type: Boolean, default: true },
    minSize: { type: Number, default: 1, min: 1, max: 50 },
    maxSize: { type: Number, default: 3, min: 1, max: 50 },
    maxGroupsPerFaculty: { type: Number, default: 10, min: 1, max: 500 },
    maxApplicationsPerStudent: { type: Number, default: 5, min: 1, max: 100 },
  },
  visibility: {
    internalMarksVisibleToStudents: { type: Boolean, default: true },
  },
  fieldLimits: {
    type: [FieldLimitSchema],
    default: [],
  },
  templates: {
    mom: { type: TexTemplateSchema },
    report: { type: TexTemplateSchema },
  },
  panelConfig: {
    mode: {
      type: String,
      enum: ['same-as-project', 'custom'],
      default: 'same-as-project',
    },
    eligibleDepartments: {
      type: [String],
      default: [],
    },
  },
  projectIdPattern: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  domLocked: {
    type: Boolean,
    default: false,
  },
  status: {
    type: String,
    enum: ['draft', 'finalized', 'archived'],
    required: true,
    default: 'draft',
  },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

/** Structural DOM validation (component keys unique; splits sane). */
TermTrackSchema.pre('validate', function (next) {
  const components = this.dom?.components ?? [];
  const keys = components.map(c => c.key);
  if (new Set(keys).size !== keys.length) {
    return next(new Error('DOM component keys must be unique within a track'));
  }
  const hasExternal = components.some(c => c.kind === 'external');
  if (this.dom.gradingMode === 'internal-external' && !hasExternal) {
    return next(new Error('gradingMode internal-external requires at least one external component'));
  }
  if (this.dom.gradingMode === 'internal-only' && hasExternal) {
    return next(new Error('gradingMode internal-only cannot contain external components'));
  }
  if (this.dom.gradingMode === 'internal-external') {
    const internal = this.dom.internalSplit ?? 0;
    const external = this.dom.externalSplit ?? 0;
    if (internal + external !== 100) {
      return next(new Error('internalSplit + externalSplit must equal 100'));
    }
  }
  if (this.groupRules.minSize > this.groupRules.maxSize) {
    return next(new Error('groupRules.minSize cannot exceed maxSize'));
  }
  next();
});

/**
 * D4 enforcement: once the DOM is locked, the DOM and grading-critical config are
 * immutable for everyone (including admin). Only archiving the track is allowed.
 */
TermTrackSchema.pre('save', function (next) {
  if (this.isNew) return next();
  const wasLocked = !this.isModified('domLocked') && this.domLocked;
  if (wasLocked) {
    const frozenPaths = ['dom', 'projectIdPattern', 'termId', 'projectTypeId', 'domLocked'];
    const touched = frozenPaths.filter(p => this.isModified(p));
    if (touched.length > 0) {
      return next(new Error(
        `Track DOM is locked (D4): cannot modify ${touched.join(', ')}. ` +
        'Archive this track and create a new one instead.'
      ));
    }
  }
  next();
});

TermTrackSchema.index({ termId: 1, projectTypeId: 1 }, { unique: true });
TermTrackSchema.index({ status: 1 });

export const TermTrack = mongoose.model<ITermTrack>('TermTrack', TermTrackSchema);
export default TermTrack;
