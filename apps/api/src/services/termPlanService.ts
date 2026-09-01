import { Term, ITerm } from '../models/Term';
import { TermTrack, ITermTrack } from '../models/TermTrack';
import { ProjectType } from '../models/ProjectType';
import { getEffectiveSystemConfig } from './systemConfigService';
import { findUnknownTokens } from './projectIdService';
import { getSoleInstitute } from './instituteService';

/**
 * Term Plan flow (P1, API-first — the admin UI wizard lands in P2):
 *   create term → add tracks → define DOM/rules → finalize (locks the DOM, D4)
 * Term lifecycle: draft → active → archived ("make legacy"; history stays queryable).
 */

export class TermPlanError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'TermPlanError';
  }
}

export interface CreateTermInput {
  academicYear: string;
  name: string;
  sequence: number;
  startDate: Date;
  endDate: Date;
  /** Explicit tenant selection — required once G4's Term Plan institute picker lands. */
  instituteId?: string;
}

export async function createTerm(input: CreateTermInput): Promise<ITerm> {
  let instituteId = input.instituteId;
  if (!instituteId) {
    const sole = await getSoleInstitute();
    if (!sole) {
      throw new TermPlanError('INSTITUTE_REQUIRED', 'instituteId must be specified (more than one institute is provisioned)');
    }
    instituteId = sole._id.toString();
  }

  const existing = await Term.findOne({ instituteId, academicYear: input.academicYear, name: input.name });
  if (existing) {
    throw new TermPlanError('TERM_EXISTS', `A term named "${input.name}" already exists for ${input.academicYear}`);
  }
  return Term.create({ ...input, instituteId, status: 'draft' });
}

export async function activateTerm(termId: string): Promise<ITerm> {
  const term = await Term.findById(termId);
  if (!term) throw new TermPlanError('TERM_NOT_FOUND', 'Term not found');
  if (term.status === 'archived') {
    throw new TermPlanError('TERM_ARCHIVED', 'An archived term cannot be reactivated');
  }
  term.status = 'active';
  await term.save();
  return term;
}

/** Archiving is the "make legacy" reset: tracks archive with the term. */
export async function archiveTerm(termId: string): Promise<ITerm> {
  const term = await Term.findById(termId);
  if (!term) throw new TermPlanError('TERM_NOT_FOUND', 'Term not found');
  term.status = 'archived';
  await term.save();
  await TermTrack.updateMany({ termId: term._id }, { $set: { status: 'archived' } });
  return term;
}

export interface TrackInput {
  projectTypeId: string;
  validityFrom?: Date;
  validityTo?: Date;
  dom?: ITermTrack['dom'];
  groupRules?: Partial<ITermTrack['groupRules']>;
  visibility?: Partial<ITermTrack['visibility']>;
  fieldLimits?: ITermTrack['fieldLimits'];
  panelConfig?: Partial<ITermTrack['panelConfig']>;
  projectIdPattern?: string;
}

export async function addTrack(termId: string, input: TrackInput): Promise<ITermTrack> {
  const term = await Term.findById(termId);
  if (!term) throw new TermPlanError('TERM_NOT_FOUND', 'Term not found');
  if (term.status === 'archived') {
    throw new TermPlanError('TERM_ARCHIVED', 'Cannot add tracks to an archived term');
  }

  const projectType = await ProjectType.findById(input.projectTypeId);
  if (!projectType || !projectType.active) {
    throw new TermPlanError('PROJECT_TYPE_INVALID', 'Project type not found or inactive');
  }
  // ProjectType is institute-scoped: a term may only use a type its own
  // institute owns. The route already asserts term ownership, so this closes
  // the remaining gap — an institute-admin passing another tenant's
  // projectTypeId in the body.
  if (projectType.instituteId?.toString() !== term.instituteId?.toString()) {
    throw new TermPlanError('PROJECT_TYPE_INVALID', 'Project type belongs to a different institute');
  }

  const duplicate = await TermTrack.findOne({ termId, projectTypeId: input.projectTypeId });
  if (duplicate) {
    throw new TermPlanError('TRACK_EXISTS', `A ${projectType.code} track already exists in this term`);
  }

  const pattern = input.projectIdPattern
    ?? (await getEffectiveSystemConfig(term.instituteId)).projectIdPatternDefault;
  const unknown = findUnknownTokens(pattern);
  if (unknown.length > 0) {
    throw new TermPlanError('PATTERN_INVALID', `Unknown project-ID tokens: ${unknown.join(', ')}`);
  }

  return TermTrack.create({
    termId,
    projectTypeId: input.projectTypeId,
    validityFrom: input.validityFrom ?? term.startDate,
    validityTo: input.validityTo ?? term.endDate,
    dom: input.dom ?? { components: [], gradingMode: 'internal-only' },
    groupRules: input.groupRules,
    visibility: input.visibility,
    fieldLimits: input.fieldLimits ?? [],
    panelConfig: input.panelConfig,
    projectIdPattern: pattern,
    domLocked: false,
    status: 'draft',
  });
}

export async function updateTrack(trackId: string, input: Partial<TrackInput>): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new TermPlanError('TRACK_NOT_FOUND', 'Track not found');
  if (track.status === 'archived') {
    throw new TermPlanError('TRACK_ARCHIVED', 'Cannot edit an archived track');
  }
  if (track.domLocked) {
    // D4: even non-DOM edits to a finalized track are limited; DOM/pattern are frozen
    // at the schema level, so reject anything that touches them with a clear error.
    if (input.dom !== undefined || input.projectIdPattern !== undefined) {
      throw new TermPlanError(
        'DOM_LOCKED',
        'This track is finalized (D4): the DOM and project-ID pattern cannot be edited. Archive the track and create a new one.'
      );
    }
  }

  if (input.projectIdPattern) {
    const unknown = findUnknownTokens(input.projectIdPattern);
    if (unknown.length > 0) {
      throw new TermPlanError('PATTERN_INVALID', `Unknown project-ID tokens: ${unknown.join(', ')}`);
    }
  }

  const { projectTypeId: _ignored, ...updatable } = input;
  track.set(updatable);
  await track.save();
  return track;
}

/**
 * Finalize a track: validates the DOM is complete, then locks it forever (D4).
 */
export async function finalizeTrack(trackId: string): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new TermPlanError('TRACK_NOT_FOUND', 'Track not found');
  if (track.status === 'archived') {
    throw new TermPlanError('TRACK_ARCHIVED', 'Cannot finalize an archived track');
  }
  if (track.domLocked) {
    throw new TermPlanError('ALREADY_FINALIZED', 'Track is already finalized');
  }
  if (!track.dom.components.length) {
    throw new TermPlanError('DOM_EMPTY', 'Cannot finalize a track with no DOM components');
  }
  track.domLocked = true;
  track.status = 'finalized';
  await track.save();
  return track;
}

/**
 * D4 destructive path: archiving a finalized track is the only way to "change" a
 * locked DOM (a replacement track is then created). Admin-visible and audited by
 * the calling route.
 */
export async function archiveTrack(trackId: string): Promise<ITermTrack> {
  const track = await TermTrack.findById(trackId);
  if (!track) throw new TermPlanError('TRACK_NOT_FOUND', 'Track not found');
  track.status = 'archived';
  await track.save();
  return track;
}

export async function getTermWithTracks(termId: string): Promise<{ term: ITerm; tracks: ITermTrack[] }> {
  const term = await Term.findById(termId);
  if (!term) throw new TermPlanError('TERM_NOT_FOUND', 'Term not found');
  const tracks = await TermTrack.find({ termId }).populate('projectTypeId');
  return { term, tracks };
}

export async function listTerms(status?: ITerm['status'], instituteId?: string): Promise<ITerm[]> {
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (instituteId) filter.instituteId = instituteId;
  return Term.find(filter).sort({ startDate: -1 });
}

/** The single currently-active term, if any (SRM runs one term at a time). */
export async function getActiveTerm(): Promise<ITerm | null> {
  return Term.findOne({ status: 'active' }).sort({ startDate: -1 });
}
