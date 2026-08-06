import mongoose, { Document, Schema } from 'mongoose';
import { denormalizeInstituteId } from './plugins/denormalizeInstituteId';

export interface IProject extends Document {
  _id: mongoose.Types.ObjectId;
  projectId: string; // Unique identifier
  title: string;
  brief: string;
  description?: string;
  /** Denormalized from termId at save time (G1, GD6) — not required in-schema; a missed write path self-heals via the pre-save hook rather than hard-failing. */
  instituteId?: mongoose.Types.ObjectId;
  termId: mongoose.Types.ObjectId;
  trackId: mongoose.Types.ObjectId; // TermTrack — resolves the project type via config
  projectTypeId: mongoose.Types.ObjectId; // Denormalized from the track for query convenience
  department: string;
  prerequisites?: string;
  /** Research areas tagged by the faculty; validated against SystemConfig.researchAreas */
  researchAreas?: string[];
  facultyId: mongoose.Types.ObjectId;
  facultyName: string; // Denormalized for performance
  facultyIdNumber: string; // Faculty ID for display
  capacity?: number;
  status: 'draft' | 'published' | 'frozen' | 'assigned' | 'pending' | 'archived';
  assignedTo?: mongoose.Types.ObjectId; // Group or Student ID
  isFrozen: boolean;
  /**
   * Lineage link (P7, D6/D7): set when this project was created by carrying
   * forward a completed project from a past term. Walked at read time (both
   * directions) to render the full IDP → UROP → Capstone chain — never a
   * denormalized array, since the chain is realistically 2-3 hops.
   */
  parentProjectId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectSchema = new Schema<IProject>({
  projectId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  brief: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000
  },
  instituteId: {
    type: Schema.Types.ObjectId,
    ref: 'Institute',
    index: true,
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
  projectTypeId: {
    type: Schema.Types.ObjectId,
    ref: 'ProjectType',
    required: true
  },
  department: {
    type: String,
    required: true,
    trim: true
  },
  prerequisites: {
    type: String,
    trim: true,
    maxlength: 1000
  },
  researchAreas: {
    type: [String],
    default: []
  },
  facultyId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  facultyName: {
    type: String,
    required: true,
    trim: true
  },
  facultyIdNumber: {
    type: String,
    required: true,
    trim: true
  },
  capacity: {
    type: Number,
    min: 1,
    max: 10,
    default: 1
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'frozen', 'assigned', 'pending', 'archived'],
    required: true,
    default: 'draft'
  },
  assignedTo: {
    type: Schema.Types.ObjectId,
    ref: 'Group'
  },
  isFrozen: {
    type: Boolean,
    default: false
  },
  parentProjectId: {
    type: Schema.Types.ObjectId,
    ref: 'Project'
  }
}, {
  timestamps: true,
  optimisticConcurrency: true, // Enable optimistic locking
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    }
  }
});

// Compound indexes for performance optimization
ProjectSchema.index({ status: 1, trackId: 1, department: 1 });
ProjectSchema.index({ facultyId: 1, trackId: 1 }); // Faculty's projects by track
ProjectSchema.index({ status: 1, createdAt: -1 }); // Recent projects by status
ProjectSchema.index({ termId: 1, trackId: 1 }); // Projects by term/track
ProjectSchema.index({ assignedTo: 1 }); // Find project by assigned group/student
ProjectSchema.index({ parentProjectId: 1 }); // Lineage chain walk (P7)

denormalizeInstituteId(ProjectSchema);

export const Project = mongoose.model<IProject>('Project', ProjectSchema);
export default Project;