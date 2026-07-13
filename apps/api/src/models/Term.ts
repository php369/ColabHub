import mongoose, { Document, Schema } from 'mongoose';

/**
 * Term — an academic period (semester) that owns tracks (D3).
 * Archiving a term is the "make legacy" reset; archived data stays queryable forever.
 */
export interface ITerm extends Document {
  _id: mongoose.Types.ObjectId;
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

TermSchema.index({ academicYear: 1, name: 1 }, { unique: true });
TermSchema.index({ status: 1 });

export const Term = mongoose.model<ITerm>('Term', TermSchema);
export default Term;
