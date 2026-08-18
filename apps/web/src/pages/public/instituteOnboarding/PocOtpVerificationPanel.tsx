import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../../../utils/api';
import { useApiMutation } from '../../../hooks/api/useApiQuery';
import { formatOtpCountdown, MAX_OTP_SENDS, resendCooldownSeconds } from '../../../utils/pocOtpResendCooldown';

type PocOtpChannel = 'mobile' | 'email';
type LockoutKind = 'verify' | 'sends' | null;

type ApiCallError = Error & { code?: string; retryAfterSeconds?: number };

interface SendResult {
  sent: boolean;
  loggedOnly: boolean;
  sendCount: number;
  resendAfterSeconds: number;
  expiresAt?: string;
}

interface PocOtpVerificationPanelProps {
  token: string;
  channel: PocOtpChannel;
  /** Raw target — 10-digit phone or email address. Resets the panel when this changes. */
  target: string;
  targetValid: boolean;
  verified: boolean;
  onVerified: () => void;
  sendIcon: React.ReactNode;
  sendLabel: string;
  sentHint: string;
}

function asApiError(e: unknown): ApiCallError | null {
  return e instanceof Error ? (e as ApiCallError) : null;
}

function lockoutHint(channel: PocOtpChannel, kind: LockoutKind, lockoutSec: number): string {
  const contact = channel === 'mobile' ? 'number' : 'email address';
  const countdown = lockoutSec > 0 ? `Try again in ${formatOtpCountdown(lockoutSec)}.` : '';
  if (kind === 'verify') {
    return `Too many incorrect attempts. ${countdown} Or change the ${contact} above to request a new code now.`;
  }
  if (kind === 'sends') {
    return `All codes used for this ${contact}. ${countdown} Or change it above to start over now.`;
  }
  return '';
}

export function PocOtpVerificationPanel({
  token,
  channel,
  target,
  targetValid,
  verified,
  onVerified,
  sendIcon,
  sendLabel,
  sentHint,
}: PocOtpVerificationPanelProps) {
  const [stage, setStage] = useState<'idle' | 'sent'>('idle');
  const [code, setCode] = useState('');
  const [sendCount, setSendCount] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [lockoutKind, setLockoutKind] = useState<LockoutKind>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyLocked, setVerifyLocked] = useState(false);

  const sendPath = channel === 'mobile'
    ? `/institutes/onboarding/${token}/mobile/send`
    : `/institutes/onboarding/${token}/email/send`;
  const verifyPath = channel === 'mobile'
    ? `/institutes/onboarding/${token}/mobile/verify`
    : `/institutes/onboarding/${token}/email/verify`;

  const sendMutation = useApiMutation<SendResult, void>(
    () => api.post(sendPath, channel === 'mobile' ? { phone: target } : { email: target }),
    { errorToast: false },
  );
  const verifyMutation = useApiMutation<{ verified: boolean }, { code: string }>(
    (vars) => api.post(verifyPath, vars),
    { errorToast: false },
  );

  const applyApiError = useCallback((err: ApiCallError) => {
    if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
      setLockoutSec(err.retryAfterSeconds);
    }
    if (err.code === 'TOO_MANY_ATTEMPTS' || err.code === 'VERIFY_LOCKED') {
      setVerifyLocked(true);
      setLockoutKind('verify');
    }
    if (err.code === 'TOO_MANY_SENDS') {
      setSendCount(MAX_OTP_SENDS);
      setLockoutKind('sends');
    }
    if (err.code === 'RESEND_COOLDOWN' && err.retryAfterSeconds) {
      setCooldownSec(err.retryAfterSeconds);
    }
  }, []);

  const resetPanel = useCallback(() => {
    setStage('idle');
    setCode('');
    setSendCount(0);
    setCooldownSec(0);
    setLockoutSec(0);
    setLockoutKind(null);
    setSentNotice(null);
    setSendError(null);
    setVerifyError(null);
    setVerifyLocked(false);
  }, []);

  useEffect(() => {
    resetPanel();
  }, [target, resetPanel]);

  useEffect(() => {
    if (cooldownSec <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (lockoutSec <= 0) return undefined;
    const timer = setInterval(() => {
      setLockoutSec((s) => {
        if (s <= 1) {
          setVerifyLocked(false);
          setSendCount(0);
          setLockoutKind(null);
          setSendError(null);
          setVerifyError(null);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSec]);

  const handleSend = async () => {
    if (!targetValid || sendCount >= MAX_OTP_SENDS || cooldownSec > 0 || lockoutSec > 0) return;
    setSendError(null);
    setVerifyError(null);
    try {
      const data = await sendMutation.mutateAsync();
      const count = data.sendCount ?? sendCount + 1;
      setSendCount(count);
      setStage('sent');
      setCode('');
      setVerifyLocked(false);
      setLockoutKind(null);
      setLockoutSec(0);
      setCooldownSec(data.resendAfterSeconds ?? resendCooldownSeconds(count));
      setSentNotice(data.loggedOnly ? 'Code sent — check server logs in dev' : 'Code sent');
    } catch (e: unknown) {
      const err = asApiError(e);
      const message = err?.message ?? 'Could not send the code';
      setSendError(message);
      if (err) applyApiError(err);
    }
  };

  const handleVerify = async () => {
    if (!/^\d{6}$/.test(code)) return;
    setVerifyError(null);
    try {
      await verifyMutation.mutateAsync({ code });
      onVerified();
    } catch (e: unknown) {
      const err = asApiError(e);
      if (err?.code === 'TOO_MANY_ATTEMPTS') {
        applyApiError(err);
        setVerifyError(lockoutHint(channel, 'verify', err.retryAfterSeconds ?? lockoutSec));
      } else {
        setVerifyError(err?.message ?? 'Incorrect code');
      }
    }
  };

  const isLockoutActive = lockoutSec > 0;
  const resendDisabled = sendMutation.isPending || cooldownSec > 0 || sendCount >= MAX_OTP_SENDS || verifyLocked || isLockoutActive;
  const sendsExhausted = sendCount >= MAX_OTP_SENDS || lockoutKind === 'sends';
  const lockoutMessage = lockoutKind ? lockoutHint(channel, lockoutKind, lockoutSec) : '';

  if (verified) {
    return (
      <div className="rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700">
          <ShieldCheck className="h-4 w-4" />
          {channel === 'mobile' ? 'Phone number verified' : 'Email address verified'}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] px-4 py-3.5">
      {stage === 'idle' ? (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={!targetValid || sendMutation.isPending || sendsExhausted || isLockoutActive}
            className="flex items-center gap-2 text-[13px] font-bold text-[#B85C38] disabled:opacity-50"
          >
            {sendMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : sendIcon}
            {sendLabel}
          </button>
          {sendError && <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{sendError}</p>}
          {(sendsExhausted || isLockoutActive) && lockoutMessage && (
            <p className="text-[11.5px] leading-snug text-[#7A736A]">{lockoutMessage}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {sentNotice && (
            <p className="text-[12px] font-semibold text-emerald-700">{sentNotice}</p>
          )}
          <p className="text-[12px] font-medium text-[#7A736A]">{sentHint}</p>
          <div className="flex items-center gap-2">
            <input
              inputMode="numeric"
              maxLength={6}
              value={code}
              disabled={verifyLocked || isLockoutActive}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                setVerifyError(null);
              }}
              className="h-10 w-28 rounded-lg border border-[#E7E0D4] bg-white px-3 text-[15px] font-semibold tracking-[0.2em] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30"
              placeholder="000000"
            />
            <button
              type="button"
              onClick={() => void handleVerify()}
              disabled={verifyLocked || isLockoutActive || code.length !== 6 || verifyMutation.isPending}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-[#B85C38] px-3.5 text-[13px] font-bold text-white disabled:opacity-50"
            >
              {verifyMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Verify
            </button>
          </div>
          {verifyError && (
            <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{verifyError}</p>
          )}
          {verifyLocked || sendsExhausted || isLockoutActive ? (
            lockoutMessage && (
              <p className="text-[11.5px] leading-snug text-[#7A736A]">{lockoutMessage}</p>
            )
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={resendDisabled}
              className="text-[11.5px] font-semibold text-[#7A736A] underline decoration-dotted underline-offset-2 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
            >
              {cooldownSec > 0
                ? `Resend in ${formatOtpCountdown(cooldownSec)}`
                : 'Resend code'}
            </button>
          )}
          {sendError && <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{sendError}</p>}
        </div>
      )}
    </div>
  );
}
