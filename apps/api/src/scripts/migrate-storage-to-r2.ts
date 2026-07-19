/**
 * MOOT as of 2026-07-19: the Supabase project held zero files at cutover
 * time, so this never needed to run — the owner deleted the Supabase
 * account and its env vars outright rather than leave an unused resource
 * around. Kept only as a reference implementation in case a future storage
 * migration needs the same "parse legacy URL → copy bytes → rewrite DB
 * field" shape; running it today is a safe no-op (zero Supabase URLs to
 * find in the DB).
 *
 * Original purpose (D18, P9B.1): copy every file still living on Supabase
 * Storage into Cloudflare R2 and rewrite the DB references from absolute
 * Supabase public URLs to `r2://<key>` object refs.
 *
 * Usage:  pnpm --filter @srm-portal/api migrate-storage      (dry run)
 *         pnpm --filter @srm-portal/api migrate-storage --yes (execute)
 *
 * - Downloads via the objects' public URLs with fetch — no Supabase SDK needed.
 * - Idempotent: fields already holding `r2://` refs (or anything that isn't a
 *   Supabase URL) are skipped, so it's safe to re-run after a partial failure.
 * - Keys are preserved (same folder/filename), so a re-run can also HEAD-check
 *   R2 and skip the byte copy if the object already landed.
 * - Supabase objects are NOT deleted — decommission the project manually once
 *   a term has passed with no legacy URLs left in the DB (D18's fallback window).
 */
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { Submission } from '../models/Submission';
import { GroupSubmission } from '../models/GroupSubmission';
import { MeetingLog } from '../models/MeetingLog';
import { User } from '../models/User';
import { StorageService, R2_URL_SCHEME } from '../services/storageService';

const EXECUTE = process.argv.includes('--yes');
const SUPABASE_URL_MARKER = '.supabase.co/storage/v1/object/public/';

interface FieldSpec {
  model: mongoose.Model<any>;
  fields: string[]; // dot paths into the document
}

const SPECS: FieldSpec[] = [
  { model: Submission, fields: ['reportUrl', 'pptUrl', 'presentationUrl'] },
  { model: GroupSubmission, fields: ['reportFile.url', 'presentationFile.url', 'presentationUrl'] },
  { model: MeetingLog, fields: ['momPdfUrl', 'momSignedPdfUrl'] },
  { model: User, fields: ['signatureUrl'] },
];

function getPath(doc: any, path: string): unknown {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), doc);
}

function setPath(doc: any, path: string, value: string): void {
  const parts = path.split('.');
  const last = parts.pop()!;
  const parent = parts.reduce((o, k) => (o == null ? o : o[k]), doc);
  if (parent != null) parent[last] = value;
}

/** Supabase public URL → the object key inside the bucket (folder/filename). */
function keyFromSupabaseUrl(url: string): string | null {
  const idx = url.indexOf(SUPABASE_URL_MARKER);
  if (idx === -1) return null;
  // After the marker comes "<bucket>/<folder>/<filename>"; drop the bucket segment.
  const afterBucket = url.slice(idx + SUPABASE_URL_MARKER.length).split('/').slice(1).join('/');
  return decodeURIComponent(afterBucket) || null;
}

async function migrateOne(url: string): Promise<string> {
  const key = keyFromSupabaseUrl(url);
  if (!key) throw new Error(`Cannot parse Supabase URL: ${url}`);

  if (await StorageService.fileExists(key)) {
    return `${R2_URL_SCHEME}${key}`; // already copied on a previous run
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status}) for ${url}`);
  const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
  const buffer = Buffer.from(await response.arrayBuffer());

  // Upload under the SAME key (folder + filename preserved) via the raw client
  // so the ref in the DB matches the legacy path exactly.
  const { r2Client, STORAGE_BUCKET } = await import('../config/r2');
  const { PutObjectCommand } = await import('@aws-sdk/client-s3');
  await r2Client.send(new PutObjectCommand({
    Bucket: STORAGE_BUCKET,
    Key: key,
    Body: buffer,
    ContentType: contentType,
  }));

  return `${R2_URL_SCHEME}${key}`;
}

async function main(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI);
  console.log(`Connected. Mode: ${EXECUTE ? 'EXECUTE' : 'DRY RUN (pass --yes to migrate)'}`);

  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (const spec of SPECS) {
    const modelName = spec.model.modelName;
    const orClauses = spec.fields.map(f => ({ [f]: { $regex: SUPABASE_URL_MARKER.replace(/\./g, '\\.') } }));
    const docs = await spec.model.find({ $or: orClauses });
    console.log(`\n${modelName}: ${docs.length} document(s) with Supabase URLs`);

    for (const doc of docs) {
      for (const field of spec.fields) {
        const value = getPath(doc, field);
        if (typeof value !== 'string' || !value.includes(SUPABASE_URL_MARKER)) {
          continue;
        }
        if (!EXECUTE) {
          console.log(`  would migrate ${modelName}(${doc._id}).${field}`);
          skipped++;
          continue;
        }
        try {
          const ref = await migrateOne(value);
          setPath(doc, field, ref);
          migrated++;
          console.log(`  ✓ ${modelName}(${doc._id}).${field} → ${ref}`);
        } catch (error) {
          failed++;
          console.error(`  ✗ ${modelName}(${doc._id}).${field}: ${(error as Error).message}`);
        }
      }
      if (EXECUTE && doc.isModified()) {
        // validateBeforeSave off: legacy documents may predate newer schema
        // rules; this script must only touch storage fields.
        await doc.save({ validateBeforeSave: false });
      }
    }
  }

  console.log(`\nDone. migrated=${migrated} pending(dry)=${skipped} failed=${failed}`);
  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('Migration crashed:', error);
  process.exit(1);
});
