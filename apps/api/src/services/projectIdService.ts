import mongoose, { Schema } from 'mongoose';
import { TermTrack, ITermTrack } from '../models/TermTrack';
import { ProjectType } from '../models/ProjectType';

/**
 * Project ID generator (D14).
 *
 * Generates human-readable project IDs from the track's admin-defined token
 * pattern, default "{TYPE}_{BATCHYEAR}_{FACULTYID}_{SEQ}"
 * → e.g. "CAPSTONE_2022_20125_1".
 *
 * Tokens:
 *   {TYPE}      — project type code (from the track's ProjectType row)
 *   {BATCHYEAR} — student batch year supplied by the caller (e.g. group leader's batch)
 *   {FACULTYID} — the accepting faculty's employee ID
 *   {SEQ}       — nth group joining that faculty for that track (atomic per track+faculty)
 *   {YEAR}      — current calendar year at generation time
 *
 * SEQ is allocated via an atomic upsert+$inc on a counter collection so
 * concurrent acceptances can never collide.
 */

interface IProjectIdCounter extends mongoose.Document {
  trackId: mongoose.Types.ObjectId;
  facultyKey: string;
  seq: number;
}

const ProjectIdCounterSchema = new Schema<IProjectIdCounter>({
  trackId: { type: Schema.Types.ObjectId, ref: 'TermTrack', required: true },
  facultyKey: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});
ProjectIdCounterSchema.index({ trackId: 1, facultyKey: 1 }, { unique: true });

const ProjectIdCounter = mongoose.model<IProjectIdCounter>('ProjectIdCounter', ProjectIdCounterSchema);

export interface ProjectIdContext {
  /** Batch year of the (lead) student, e.g. "2022" */
  batchYear: string;
  /** Accepting faculty's employee ID (User.facultyId) */
  facultyIdNumber: string;
}

const KNOWN_TOKENS = ['TYPE', 'BATCHYEAR', 'FACULTYID', 'SEQ', 'YEAR'] as const;

/** Validate that a pattern only uses known tokens; returns the unknown ones. */
export function findUnknownTokens(pattern: string): string[] {
  const tokens = [...pattern.matchAll(/\{([^{}]+)\}/g)].map(m => m[1]);
  return tokens.filter(t => !(KNOWN_TOKENS as readonly string[]).includes(t));
}

/** Atomically reserve the next sequence number for (track, faculty). */
export async function nextSequence(
  trackId: string | mongoose.Types.ObjectId,
  facultyIdNumber: string
): Promise<number> {
  const counter = await ProjectIdCounter.findOneAndUpdate(
    { trackId, facultyKey: facultyIdNumber },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
}

/**
 * Generate a project ID for a group being accepted onto a faculty's project.
 * Reads the pattern and project type from the track — no hardcoded formats.
 */
export async function generateProjectId(
  track: ITermTrack | string | mongoose.Types.ObjectId,
  ctx: ProjectIdContext
): Promise<string> {
  const trackDoc = typeof track === 'object' && 'projectIdPattern' in track
    ? track
    : await TermTrack.findById(track);
  if (!trackDoc) {
    throw new Error('Track not found for project ID generation');
  }

  const projectType = await ProjectType.findById(trackDoc.projectTypeId);
  if (!projectType) {
    throw new Error('Project type not found for project ID generation');
  }

  const pattern = trackDoc.projectIdPattern;
  const unknown = findUnknownTokens(pattern);
  if (unknown.length > 0) {
    throw new Error(`Project ID pattern contains unknown tokens: ${unknown.join(', ')}`);
  }

  const seq = pattern.includes('{SEQ}')
    ? await nextSequence(trackDoc._id, ctx.facultyIdNumber)
    : 0;

  return pattern
    .replace(/\{TYPE\}/g, projectType.code)
    .replace(/\{BATCHYEAR\}/g, ctx.batchYear)
    .replace(/\{FACULTYID\}/g, ctx.facultyIdNumber)
    .replace(/\{SEQ\}/g, String(seq))
    .replace(/\{YEAR\}/g, String(new Date().getFullYear()));
}
