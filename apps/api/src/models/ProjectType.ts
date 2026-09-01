import mongoose, { Document, Schema } from 'mongoose';

/**
 * ProjectType — an institute's own list of project categories (D1/D3).
 * "IDP"/"UROP"/"CAPSTONE" are rows seeded as data, never enums in code.
 *
 * Institute-scoped (not a global catalog): each institute-admin creates and
 * owns their institute's project types, exactly like Term/TermTrack. `code` is
 * unique *per institute*, so two institutes may each define "CAPSTONE" without
 * colliding. Every consumer (TermTrack.projectTypeId, Project.projectTypeId,
 * User.coordinatorProjectTypeId, analytics term-comparison) resolves a type by
 * its `_id` off an already-institute-scoped parent, so no downstream query
 * needs to re-filter by institute.
 */
export interface IProjectType extends Document {
  _id: mongoose.Types.ObjectId;
  /** Owning tenant (G1 idiom). Required — routes resolve it from the caller's session/selection; a direct-model write self-heals to the sole institute (see pre-validate hook). */
  instituteId: mongoose.Types.ObjectId;
  /** Short uppercase code used in project-ID patterns, e.g. "UROP". Unique per institute, not globally. */
  code: string;
  /** Display label, e.g. "Undergraduate Research Opportunities Programme" */
  label: string;
  active: boolean;
  /**
   * Optional succession rank for carry-forward (P7, D6/D7) — e.g. IDP=1, UROP=2,
   * Capstone=3. When unset, no admin ordering has been configured and the
   * carry-forward project-type-sequence check is skipped entirely (permissive
   * default — never hardcode an institution's progression in code).
   */
  order?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectTypeSchema = new Schema<IProjectType>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
  },
  code: {
    type: String,
    required: true,
    uppercase: true,
    trim: true,
    maxlength: 20,
    validate: {
      validator: (code: string) => /^[A-Z0-9_-]+$/.test(code),
      message: 'Project type code may only contain A-Z, 0-9, "_" and "-"',
    },
  },
  label: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  active: {
    type: Boolean,
    default: true,
  },
  order: {
    type: Number,
    min: 0,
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

// G1 idiom (mirrors Term.ts): self-heals instituteId for any write path that
// creates a ProjectType directly against the model instead of through the
// route (tests, scripts) — falls back to the sole provisioned institute. Once
// a second institute exists this stops guessing and the `required` validation
// below surfaces a clear error instead.
ProjectTypeSchema.pre('validate', async function (next) {
  if (this.instituteId) return next();
  try {
    const { getSoleInstitute } = await import('../services/instituteService');
    const sole = await getSoleInstitute();
    if (sole) this.instituteId = sole._id;
    next();
  } catch (error) {
    next(error as Error);
  }
});

// Was a global `code` unique index — now scoped per institute so two institutes
// may each define the same code. The pre-existing production `code_1` index is
// dropped by config/ensureIndexes.ts's STALE_INDEXES on startup; autoIndex
// creates this compound one from the schema.
ProjectTypeSchema.index({ instituteId: 1, code: 1 }, { unique: true });
ProjectTypeSchema.index({ instituteId: 1 });

export const ProjectType = mongoose.model<IProjectType>('ProjectType', ProjectTypeSchema);
export default ProjectType;
