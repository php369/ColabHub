import { config } from '../config/environment';
import { logger } from '../utils/logger';

/**
 * Cloudflare Turnstile verification (GD11). Real verification when
 * TURNSTILE_SECRET is configured, log-only (always passes) otherwise —
 * same "log-only when absent" pattern as emailAdapter.ts/RESEND_API_KEY.
 */

export interface TurnstileVerifier {
  readonly mode: 'cloudflare' | 'log-only';
  verify(token: string | undefined, remoteIp?: string): Promise<boolean>;
}

class LogOnlyTurnstileVerifier implements TurnstileVerifier {
  readonly mode = 'log-only' as const;

  async verify(token: string | undefined): Promise<boolean> {
    logger.info(`🛡️ [log-only turnstile] token=${token ? 'present' : 'absent'} — accepted (no secret configured)`);
    return true;
  }
}

class CloudflareTurnstileVerifier implements TurnstileVerifier {
  readonly mode = 'cloudflare' as const;

  constructor(private readonly secretKey: string) {}

  async verify(token: string | undefined, remoteIp?: string): Promise<boolean> {
    if (!token) return false;

    try {
      const body = new URLSearchParams({ secret: this.secretKey, response: token });
      if (remoteIp) body.set('remoteip', remoteIp);

      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });

      if (!response.ok) return false;
      const data = await response.json() as { success?: boolean };
      return data.success === true;
    } catch (error) {
      logger.error('Turnstile verification request failed:', error);
      return false;
    }
  }
}

let verifier: TurnstileVerifier | null = null;

export function getTurnstileVerifier(): TurnstileVerifier {
  if (!verifier) {
    if (config.TURNSTILE_SECRET) {
      verifier = new CloudflareTurnstileVerifier(config.TURNSTILE_SECRET);
      logger.info('🛡️ Turnstile verifier: Cloudflare');
    } else {
      verifier = new LogOnlyTurnstileVerifier();
      logger.info('🛡️ Turnstile verifier: log-only (TURNSTILE_SECRET not set)');
    }
  }
  return verifier;
}

/** Test hook: reset the memoized verifier (e.g. after changing env). */
export function resetTurnstileVerifier(): void {
  verifier = null;
}
