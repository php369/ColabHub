/**
 * Pre-flight check for the {applicant, projectId} partial-unique indexes added
 * to models/Application.ts (at most one *pending* application per group, and per
 * solo student, for any one project).
 *
 * `autoIndex` builds these on the next write — but if the live collection
 * already holds duplicate pending rows for the same (group|student, project),
 * that build fails with E11000, and config/ensureIndexes.ts's never-throw
 * contract turns the failure into a log line: the index silently does not
 * exist and the concurrency hole stays open.
 *
 * This is REPORT-ONLY. It lists every offending group of pending applications so
 * a human can decide which rows to revoke (set status to 'released' or delete)
 * before the deploy. It never modifies application data.
 *
 * Usage:  pnpm --filter @srm-portal/api report-duplicate-pending-applications
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Application } from '../models/Application';

interface DupRow {
  _id: { key: mongoose.Types.ObjectId; projectId: mongoose.Types.ObjectId };
  count: number;
  applicationIds: mongoose.Types.ObjectId[];
}

async function findDuplicates(keyField: 'groupId' | 'studentId'): Promise<DupRow[]> {
  return Application.aggregate<DupRow>([
    { $match: { status: 'pending', [keyField]: { $exists: true, $ne: null } } },
    {
      $group: {
        _id: { key: `$${keyField}`, projectId: '$projectId' },
        count: { $sum: 1 },
        applicationIds: { $push: '$_id' },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1 } },
  ]);
}

function report(label: 'group' | 'student', rows: DupRow[]): void {
  if (rows.length === 0) {
    console.log(`  ${label}: none — clean.`);
    return;
  }
  console.log(`  ${label}: ${rows.length} (${label}, project) pair(s) with more than one pending application:`);
  for (const row of rows) {
    console.log(
      `    ${label}=${row._id.key} project=${row._id.projectId} — ${row.count} rows: ` +
      row.applicationIds.map(id => id.toString()).join(', ')
    );
  }
}

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log('Connected. Scanning for duplicate PENDING applications (report only — no writes).\n');

  const [groupDups, studentDups] = await Promise.all([
    findDuplicates('groupId'),
    findDuplicates('studentId'),
  ]);

  report('group', groupDups);
  report('student', studentDups);

  const total = groupDups.length + studentDups.length;
  console.log('');
  if (total === 0) {
    console.log('No duplicates — the partial-unique indexes will build cleanly on deploy.');
  } else {
    console.log(
      `${total} conflicting pair(s). Resolve each (revoke/release the extra row) before deploying, ` +
      'or the unique index build will fail and leave the collection unprotected.'
    );
  }

  await mongoose.disconnect();
  process.exit(total === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('Scan crashed:', error);
  process.exit(1);
});
