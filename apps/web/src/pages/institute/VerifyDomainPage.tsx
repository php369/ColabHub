import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { VerifyDomainPageSkeleton } from '../admin/AdminPageSkeletons';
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

function SectionIntro({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text [text-wrap:pretty]">
        {title}
      </h2>
      {sub && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-textSecondary">{sub}</p>}
    </div>
  );
}

/**
 * MD15/MD16 — post-payment DNS verification as a real institute-admin dashboard
 * page (was `InstituteFrozenDnsModal`, a `fixed inset-0 z-[100]` overlay — the
 * pattern that caused the M3.2 Sign-Out bug). Rendered inside AppLayout's framed
 * canvas while `accessState === 'frozen-pending-dns'`; the Sidebar shows this as
 * its only nav item. It uses the same shell as every other dashboard page
 * (`PageRoot` + sticky `PageHeader` + `AdminPageBody` rail, hairline sections) —
 * no page-level card wrapper, since the app canvas is already the card. On
 * completion the portal reloads and the full institute-admin nav appears.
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

  const runCheck = () => {
    setCheckResult('idle');
    verifyMutation.mutate();
  };

  const data = statusQuery.data;
  const totalDomains = data?.dnsVerificationStatus.length ?? 0;
  const pendingCount = data?.dnsVerificationStatus.filter((s) => !s.verified).length ?? 0;
  const verifiedCount = data?.dnsVerificationStatus.filter((s) => s.verified).length ?? 0;
  const allVerified = !!data && totalDomains > 0 && pendingCount === 0;
  const deadlineLabel = formatDeadline(data?.dnsVerificationDeadline ?? data?.nextBillingDate);
  const checking = verifyMutation.isPending;
  const actionDisabled = checking || statusQuery.isLoading || !data;
  const actionLabel = allVerified ? 'Unlock portal' : 'Run verification check';

  const pageHeader = (
    <PageHeader
      title="Domain verification"
      description="Confirm you control your institute's email domains. The rest of the portal stays locked until every record checks out."
      icon={<ShieldCheck className="h-6 w-6" />}
      iconVariant="bare"
      mobileAction={
        <Button
          onClick={runCheck}
          disabled={actionDisabled}
          size="icon"
          className="h-10 w-10"
          aria-label={actionLabel}
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
        </Button>
      }
      actions={
        <Button
          onClick={runCheck}
          disabled={actionDisabled}
          size="md"
          className="hidden gap-2 md:flex"
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {actionLabel}
        </Button>
      }
    />
  );

  // Already verified (e.g. an active institute-admin who typed the URL) — nothing to do here.
  if (data && data.complete && data.accessState !== 'frozen-pending-dns') {
    return (
      <PageRoot>
        {pageHeader}
        <PageEmptyRegion variant="belowHeader" className="flex-1">
          <EmptyState
            variant="empty"
            theme="emerald"
            icon={CheckCircle2}
            title="Domain already verified"
            description="Your institute is fully set up — no DNS action is needed."
            action={
              <Button asChild variant="primary" className="mt-1">
                <Link to="/dashboard">Go to dashboard</Link>
              </Button>
            }
          />
        </PageEmptyRegion>
      </PageRoot>
    );
  }

  if (statusQuery.isLoading && !data) {
    return (
      <PageRoot>
        {pageHeader}
        <VerifyDomainPageSkeleton />
      </PageRoot>
    );
  }

  return (
    <PageRoot>
      {pageHeader}

      <AdminPageBody fill className="space-y-10">
        {/* Frozen-state context */}
        {data && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm leading-relaxed text-text">
            <span className="font-medium">Portal locked.</span>{' '}
            <span className="text-textSecondary">
              {data.name ? (
                <>
                  <span className="font-medium text-text">{data.name}</span> is paid and active, but
                  the full workspace opens only after domain verification completes.
                </>
              ) : (
                <>Your subscription is active, but the full workspace opens only after domain verification completes.</>
              )}
            </span>
          </div>
        )}

        {/* Setup progress */}
        <section>
          <SectionIntro
            eyebrow="Progress"
            title="Three steps to go live"
            sub="Payment is done. Add the TXT records, run a check, and your admin workspace unlocks."
          />
          <SurfaceCard static className="mt-5">
            <SetupProgress verifiedCount={verifiedCount} total={totalDomains} />
          </SurfaceCard>
        </section>

        {/* Deadline */}
        {deadlineLabel && pendingCount > 0 && (
          <div className="flex gap-3 rounded-lg border border-warning/25 bg-warning/10 px-4 py-3">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
            <p className="text-sm leading-relaxed text-text">
              <span className="font-medium">Complete verification by {deadlineLabel}.</span>{' '}
              <span className="text-textSecondary">
                Finish DNS within your first paid month to keep portal access and renewal on schedule.
              </span>
            </p>
          </div>
        )}

        {/* Check feedback */}
        {checkResult === 'not-found' && (
          <div className="rounded-lg border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-text">
            We could not find a matching TXT record yet. Double-check the host and value, wait a few
            minutes for propagation, then run the check again.
          </div>
        )}
        {verifyMutation.isError && (
          <div className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm leading-relaxed text-text">
            Verification check failed — check your connection and try again in a moment.
          </div>
        )}

        {/* DNS records */}
        <section className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SectionIntro
              eyebrow="DNS records"
              title="Add a TXT record for each domain"
              sub="Share the host and value with whoever manages your DNS. Changes usually propagate within a few minutes."
            />
            {data && totalDomains > 0 && (
              <Badge variant="secondary" size="sm" className="tabular-nums">
                {verifiedCount} of {totalDomains} verified
              </Badge>
            )}
          </div>

          <div className="mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface">
            <div className="px-5 py-5 sm:px-6">
              {!data ? (
                <EmptyState
                  variant="error"
                  title="Could not load domain status"
                  description="Refresh the page and try again."
                  size="sm"
                  action={
                    <Button variant="outline" size="sm" onClick={() => statusQuery.refetch()}>
                      Retry
                    </Button>
                  }
                />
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

            <div className="mt-auto flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs leading-snug text-textSecondary">
                DNS updates can take up to an hour to appear worldwide.{' '}
                <a
                  href="/cancellation"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline-offset-2 hover:underline"
                >
                  Cancellation policy
                </a>
              </p>
              <Button
                onClick={runCheck}
                disabled={actionDisabled}
                size="md"
                className="w-full gap-2 sm:w-auto"
              >
                {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {actionLabel}
              </Button>
            </div>
          </div>
        </section>
      </AdminPageBody>
    </PageRoot>
  );
}

function SetupProgress({ verifiedCount, total }: { verifiedCount: number; total: number }) {
  const dnsComplete = total > 0 && verifiedCount >= total;

  const steps = useMemo(
    () => [
      { key: 'payment', title: 'Payment', detail: 'Complete', state: 'done' as const },
      {
        key: 'dns',
        title: 'Domain check',
        detail: dnsComplete ? 'Verified' : 'In progress',
        state: dnsComplete ? ('done' as const) : ('current' as const),
      },
      {
        key: 'portal',
        title: 'Full portal',
        detail: dnsComplete ? 'Ready to unlock' : 'Unlocks after DNS',
        state: dnsComplete ? ('current' as const) : ('upcoming' as const),
      },
    ],
    [dnsComplete],
  );

  return (
    <ol className="flex items-start" aria-label="Setup progress">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li key={step.key} className="flex flex-1 flex-col items-center gap-2 text-center">
            <div className="flex w-full items-center">
              <span
                className={cn(
                  'h-px flex-1',
                  index === 0 ? 'invisible' : step.state === 'done' ? 'bg-success/40' : 'bg-border',
                )}
                aria-hidden
              />
              <StepIcon state={step.state} stepNumber={index + 1} />
              <span
                className={cn(
                  'h-px flex-1',
                  isLast ? 'invisible' : step.state === 'done' ? 'bg-success/40' : 'bg-border',
                )}
                aria-hidden
              />
            </div>
            <div className="min-w-0 px-1">
              <p
                className={cn(
                  'text-xs font-medium leading-tight sm:text-sm',
                  step.state === 'upcoming' ? 'text-textSecondary' : 'text-text',
                )}
              >
                {step.title}
              </p>
              <p
                className={cn(
                  'mt-0.5 text-[11px] leading-snug sm:text-xs',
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
      {stepNumber === 3 ? (
        <Lock className="h-3 w-3" aria-hidden />
      ) : (
        <span className="text-[11px] font-semibold">{stepNumber}</span>
      )}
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
      <SurfaceCard static className="flex items-center gap-3 border-success/30 bg-success/5 p-4">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm font-semibold text-text">{domainStatus.domain}</p>
          <p className="text-xs text-success">Verified</p>
        </div>
        <Badge variant="success" size="sm">
          Verified
        </Badge>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard static className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Globe className="h-4 w-4 shrink-0 text-textSecondary" aria-hidden />
          <span className="truncate font-mono text-sm font-semibold text-text">{domainStatus.domain}</span>
        </div>
        <Badge variant="warning" size="sm">
          Pending
        </Badge>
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
    </SurfaceCard>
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
          'block rounded-md border border-border bg-surface px-2.5 py-2 text-xs text-text',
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
