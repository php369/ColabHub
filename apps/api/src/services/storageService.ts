import { Readable } from 'stream';
import {
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl as presignCommand } from '@aws-sdk/s3-request-presigner';
import { r2Client, STORAGE_BUCKET, STORAGE_FOLDERS } from '../config/r2';
import { config } from '../config/environment';
import { logger } from '../utils/logger';

export interface UploadResult {
  url: string;
  path: string;
  size: number;
}

/**
 * Stored object references use the scheme `r2://<key>` instead of a permanent
 * public URL (D18: student work must not be permanently public). API responses
 * are rewritten to time-limited presigned URLs by middleware/presignFileUrls.ts.
 * Legacy absolute Supabase URLs already in the DB pass through untouched until
 * scripts/migrate-storage-to-r2.ts is run.
 */
export const R2_URL_SCHEME = 'r2://';

export class StorageService {
  /**
   * Upload file to Cloudflare R2 (private bucket)
   */
  static async uploadFile(
    buffer: Buffer,
    filename: string,
    folder: 'solo' | 'group' | 'mom' | 'signatures' | 'invoices',
    contentType: string = 'application/pdf'
  ): Promise<UploadResult> {
    try {
      // Generate unique filename with timestamp
      const timestamp = Date.now();
      const sanitizedFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
      const uniqueFilename = `${timestamp}_${sanitizedFilename}`;

      // Determine folder path
      const folderPath = folder === 'solo' ? STORAGE_FOLDERS.SOLO_SUBMISSIONS
        : folder === 'group' ? STORAGE_FOLDERS.GROUP_SUBMISSIONS
        : folder === 'mom' ? STORAGE_FOLDERS.MOM_DOCUMENTS
        : folder === 'invoices' ? STORAGE_FOLDERS.INVOICES
        : STORAGE_FOLDERS.SIGNATURES;
      const filePath = `${folderPath}/${uniqueFilename}`;

      logger.info('Uploading file to R2:', {
        filename: uniqueFilename,
        folder: folderPath,
        size: buffer.length,
        contentType
      });

      await r2Client.send(new PutObjectCommand({
        Bucket: STORAGE_BUCKET,
        Key: filePath,
        Body: buffer,
        ContentType: contentType,
      }));

      return {
        url: `${R2_URL_SCHEME}${filePath}`,
        path: filePath,
        size: buffer.length
      };
    } catch (error: any) {
      logger.error('Storage upload error:', error);
      throw new Error(`Failed to upload file: ${error.message}`);
    }
  }

  /** Whether a stored value is an R2 object reference (vs a legacy absolute URL). */
  static isObjectRef(value: string): boolean {
    return typeof value === 'string' && value.startsWith(R2_URL_SCHEME);
  }

  /** Extract the object key from an `r2://` reference or pass a bare key through. */
  static keyFromRef(ref: string): string {
    return ref.startsWith(R2_URL_SCHEME) ? ref.slice(R2_URL_SCHEME.length) : ref;
  }

  /**
   * Presigned, time-limited GET URL for a stored object.
   * Legacy absolute URLs (pre-migration Supabase public links) are returned as-is.
   */
  static async getSignedUrl(
    pathOrRef: string,
    expiresIn: number = config.R2_SIGNED_URL_TTL_SECONDS
  ): Promise<string | null> {
    try {
      if (/^https?:\/\//i.test(pathOrRef)) {
        return pathOrRef;
      }
      return await presignCommand(
        r2Client,
        new GetObjectCommand({ Bucket: STORAGE_BUCKET, Key: StorageService.keyFromRef(pathOrRef) }),
        { expiresIn }
      );
    } catch (error: any) {
      logger.error('Storage signed URL error:', error);
      return null;
    }
  }

  /**
   * Download an object's bytes (used by MoM signature stamping, which
   * re-reads the student's uploaded PDF server-side).
   */
  static async downloadObject(pathOrRef: string): Promise<{ data: Buffer; contentType: string }> {
    const key = StorageService.keyFromRef(pathOrRef);
    const result = await r2Client.send(new GetObjectCommand({ Bucket: STORAGE_BUCKET, Key: key }));
    const bytes = await result.Body!.transformToByteArray();
    return { data: Buffer.from(bytes), contentType: result.ContentType ?? 'application/octet-stream' };
  }

  /**
   * M7 (docs/plan/MONETIZATION_PLAN.md): stream an object's bytes rather than buffering the whole
   * thing into memory first — used by the MoM file download route, which only needs to relay bytes
   * to the client, not touch them server-side (unlike `downloadObject`, which
   * `meetingService.ts`'s MoM-signing flow still needs buffered since it re-reads the PDF to stamp
   * it). `result.Body` is typed as a cross-runtime union by the SDK, but in this Node process it is
   * always a real `Readable` (an `IncomingMessage`) with an `SdkStreamMixin` attached — the same
   * object `downloadObject` already calls `.transformToByteArray()` on, just piped instead of
   * collected here.
   */
  static async getObjectStream(pathOrRef: string): Promise<{ stream: Readable; contentType: string; contentLength?: number }> {
    const key = StorageService.keyFromRef(pathOrRef);
    const result = await r2Client.send(new GetObjectCommand({ Bucket: STORAGE_BUCKET, Key: key }));
    return {
      stream: result.Body as Readable,
      contentType: result.ContentType ?? 'application/octet-stream',
      contentLength: result.ContentLength,
    };
  }

  /**
   * Delete file from R2. Legacy Supabase URLs are skipped (those objects are
   * cleaned up when the Supabase project is decommissioned).
   */
  static async deleteFile(filePath: string): Promise<boolean> {
    try {
      if (/^https?:\/\//i.test(filePath)) {
        logger.warn('Skipping delete of legacy external URL:', { filePath });
        return false;
      }
      await r2Client.send(new DeleteObjectCommand({
        Bucket: STORAGE_BUCKET,
        Key: StorageService.keyFromRef(filePath),
      }));
      logger.info('File deleted successfully:', { filePath });
      return true;
    } catch (error: any) {
      logger.error('Storage delete error:', error);
      return false;
    }
  }

  /**
   * Check if file exists
   */
  static async fileExists(filePath: string): Promise<boolean> {
    try {
      await r2Client.send(new HeadObjectCommand({
        Bucket: STORAGE_BUCKET,
        Key: StorageService.keyFromRef(filePath),
      }));
      return true;
    } catch (error) {
      return false;
    }
  }
}
