import { S3Client } from '@aws-sdk/client-s3';
import { config } from './environment';

/**
 * Cloudflare R2 storage client (D18 — replaces Supabase Storage).
 *
 * R2 is S3-compatible: the endpoint is the account-scoped R2 URL and the
 * region is always "auto". Credentials come from an R2 API token with
 * "Object Read & Write" on the bucket (Cloudflare dashboard → R2 → Manage
 * API Tokens). The bucket stays PRIVATE — downloads go out as time-limited
 * presigned GET URLs (see middleware/presignFileUrls.ts), never permanent
 * public links.
 */
export const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: config.R2_ACCESS_KEY_ID,
    secretAccessKey: config.R2_SECRET_ACCESS_KEY,
  },
});

export const STORAGE_BUCKET = config.R2_BUCKET;

// Folder structure (unchanged from the Supabase era so migrated objects keep
// their paths)
export const STORAGE_FOLDERS = {
  SOLO_SUBMISSIONS: 'submissions',
  GROUP_SUBMISSIONS: 'group_submissions',
  MOM_DOCUMENTS: 'mom_documents',
  SIGNATURES: 'signatures',
  INVOICES: 'invoices',
} as const;
