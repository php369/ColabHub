/**
 * ProjectType became institute-scoped (models/ProjectType.ts) — every row created
 * before this change has no `instituteId`. Post-deploy, `GET /terms/project-types`
 * auto-scopes to the caller's institute, so without this backfill every
 * institute-admin/coordinator sees zero project types and the "Add track" flow
 * has nothing to pick.
 *
 * For each unscoped ProjectType this derives the owning institute(s) from the
 * data that references it — `TermTrack.projectTypeId` (via each track's
 * `Term.instituteId`), `Project.projectTypeId` (denormalized `instituteId`), and
 * `User.coordinatorProjectTypeId` (the coordinator's `instituteId`):
 *
 *   - exactly one institute  → set `instituteId` on the row.
 *   - more than one          → the row stays with the institute that references
 *                              it most (ties broken by id, deterministic); every
 *                              other referencing institute gets its own CLONE
 *                              (same code/label/active/order) and that institute's
 *                              TermTracks / Projects / coordinator Users are
 *                              repointed to the clone.
 *   - zero references        → getSoleInstitute() (single-tenant install); if
 *                              more than one institute exists it's left
 *                              unresolved and the script exits non-zero.
 *
 * Idempotent: a row that already has `instituteId` is skipped, so re-running is
 * safe. Also drops the obsolete global `code_1` index and ensures the compound
 * `{instituteId, code}` unique index (both no-ops if config/ensureIndexes.ts or
 * autoIndex already did it).
 *
 * Usage:  pnpm --filter @srm-portal/api backfill-projecttype-institute          (dry run)
 *         pnpm --filter @srm-portal/api backfill-projecttype-institute --yes    (execute)
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { ProjectType } from '../models/ProjectType';
import { TermTrack } from '../models/TermTrack';
import { Term } from '../models/Term';
import { Project } from '../models/Project';
import { User } from '../models/User';
import { getSoleInstitute } from '../services/instituteService';

const EXECUTE = process.argv.includes('--yes');

/** Institute ids that reference a given projectTypeId, with a reference count each. */
async function referencingInstitutes(projectTypeId: mongoose.Types.ObjectId): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const bump = (id: string | undefined | null, by = 1) => {
    if (!id) return;
    counts.set(id, (counts.get(id) ?? 0) + by);
  };

  // TermTrack → Term.instituteId
  const tracks = await TermTrack.find({ projectTypeId }).select('termId').lean();
  const termIds = [...new Set(tracks.map(t => t.termId?.toString()).filter(Boolean))] as string[];
  if (termIds.length) {
    const terms = await Term.find({ _id: { $in: termIds } }).select('instituteId').lean();
    const instituteByTerm = new Map(terms.map(t => [t._id.toString(), t.instituteId?.toString()]));
    for (const track of tracks) bump(instituteByTerm.get(track.termId?.toString() ?? ''));
  }

  // Project.projectTypeId (denormalized instituteId)
  const projectAgg = await Project.aggregate<{ _id: mongoose.Types.ObjectId | null; count: number }>([
    { $match: { projectTypeId } },
    { $group: { _id: '$instituteId', count: { $sum: 1 } } },
  ]);
  for (const row of projectAgg) bump(row._id?.toString(), row.count);

  // User.coordinatorProjectTypeId
  const userAgg = await User.aggregate<{ _id: mongoose.Types.ObjectId | null; count: number }>([
    { $match: { coordinatorProjectTypeId: projectTypeId } },
    { $group: { _id: '$instituteId', count: { $sum: 1 } } },
  ]);
  for (const row of userAgg) bump(row._id?.toString(), row.count);

  return counts;
}

async function repointInstituteReferrers(
  fromId: mongoose.Types.ObjectId,
  toId: mongoose.Types.ObjectId,
  instituteId: string,
): Promise<{ tracks: number; projects: number; users: number }> {
  // TermTracks whose term belongs to this institute
  const termIds = (await Term.find({ instituteId }).select('_id').lean()).map(t => t._id);
  const trackRes = await TermTrack.updateMany(
    { projectTypeId: fromId, termId: { $in: termIds } },
    { $set: { projectTypeId: toId } },
  );
  const projRes = await Project.updateMany(
    { projectTypeId: fromId, instituteId },
    { $set: { projectTypeId: toId } },
  );
  const userRes = await User.updateMany(
    { coordinatorProjectTypeId: fromId, instituteId },
    { $set: { coordinatorProjectTypeId: toId } },
  );
  return { tracks: trackRes.modifiedCount, projects: projRes.modifiedCount, users: userRes.modifiedCount };
}

async function reconcileIndexes(): Promise<void> {
  const coll = ProjectType.collection;
  try {
    await coll.dropIndex('code_1');
    console.log('Dropped obsolete global code_1 index.');
  } catch (error: any) {
    if (error?.codeName === 'IndexNotFound' || error?.code === 27) {
      console.log('code_1 index already absent — nothing to drop.');
    } else {
      throw error;
    }
  }
  await coll.createIndex({ instituteId: 1, code: 1 }, { unique: true });
  await coll.createIndex({ instituteId: 1 });
  console.log('Ensured compound {instituteId, code} unique + {instituteId} indexes.');
}

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to write)'}`);

  const unscoped = await ProjectType.find({
    $or: [{ instituteId: { $exists: false } }, { instituteId: null }],
  });
  console.log(`Found ${unscoped.length} project type(s) with no instituteId.`);

  if (unscoped.length === 0) {
    if (EXECUTE) await reconcileIndexes();
    await mongoose.disconnect();
    return;
  }

  const sole = await getSoleInstitute();
  let resolvedSingle = 0;
  let resolvedSole = 0;
  let clonesCreated = 0;
  let unresolved = 0;

  for (const pt of unscoped) {
    const refs = await referencingInstitutes(pt._id);

    if (refs.size === 0) {
      if (!sole) {
        console.log(`  ✗ ${pt.code} (${pt._id}): no references and more than one institute exists — UNRESOLVED`);
        unresolved++;
        continue;
      }
      console.log(`  • ${pt.code} (${pt._id}): no references — assigning to sole institute ${sole._id}`);
      if (EXECUTE) await ProjectType.updateOne({ _id: pt._id }, { $set: { instituteId: sole._id } });
      resolvedSole++;
      continue;
    }

    // Deterministic primary: highest reference count, ties broken by institute id.
    const ranked = [...refs.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
    const [primaryInstitute] = ranked[0];
    const secondaries = ranked.slice(1);

    console.log(
      `  • ${pt.code} (${pt._id}): referenced by ${refs.size} institute(s) — ` +
      `primary ${primaryInstitute}${secondaries.length ? `, cloning for ${secondaries.map(s => s[0]).join(', ')}` : ''}`
    );
    if (EXECUTE) await ProjectType.updateOne({ _id: pt._id }, { $set: { instituteId: primaryInstitute } });
    resolvedSingle++;

    for (const [instituteId] of secondaries) {
      if (EXECUTE) {
        const clone = await ProjectType.create({
          instituteId,
          code: pt.code,
          label: pt.label,
          active: pt.active,
          order: pt.order,
        });
        const moved = await repointInstituteReferrers(pt._id, clone._id, instituteId);
        console.log(
          `      ↳ clone ${clone._id} for ${instituteId}: ` +
          `repointed ${moved.tracks} track(s), ${moved.projects} project(s), ${moved.users} coordinator(s)`
        );
      }
      clonesCreated++;
    }
  }

  console.log('\nSummary:');
  console.log(`  Resolved to a single institute : ${resolvedSingle}`);
  console.log(`  Clones created for co-referencing institutes : ${clonesCreated}`);
  console.log(`  Assigned via sole-institute fallback : ${resolvedSole}`);
  console.log(`  Left unresolved : ${unresolved}`);

  if (EXECUTE && unresolved === 0) {
    await reconcileIndexes();
    console.log('\nBackfill complete.');
  } else if (!EXECUTE) {
    console.log('\nDry run — pass --yes to write.');
  } else {
    console.log('\nBackfill wrote what it could; index reconciliation SKIPPED because rows are still unresolved.');
    console.log('Resolve them (assign instituteId by hand) and re-run with --yes.');
  }

  await mongoose.disconnect();
  if (unresolved > 0) process.exit(1);
}

main().catch((error) => {
  console.error('Backfill crashed:', error);
  process.exit(1);
});
