import { Loader2, ShieldCheck } from 'lucide-react';
import { formatOtpCountdown } from '../../../utils/mobileOtpResendCooldown';
import { funnelCtaInlineClass } from '../../../utils/funnelTheme';

export interface FunnelOtpPanelProps {
  verified: boolean;
  verifiedLabel: string;
  stage: 'idle' | 'sent';
  sendIcon: React.ReactNode;
  sendLabel: string;
  sentHint: string;
  code: string;
  onCodeChange: (code: string) => void;
  onSend: () => void;
  onVerify: () => void;
  sendPending?: boolean;
  verifyPending?: boolean;
  sendDisabled?: boolean;
  verifyDisabled?: boolean;
  resendDisabled?: boolean;
  sendError?: string | null;
  verifyError?: string | null;
  cooldownSec?: number;
  resendHint?: string | null;
  lockoutMessage?: string | null;
  sentNotice?: string | null;
}

/**
 * Shared OTP UI shell for every funnel surface (institute POC, user onboarding).
 * Callers own API wiring and cooldown state.
 */
export function FunnelOtpPanel({
  verified,
  verifiedLabel,
  stage,
  sendIcon,
  sendLabel,
  sentHint,
  code,
  onCodeChange,
  onSend,
  onVerify,
  sendPending = false,
  verifyPending = false,
  sendDisabled = false,
  verifyDisabled = false,
  resendDisabled = false,
  sendError,
  verifyError,
  cooldownSec = 0,
  resendHint,
  lockoutMessage,
  sentNotice,
}: FunnelOtpPanelProps) {
  if (verified) {
    return (
      <div className="rounded-xl border border-[#E7E0D4] bg-[#F9F6EF] px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-700">
          <ShieldCheck className="h-4 w-4" />
          {verifiedLabel}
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
            onClick={onSend}
            disabled={sendDisabled || sendPending}
            className="flex items-center gap-2 text-[13px] font-bold text-[#B85C38] disabled:opacity-50"
          >
            {sendPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : sendIcon}
            {sendLabel}
          </button>
          {sendError && <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{sendError}</p>}
          {lockoutMessage && (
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
              autoComplete="one-time-code"
              aria-label="Verification code"
              value={code}
              disabled={verifyDisabled}
              onChange={(e) => onCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-10 w-28 rounded-lg border border-[#E7E0D4] bg-white px-3 text-[15px] font-semibold tracking-[0.2em] focus:outline-none focus:ring-2 focus:ring-[#B85C38]/30"
              placeholder="000000"
            />
            <button
              type="button"
              onClick={onVerify}
              disabled={verifyDisabled || code.length !== 6 || verifyPending}
              className={funnelCtaInlineClass}
            >
              {verifyPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Verify
            </button>
          </div>
          {verifyError && (
            <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{verifyError}</p>
          )}
          {lockoutMessage ? (
            <p className="text-[11.5px] leading-snug text-[#7A736A]">{lockoutMessage}</p>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={resendDisabled || sendPending}
              className="text-[11.5px] font-semibold text-[#7A736A] underline decoration-dotted underline-offset-2 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
            >
              {cooldownSec > 0 ? `Resend in ${formatOtpCountdown(cooldownSec)}` : 'Resend code'}
            </button>
          )}
          {resendHint && !lockoutMessage && (
            <p className="text-[11px] font-medium text-[#A8A094]">{resendHint}</p>
          )}
          {sendError && <p className="text-[11.5px] font-semibold text-[#BE4D3A]">{sendError}</p>}
        </div>
      )}
    </div>
  );
}
