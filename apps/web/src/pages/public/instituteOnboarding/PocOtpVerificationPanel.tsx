import { useCallback, useEffect, useState } from 'react';

import { api } from '../../../utils/api';

import { useApiMutation } from '../../../hooks/api/useApiQuery';

import { formatOtpCountdown, MAX_OTP_SENDS, resendCooldownSeconds } from '../../../utils/pocOtpResendCooldown';

import { FunnelOtpPanel } from '../../../components/modals/onboarding/FunnelOtpPanel';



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

  const showLockout =

    (stage === 'idle' && (sendsExhausted || isLockoutActive) && !!lockoutMessage) ||

    (stage === 'sent' && (verifyLocked || sendsExhausted || isLockoutActive) && !!lockoutMessage);



  return (

    <FunnelOtpPanel

      verified={verified}

      verifiedLabel={channel === 'mobile' ? 'Phone number verified' : 'Email address verified'}

      stage={stage}

      sendIcon={sendIcon}

      sendLabel={sendLabel}

      sentHint={sentHint}

      code={code}

      onCodeChange={setCode}

      onSend={() => void handleSend()}

      onVerify={() => void handleVerify()}

      sendPending={sendMutation.isPending}

      verifyPending={verifyMutation.isPending}

      sendDisabled={!targetValid || sendsExhausted || isLockoutActive}

      verifyDisabled={verifyLocked || isLockoutActive}

      resendDisabled={resendDisabled}

      sendError={sendError}

      verifyError={verifyError}

      cooldownSec={cooldownSec}

      lockoutMessage={showLockout ? lockoutMessage : null}

      sentNotice={sentNotice}

    />

  );

}


