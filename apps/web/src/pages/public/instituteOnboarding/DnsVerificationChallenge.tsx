import { useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Check, Copy, Loader2, ShieldCheck, ShieldAlert } from 'lucide-react';
import { api } from '../../../utils/api';
import { useApiMutation } from '../../../hooks/api/useApiQuery';

interface DnsDomainStatus {
  domain: string;
  verified: boolean;
  verifiedAt?: string;
}

interface DnsVerificationChallengeProps {
  token: string;
  name?: string;
  txtHost: string;
  dnsToken?: string;
  initialStatus: DnsDomainStatus[];
}

/**
 * G14/GD12: shown in place of the generic "thanks, in review" screen once a
 * submitted request's link had "Require DNS TXT verification" toggled on
 * (post-submit only — there's nothing to challenge before the domain list
 * exists). The server, not this UI, is the actual boundary (approve 400s
 * without every domain verified) — this screen is a convenience so the POC
 * isn't left guessing why approval never comes.
 */
export function DnsVerificationChallenge({ token, name, txtHost, dnsToken, initialStatus }: DnsVerificationChallengeProps) {
  const [status, setStatus] = useState(initialStatus);
  const complete = status.length > 0 && status.every((s) => s.verified);

  const verifyMutation = useApiMutation<{ status: DnsDomainStatus[]; complete: boolean }, void>(
    () => api.post(`/institutes/onboarding/${token}/verify-dns`),
    {
      onSuccess: (data) => {
        setStatus(data.status);
        if (data.complete) {
          toast.success('Every domain is verified — an admin can now approve your request.');
        } else {
          const stillPending = data.status.filter((s) => !s.verified).length;
          toast.info(`${stillPending} domain${stillPending === 1 ? '' : 's'} still waiting on a matching TXT record.`);
        }
      },
    }
  );

  const copyValue = (value: string) => {
    navigator.clipboard.writeText(value).then(
      () => toast.success('Copied'),
      () => toast.error('Could not copy — copy it manually')
    );
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="w-full max-w-lg rounded-2xl border border-[#E7E0D4] bg-[#FFFDF9] p-8 shadow-sm"
      >
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <img src="/branding/ColabHub-Logo.svg" alt="ColabHub" className="h-7 w-7 object-contain" />
          <span className="font-brand text-xl font-bold leading-none tracking-tight text-[#2E2A26]">ColabHub</span>
        </div>

        <div className="text-center mb-6">
          {complete ? (
            <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
          ) : (
            <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-[#BE4D3A]" />
          )}
          <h2 className="font-heading text-lg font-bold text-[#2E2A26]">
            {complete ? 'Domain ownership verified' : 'One more step — prove domain ownership'}
          </h2>
          <p className="mt-1 text-sm text-[#7A736A]">
            {complete
              ? `Thanks — ${name ?? 'your request'} is in review. An admin will approve it soon.`
              : 'This enrollment link requires proving you control the domain(s) below before an admin can approve it. Add a DNS TXT record for each, then verify.'}
          </p>
        </div>

        {!complete && (
          <div className="space-y-3 mb-5">
            {status.map((s) => (
              <div key={s.domain} className="rounded-xl border border-[#E7E0D4] bg-white p-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono text-sm font-semibold text-[#2E2A26]">{s.domain}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                      s.verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {s.verified && <Check className="h-3 w-3" />}
                    {s.verified ? 'verified' : 'pending'}
                  </span>
                </div>
                {!s.verified && (
                  <div className="space-y-1.5 text-xs text-[#7A736A]">
                    <FieldRow label="Type" value="TXT" />
                    <FieldRow label="Host" value={`${txtHost}.${s.domain}`} onCopy={copyValue} />
                    <FieldRow label="Value" value={dnsToken ?? ''} onCopy={copyValue} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {!complete && (
          <button
            type="button"
            onClick={() => verifyMutation.mutate()}
            disabled={verifyMutation.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2E2A26] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#3D3833] disabled:opacity-60"
          >
            {verifyMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify now
          </button>
        )}
        {!complete && (
          <p className="mt-2 text-center text-xs text-[#7A736A]">
            DNS changes can take a few minutes to propagate — it's fine to check back later.
          </p>
        )}
      </motion.div>
    </div>
  );
}

function FieldRow({ label, value, onCopy }: { label: string; value: string; onCopy?: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 shrink-0 font-semibold">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-[#FAF7F2] px-1.5 py-0.5 font-mono">{value}</code>
      {onCopy && (
        <button type="button" onClick={() => onCopy(value)} className="shrink-0 text-[#2E2A26] hover:text-[#BE4D3A]">
          <Copy className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
