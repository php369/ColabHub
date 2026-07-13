import mongoose, { Document, Schema } from 'mongoose';

/**
 * ProjectType — admin-managed list of project categories (D1/D3).
 * "IDP"/"UROP"/"CAPSTONE" are rows seeded as data, never enums in code.
 */
export interface IProjectType extends Document {
  _id: mongoose.Types.ObjectId;
  /** Short uppercase code used in project-ID patterns, e.g. "UROP" */
  code: string;
  /** Display label, e.g. "Undergraduate Research Opportunities Programme" */
  label: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectTypeSchema = new Schema<IProjectType>({
  code: {
    type: String,
    required: true,
    unique: true,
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
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc: any, ret: any) => {
      delete ret.__v;
      return ret;
    },
  },
});

export const ProjectType = mongoose.model<IProjectType>('ProjectType', ProjectTypeSchema);
export default ProjectType;
