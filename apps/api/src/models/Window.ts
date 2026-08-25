import mongoose, { Document, Schema } from 'mongoose';

/**
 * One completed open period of a window, archived when the window is reopened.
 * Called a "run", never a "phase" — proposal/application/submission/assessment
 * are the phases, and overloading that word here would be actively confusing.
 */
export interface IWindowRun {
  startDate: Date;
  endDate: Date;
}

export interface IWindow extends Document {
  _id: mongoose.Types.ObjectId;
  windowType: 'proposal' | 'application' | 'submission' | 'assessment';
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId; // TermTrack the window belongs to
  /** DOM component key from the track (for submission/assessment windows) */
  componentKey?: string;
  /**
   * The CURRENT run. Every consumer in the codebase reads these two fields as a
   * single interval (classifyWindow, isWindowActive, deadline reminders, the
   * /stats deadline query) — reopening archives the old interval into
   * `previousRuns` rather than widening these, so all of that keeps working.
   */
  startDate: Date;
  endDate: Date;
  /**
   * Append-only history of earlier runs, oldest first. Absent on windows that
   * have never been reopened. A record, never a gate: overlap validation
   * deliberately ignores it (see windowSchedulingService).
   */
  previousRuns?: IWindowRun[];
  isActive: boolean; // Computed based on current time
  createdBy: mongoose.Types.ObjectId; // Coordinator
  createdAt: Date;
  updatedAt: Date;
}

const WindowSchema = new Schema<IWindow>({
  windowType: {
    type: String,
    enum: ['proposal', 'application', 'submission', 'assessment'],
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
    trim: true,
    lowercase: true,
    maxlength: 50
  },
  startDate: {
    type: Date,
    required: true
  },
  endDate: {
    type: Date,
    required: true
  },
  previousRuns: {
    type: [
      new Schema<IWindowRun>(
        {
          startDate: { type: Date, required: true },
          endDate: { type: Date, required: true }
        },
        { _id: false }
      )
    ],
    default: undefined
  },
  isActive: {
    type: Boolean,
    default: false
  },
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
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

// Validation to ensure endDate is after startDate
WindowSchema.pre('save', function (next) {
  if (this.endDate <= this.startDate) {
    next(new Error('Window end time must be after start time'));
  } else {
    next();
  }
});

// Compute isActive based on current time
WindowSchema.pre('save', function (next) {
  const now = new Date();
  this.isActive = now >= this.startDate && now <= this.endDate;
  next();
});

// Compound index for efficient window lookups
WindowSchema.index({ windowType: 1, trackId: 1, isActive: 1 });
// Additional indexes for performance
WindowSchema.index({ startDate: 1, endDate: 1 });
WindowSchema.index({ createdBy: 1 });

export const Window = mongoose.model<IWindow>('Window', WindowSchema);
export default Window;