import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../utils/api';
import { useApiMutation, useApiQuery } from '../../hooks/api/useApiQuery';
import { Button } from '../../components/ui/Button';
import { cn } from '../../lib/utils';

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
  dnsVerificationDeadline?: string;
  cancelAtCycleEnd?: boolean;
}

function formatDeadline(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * MD15 — post-payment DNS verification as a real dashboard page (was
 * `InstituteFrozenDnsModal`, a `fixed inset-0 z-[100]` overlay — the pattern that
 * caused the M3.2 Sign-Out bug). Rendered inside AppLayout's framed canvas while
 * `accessState === 'frozen-pending-dns'`; the Sidebar shows this as its only nav
 * item. On completion the portal reloads and the full institute-admin nav appears.
 *
 * The server-side `accessState` gate (middleware/auth.ts) is the real boundary —
 * `/institutes/me/dns-status` + `/institutes/me/verify-dns` are its two exempt routes.
 */
export function VerifyDomainPage() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<'idle' | 'not-found'>('idle');

  const statusQuery = useApiQuery<DnsStatusResponse>(
    ['institute-verify-domain-status'],
    () => api.get('/institutes/me/dns-status'),
  );

  const verifyMutation = useApiMutation<
    { status: DnsDomainStatus[]; complete: boolean; accessState: string },
    void
  >(
    () => api.post('/institutes/me/verify-dns'),
    {
      onSuccess: async (data) => {
        await statusQuery.refetch();
        if (data.complete) {
          toast.success('Domain verified — opening your portal…');
          setTimeout(() => window.location.reload(), 900);
        } else {
          setCheckResult('not-found');
        }
      },
    },
  );

  const copyText = (value: string, key: string, label = 'Copied') => {
    navigator.clipboard.writeText(value).then(
      () => {
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 1500);
        toast.success(label);
      },
      () => toast.error('Could not copy — select the text manually'),
    );
  };

  const data = statusQuery.data;
  const pendingCount = data?.dnsVerificationStatus.filter((s) => !s.verified).length ?? 0;
  const verifiedCount = data?.dnsVerificationStatus.filter((s) => s.verified).length ?? 0;
  const deadlineLabel = formatDeadline(data?.dnsVerificationDeadline ?? data?.nextBillingDate);

  // Already verified (e.g. an active institute-admin who typed the URL) — nothing to do here.
  if (data && data.complete && data.accessState !== 'frozen-pending-dns') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-success/40 bg-success/15 text-success">
          <CheckCircle2 className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="font-heading text-xl font-bold tracking-tight text-text">Domain already verified</h1>
        <p className="text-sm text-textSecondary">Your institute is fully set up — no DNS action is needed.</p>
        <Button asChild variant="primary" size="lg" className="mt-1">
          <Link to="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl py-4 sm:py-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-[0_24px_60px_-40px_rgba(0,0,0,0.3)]"
      >
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          {/* Left rail — context, progress, primary action */}
          <aside className="flex shrink-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
            <div className="px-6 pb-4 pt-6 sm:px-7">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Domain setup</p>
              <h1 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text [text-wrap:balance]">
                Verify domain ownership
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-textSecondary [text-wrap:pretty]">
                You&apos;re one step from your portal. Add the TXT record on the right, then run a verification check.
              </p>
              <SetupProgress verifiedCount={verifiedCount} total={data?.dnsVerificationStatus.length ?? 0} />
            </div>

            <div className="flex min-h-0 flex-1 flex-col px-6 pb-5 sm:px-7">
              {deadlineLabel && pendingCount > 0 && (
                <div className="mb-4 flex gap-2.5 rounded-lg border border-warning/25 bg-warning/10 px-3.5 py-2.5">
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                  <p className="text-xs leading-relaxed text-text">
                    <span className="font-medium">Verify by {deadlineLabel}.</span>{' '}
                    <span className="text-textSecondary">Finish DNS within your first paid month to keep access and renewal.</span>
                  </p>
                </div>
              )}

              <div className="mt-auto space-y-2 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="h-11 w-full gap-2 text-sm font-semibold"
                  onClick={() => {
                    setCheckResult('idle');
                    verifyMutation.mutate();
                  }}
                  disabled={verifyMutation.isPending || statusQuery.isLoading || !data}
                >
                  {verifyMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {pendingCount === 0 && !!data ? 'Unlock portal' : 'Check verification'}
                </Button>

                {checkResult === 'not-found' && (
                  <p className="rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-center text-[11px] leading-snug text-text">
                    Record not found yet — double-check host and value, wait a few minutes, then try again.
                  </p>
                )}

                {verifyMutation.isError && (
                  <p className="rounded-md border border-error/30 bg-error/5 px-3 py-2 text-center text-[11px] leading-snug text-text">
                    Verification check failed — check your connection and try again in a moment.
                  </p>
                )}

                <p className="pt-0.5 text-center text-[11px] leading-snug text-textSecondary">
                  DNS can take a few minutes to propagate.{' '}
                  <a
                    href="/cancellation"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-2 hover:underline"
                  >
                    Cancellation policy
                  </a>
                </p>
              </div>
            </div>
          </aside>

          {/* Right panel — domain records */}
          <section className="flex min-h-0 min-w-0 flex-col bg-background/40">
            <div className="shrink-0 border-b border-border px-6 py-4 sm:px-7">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-textSecondary">DNS records</p>
              {pendingCount > 0 ? (
                <p className="mt-1 text-sm font-medium text-text">
                  {pendingCount === 1 ? '1 domain remaining' : `${pendingCount} domains remaining`}
                </p>
              ) : data ? (
                <p className="mt-1 text-sm font-medium text-success">All domains verified</p>
              ) : (
                <p className="mt-1 text-sm font-medium text-textSecondary">&nbsp;</p>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 sm:px-7 sm:py-5">
              {statusQuery.isLoading ? (
                <div className="flex flex-col items-center justify-center gap-3 py-16">
                  <Loader2 className="h-6 w-6 animate-spin text-textSecondary" />
                  <p className="text-sm text-textSecondary">Loading your domains…</p>
                </div>
              ) : !data ? (
                <div className="rounded-lg border border-error/30 bg-error/5 px-4 py-6 text-center">
                  <p className="text-sm font-medium text-text">Could not load domain status</p>
                  <p className="mt-1 text-xs text-textSecondary">Refresh the page and try again.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.dnsVerificationStatus.map((domainStatus) => (
                    <DomainCard
                      key={domainStatus.domain}
                      domainStatus={domainStatus}
                      txtHost={data.dnsVerificationTxtHost}
                      token={data.dnsVerificationToken}
                      copiedKey={copiedKey}
                      onCopy={copyText}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </motion.div>
    </div>
  );
}

function SetupProgress({ verifiedCount, total }: { verifiedCount: number; total: number }) {
  const dnsComplete = total > 0 && verifiedCount >= total;

  const steps = useMemo(
    () => [
      {
        key: 'payment',
        title: 'Payment',
        detail: 'Complete',
        state: 'done' as const,
      },
      {
        key: 'dns',
        title: 'DNS verification',
        detail: dnsComplete ? 'Verified' : 'Pending — add the TXT record',
        state: dnsComplete ? ('done' as const) : ('current' as const),
      },
      {
        key: 'portal',
        title: 'Portal access',
        detail: dnsComplete ? 'Ready to unlock' : 'Unlocks after DNS',
        state: dnsComplete ? ('current' as const) : ('upcoming' as const),
      },
    ],
    [dnsComplete],
  );

  return (
    <ol className="mt-5 space-y-0" aria-label="Setup progress">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li key={step.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <StepIcon state={step.state} stepNumber={index + 1} />
              {!isLast && (
                <span
                  className={cn(
                    'my-1 w-px flex-1 min-h-[18px]',
                    step.state === 'done' ? 'bg-success/35' : 'bg-border',
                  )}
                  aria-hidden
                />
              )}
            </div>
            <div className={cn('min-w-0 pb-3.5', isLast && 'pb-0')}>
              <p
                className={cn(
                  'text-sm font-medium leading-tight',
                  step.state === 'upcoming' ? 'text-textSecondary' : 'text-text',
                )}
              >
                {step.title}
              </p>
              <p
                className={cn(
                  'mt-0.5 text-xs leading-snug',
                  step.state === 'current' && 'text-primary',
                  step.state === 'done' && 'text-success',
                  step.state === 'upcoming' && 'text-textSecondary',
                )}
              >
                {step.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StepIcon({ state, stepNumber }: { state: 'done' | 'current' | 'upcoming'; stepNumber: number }) {
  if (state === 'done') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-success/40 bg-success/15 text-success">
        <Check className="h-3.5 w-3.5" aria-hidden />
      </span>
    );
  }
  if (state === 'current') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary/10 text-primary">
        <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-background text-textSecondary">
      {stepNumber === 3 ? <Lock className="h-3 w-3" aria-hidden /> : <span className="text-[11px] font-semibold">{stepNumber}</span>}
    </span>
  );
}

function DomainCard({
  domainStatus,
  txtHost,
  token,
  copiedKey,
  onCopy,
}: {
  domainStatus: DnsDomainStatus;
  txtHost: string;
  token?: string;
  copiedKey: string | null;
  onCopy: (value: string, key: string, label?: string) => void;
}) {
  const host = `${txtHost}.${domainStatus.domain}`;
  const value = token ?? '';
  const recordBlock = `Type: TXT\nHost: ${host}\nValue: ${value}`;

  if (domainStatus.verified) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-success/30 bg-success/5 px-4 py-3.5">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
        <div className="min-w-0">
          <p className="truncate font-mono text-sm font-semibold text-text">{domainStatus.domain}</p>
          <p className="text-xs text-success">Verified</p>
        </div>
      </div>
    );
  }

  return (
    <article className="rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Globe className="h-4 w-4 shrink-0 text-textSecondary" aria-hidden />
          <span className="truncate font-mono text-sm font-semibold text-text">{domainStatus.domain}</span>
        </div>
        <span className="shrink-0 rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-warning">
          Pending
        </span>
      </div>

      <div className="space-y-3 px-4 py-4">
        <DnsField label="Type" value="TXT" mono />
        <DnsField
          label="Host"
          value={host}
          copyKey={`host-${domainStatus.domain}`}
          copiedKey={copiedKey}
          onCopy={onCopy}
        />
        <DnsField
          label="Value"
          value={value}
          copyKey={`value-${domainStatus.domain}`}
          copiedKey={copiedKey}
          onCopy={onCopy}
          breakAll
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full gap-2 text-xs"
          onClick={() => onCopy(recordBlock, `all-${domainStatus.domain}`, 'Record copied for your IT team')}
        >
          {copiedKey === `all-${domainStatus.domain}` ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          Copy full record for IT
        </Button>
      </div>
    </article>
  );
}

function DnsField({
  label,
  value,
  mono = false,
  copyKey,
  copiedKey,
  onCopy,
  breakAll = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copyKey?: string;
  copiedKey?: string | null;
  onCopy?: (value: string, key: string, label?: string) => void;
  breakAll?: boolean;
}) {
  const canCopy = copyKey && onCopy;

  return (
    <div className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-2 sm:grid-cols-[5rem_1fr_auto]">
      <span className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-textSecondary">{label}</span>
      <code
        className={cn(
          'block rounded-md border border-border bg-background px-2.5 py-2 text-xs text-text',
          mono && 'font-mono',
          breakAll ? 'break-all' : 'truncate',
        )}
      >
        {value}
      </code>
      {canCopy ? (
        <button
          type="button"
          onClick={() => onCopy(value, copyKey)}
          className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-textSecondary transition-colors hover:border-primary/30 hover:text-primary"
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          {copiedKey === copyKey ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      ) : (
        <span className="w-8" aria-hidden />
      )}
    </div>
  );
}
