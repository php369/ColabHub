import { useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { Check, Copy, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiMutation, useApiQuery } from '../../hooks/api/useApiQuery';

interface DnsDomainStatus {
  domain: string;
  verified: boolean;
  verifiedAt?: string;
}

interface DnsStatusResponse {
  name: string;
  accessState: string;
  dnsVerificationTxtHost: string;
  dnsVerificationToken?: string;
  dnsVerificationStatus: DnsDomainStatus[];
  complete: boolean;
  nextBillingDate?: string;
  cancelAtCycleEnd?: boolean;
}

/**
 * M2/MD2: the frozen-pending-dns state machine's UI enforcement — a non-dismissable modal shown
 * on every login while `user.accessState === 'frozen-pending-dns'` (M1's original design note:
 * frontend gating is presentation only, the server-side gate in middleware/auth.ts is the real
 * boundary, exempted narrowly for exactly the two routes this modal calls). The dashboard behind
 * it stays mounted (AppLayout renders this as an overlay, not a replacement) — "visually present
 * but inert" per the plan, not hidden.
 */
export function InstituteFrozenDnsModal({ isOpen }: { isOpen: boolean }) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const statusQuery = useApiQuery<DnsStatusResponse>(
    ['institute-frozen-dns-status'],
    () => api.get('/institutes/me/dns-status'),
    { enabled: isOpen }
  );

  const verifyMutation = useApiMutation<{ status: DnsDomainStatus[]; complete: boolean; accessState: string }, void>(
    () => api.post('/institutes/me/verify-dns'),
    {
      onSuccess: (data) => {
        if (data.complete) {
          toast.success("Domain ownership verified — you're all set. Reloading…");
          setTimeout(() => window.location.reload(), 900);
        } else {
          const stillPending = data.status.filter((s) => !s.verified).length;
          toast.info(`${stillPending} domain${stillPending === 1 ? '' : 's'} still waiting on a matching TXT record.`);
        }
      },
    }
  );

  if (!isOpen) return null;

  const copyValue = (value: string, field: string) => {
    navigator.clipboard.writeText(value).then(
      () => { setCopiedField(field); setTimeout(() => setCopiedField(null), 1500); toast.success('Copied'); },
      () => toast.error('Could not copy — copy it manually')
    );
  };

  const data = statusQuery.data;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="w-full max-w-lg rounded-2xl border border-border bg-surface p-7 shadow-2xl"
      >
        <div className="mb-5 text-center">
          <ShieldAlert className="mx-auto mb-3 h-9 w-9 text-warning" />
          <h2 className="font-heading text-lg font-bold text-text">One step left — prove domain ownership</h2>
          <p className="mt-1 text-sm text-textSecondary">
            Payment for this first billing cycle is complete and is not refundable, even if DNS is
            never verified. Add a DNS TXT record for each domain below, then verify — the portal
            unlocks when you do. If verification is not finished by the end of this paid cycle, the
            subscription does not renew and ends then.
          </p>
        </div>

        {statusQuery.isLoading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-textSecondary" /></div>
        ) : !data ? (
          <p className="text-center text-sm text-error">Couldn't load your domain status — try refreshing.</p>
        ) : (
          <div className="space-y-3">
            {data.dnsVerificationStatus.map((s) => (
              <div key={s.domain} className="rounded-xl border border-border bg-background p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-text">{s.domain}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${s.verified ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'}`}>
                    {s.verified && <Check className="h-3 w-3" />}
                    {s.verified ? 'verified' : 'pending'}
                  </span>
                </div>
                {!s.verified && (
                  <div className="space-y-1.5 text-xs text-textSecondary">
                    <div className="flex items-center gap-2"><span className="w-10 shrink-0 font-semibold">Type</span><code className="min-w-0 flex-1 truncate rounded bg-surface px-1.5 py-0.5 font-mono">TXT</code></div>
                    <div className="flex items-center gap-2">
                      <span className="w-10 shrink-0 font-semibold">Host</span>
                      <code className="min-w-0 flex-1 truncate rounded bg-surface px-1.5 py-0.5 font-mono">{data.dnsVerificationTxtHost}.{s.domain}</code>
                      <button type="button" onClick={() => copyValue(`${data.dnsVerificationTxtHost}.${s.domain}`, `host-${s.domain}`)} className="shrink-0 text-text hover:text-primary">
                        {copiedField === `host-${s.domain}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-10 shrink-0 font-semibold">Value</span>
                      <code className="min-w-0 flex-1 truncate rounded bg-surface px-1.5 py-0.5 font-mono">{data.dnsVerificationToken}</code>
                      <button type="button" onClick={() => copyValue(data.dnsVerificationToken ?? '', `value-${s.domain}`)} className="shrink-0 text-text hover:text-primary">
                        {copiedField === `value-${s.domain}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            <button
              type="button"
              onClick={() => verifyMutation.mutate()}
              disabled={verifyMutation.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {verifyMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Verify now
            </button>
            <p className="text-center text-xs text-textSecondary">
              DNS changes can take a few minutes to propagate — it&apos;s fine to check back later.
              {data.nextBillingDate ? ` Verify before ${new Date(data.nextBillingDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} so the subscription can continue.` : ''}
            </p>
          </div>
        )}
      </motion.div>
    </div>
  );
}
