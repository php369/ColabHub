import mongoose from 'mongoose';

/**
 * In-process auth-context cache (9B.1 readiness sweep item 1; D24: stays
 * in-process by design — local memory beats a network hop, and ≤60s staleness
 * on role/leadership flags is accepted). Lives in its own module (not
 * roleService) so the Group/User models can invalidate entries from their
 * save/delete hooks without a model ↔ service import cycle.
 */

export interface AuthContext {
  id: string;
  email: string;
  name: string;
  role: import('./authService').EffectiveRole;
  isGroupLeader: boolean;
  isCoordinator: boolean;
  /** Absent for admin — cross-institute by design (GD8). */
  instituteId?: string;
}

const TTL_MS = 60_000;
const MAX_ENTRIES = 10_000; // ~1KB/entry worst case — bounded, not a leak

const cache = new Map<string, { ctx: AuthContext; expiresAt: number }>();

export function getCachedAuthContext(userId: string): AuthContext | null {
  const entry = cache.get(userId);
  if (entry && entry.expiresAt > Date.now()) return entry.ctx;
  if (entry) cache.delete(userId);
  return null;
}

export function setCachedAuthContext(userId: string, ctx: AuthContext): void {
  if (cache.size >= MAX_ENTRIES) {
    cache.clear(); // simplest bound; refill costs one query per user
  }
  cache.set(userId, { ctx, expiresAt: Date.now() + TTL_MS });
}

/**
 * Drop a user's cached context. Wired into User (any save — covers
 * coordinator/role flips) and Group (save/delete — covers leadership changes)
 * model hooks; safe to call from anywhere a role-relevant mutation happens.
 */
export function invalidateAuthContext(userId: string | mongoose.Types.ObjectId | undefined | null): void {
  if (userId) cache.delete(userId.toString());
}

/** Test-only. */
export function clearAuthContextCache(): void {
  cache.clear();
}
