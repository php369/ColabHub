import crypto from 'crypto';
import { config } from '../config/environment';

/**
 * Symmetric encryption for secrets stored at rest (Google Calendar refresh/access
 * tokens — see models/GoogleCalendarToken.ts). Derives a 32-byte AES-256-GCM key
 * from JWT_SECRET via SHA-256 rather than requiring a dedicated env var, matching
 * this repo's "build everything on free tier, no new required config" posture (D16/D17).
 */

const ALGORITHM = 'aes-256-gcm';
const key = crypto.createHash('sha256').update(config.JWT_SECRET).digest();

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64');
}

export function decryptSecret(payload: string): string {
  const raw = Buffer.from(payload, 'base64');
  const iv = raw.subarray(0, 12);
  const authTag = raw.subarray(12, 28);
  const encrypted = raw.subarray(28);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}
