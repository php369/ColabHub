import mongoose, { Document, Schema } from 'mongoose';

/**
 * Term — an academic period (semester) that owns tracks (D3).
 * Archiving a term is the "make legacy" reset; archived data stays queryable forever.
 */
export interface ITerm extends Document {
  _id: mongoose.Types.ObjectId;
  /** Tenant (G1). Required — Term Plan admin flow resolves it (sole institute today; G4 adds a real picker for multi-institute). */
  instituteId: mongoose.Types.ObjectId;
  /** e.g. "2026-27" */
  academicYear: string;
  /** e.g. "Odd Semester" */
  name: string;
  /** Ordering within the academic year (1 = first term) */
  sequence: number;
  startDate: Date;
  endDate: Date;
  status: 'draft' | 'active' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const TermSchema = new Schema<ITerm>({
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    required: true,
  },
  academicYear: {
    type: String,
    required: true,
    trim: true,
    maxlength: 20,
    validate: {
      validator: (v: string) => /^\d{4}(-\d{2,4})?$/.test(v),
      message: 'academicYear must look like "2026" or "2026-27"',
    },
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  sequence: {
    type: Number,
    required: true,
    min: 1,
  },
  startDate: {
    type: Date,
    required: true,
  },
  endDate: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'archived'],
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

TermSchema.pre('save', function (next) {
  if (this.endDate <= this.startDate) {
    return next(new Error('Term end date must be after start date'));
  }
  next();
});

// G1: self-heals instituteId the same way termPlanService.createTerm does, for
// any write path that creates a Term directly against the model instead of
// through that service (tests, scripts) — falls back to the sole provisioned
// institute. Once a second institute exists this stops guessing and the
// `required` validation below surfaces a clear error instead.
TermSchema.pre('validate', async function (next) {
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

// G1: was global {academicYear,name} unique — now scoped per institute so two
// institutes may each have a "2026-27 Odd Semester" without collision.
TermSchema.index({ instituteId: 1, academicYear: 1, name: 1 }, { unique: true });
TermSchema.index({ status: 1 });
TermSchema.index({ instituteId: 1 });

export const Term = mongoose.model<ITerm>('Term', TermSchema);
export default Term;
