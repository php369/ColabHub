import { useState, type ReactNode } from 'react';
import { Building2, Copy, Check, X, Loader2, Info, Trash2, Search, ShieldCheck, IndianRupee, Mail, Download, Power } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Switch } from '../../components/ui/switch';
import { EmptyState } from '../../components/ui/EmptyState';
import { DashedEmptyRegion } from '../../components/ui/DashedEmptyRegion';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { Skeleton } from '../../components/ui/skeleton';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Textarea';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';

interface IdFormat { mask: string; pattern: string; example: string }
interface CountRange { min: number; max: number }

interface InstituteRow {
  _id: string;
  name: string;
  shortName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'suspended';
  emailDomains: string[];
  website?: string;
  timezone: string;
  expectedStudentCount?: CountRange;
  expectedFacultyCount?: CountRange;
  seatLimit?: number;
  pointOfContact?: { name: string; email: string; phone?: string };
  studentIdFormat?: IdFormat;
  facultyIdFormat?: IdFormat;
  mobileCountryCode?: string;
  enrollmentToken?: string;
  expectedContactEmail?: string;
  submittedAt?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  requireDnsVerification: boolean;
  dnsVerifiedAt?: string;
  dnsVerifications?: { domain: string; verifiedAt: string }[];
  requestedTier?: 'standard' | 'institution';
  plan?: 'standard' | 'institution';
  accessState?: 'frozen-pending-dns' | 'active' | 'overdue' | 'suspended-non-payment' | 'cancelled';
  billingStatus?: string;
  adminSetPrice?: number;
  dataPurgedAt?: string;
  dataRetentionEndsAt?: string;
  billingDeskEndsAt?: string;
  resumeRequestedAt?: string;
  exportRequestedAt?: string;
  exportGrantExpiresAt?: string;
  firstActivatedAt?: string;
  pendingReplacement?: {
    kind: 'plan-change';
    direction: 'upgrade' | 'downgrade';
    targetPlan: 'standard' | 'institution';
    effectiveMode: 'immediate' | 'cycle-end';
    targetPricePaise?: number;
    targetSeatLimit?: number;
    note?: string;
    requestedAt?: string;
    approvedAt?: string;
  };
}

type OpsStage =
  | 'awaiting-submission'
  | 'awaiting-price'
  | 'awaiting-payment'
  | 'awaiting-dns'
  | 'active'
  | 'overdue'
  | 'locked'
  | 'purged'
  | 'rejected';

const STAGE_ORDER: OpsStage[] = [
  'awaiting-price', 'awaiting-payment', 'awaiting-dns', 'overdue', 'locked',
  'awaiting-submission', 'active', 'purged', 'rejected',
];

const STAGE_LABEL: Record<OpsStage, string> = {
  'awaiting-submission': 'Awaiting submission',
  'awaiting-price': 'Awaiting price',
  'awaiting-payment': 'Awaiting payment',
  'awaiting-dns': 'Awaiting DNS',
  active: 'Active',
  overdue: 'Overdue',
  locked: 'Locked',
  purged: 'Purged',
  rejected: 'Rejected',
};

function dnsStatusFor(inst: InstituteRow): 'not-required' | 'pending' | 'verified' {
  if (!inst.requireDnsVerification) return 'not-required';
  const verifiedDomains = new Set((inst.dnsVerifications ?? []).map((v) => v.domain));
  const allVerified = inst.emailDomains.length > 0 && inst.emailDomains.every((d) => verifiedDomains.has(d));
  return allVerified ? 'verified' : 'pending';
}

function opsStage(inst: InstituteRow): OpsStage {
  if (inst.status === 'rejected') return 'rejected';
  if (inst.dataPurgedAt) return 'purged';
  if (inst.accessState === 'overdue') return 'overdue';
  if (inst.accessState === 'suspended-non-payment' || inst.accessState === 'cancelled') return 'locked';
  if (inst.accessState === 'frozen-pending-dns') return 'awaiting-dns';
  if (inst.accessState === 'active') return 'active';
  if (!inst.submittedAt) return 'awaiting-submission';
  if (inst.requestedTier === 'institution' && !inst.adminSetPrice) return 'awaiting-price';
  if (inst.status === 'active' || inst.status === 'approved') return 'active';
  return 'awaiting-payment';
}

function formatPaise(paise?: number): string | undefined {
  if (!paise) return undefined;
  return `₹${(paise / 100).toLocaleString('en-IN')}/month`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function canResumeUntilPurge(inst: InstituteRow): boolean {
  return !inst.dataPurgedAt && (inst.accessState === 'suspended-non-payment' || inst.accessState === 'cancelled');
}

function canBypassDns(inst: InstituteRow): boolean {
  if (inst.firstActivatedAt) return false;
  const stage = opsStage(inst);
  return stage === 'awaiting-dns' || (inst.requireDnsVerification && stage !== 'active' && stage !== 'overdue' && stage !== 'purged' && stage !== 'rejected');
}

function copyLink(link: string) {
  navigator.clipboard.writeText(link).then(
    () => toast.success('Link copied'),
    () => toast.error('Could not copy — copy it manually')
  );
}

export function InstituteEnrolmentsPage() {
  const institutesQuery = useApiQuery<{ institutes: InstituteRow[] }>(
    queryKeys.admin.institutes(),
    () => api.get('/institutes/admin')
  );
  const institutes = institutesQuery.data?.institutes ?? [];

  const [rejectTarget, setRejectTarget] = useState<InstituteRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approveTarget, setApproveTarget] = useState<InstituteRow | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<InstituteRow | null>(null);
  const [mobileCountryCodeDraft, setMobileCountryCodeDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InstituteRow | null>(null);
  const [priceTarget, setPriceTarget] = useState<InstituteRow | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [pcTarget, setPcTarget] = useState<InstituteRow | null>(null);
  const [pcPrice, setPcPrice] = useState('');
  const [pcSeats, setPcSeats] = useState('');
  const [search, setSearch] = useState('');

  const visible = search.trim()
    ? institutes.filter((inst) => {
        const q = search.trim().toLowerCase();
        return inst.name.toLowerCase().includes(q)
          || inst.shortName?.toLowerCase().includes(q)
          || inst.emailDomains.some((d) => d.toLowerCase().includes(q));
      })
    : institutes;

  const inbox = visible.filter((i) => i.resumeRequestedAt || i.exportRequestedAt);
  // MD20: live institutes that have asked to upgrade to Institution and are awaiting a price.
  const upgradeRequests = visible.filter(
    (i) => i.pendingReplacement?.kind === 'plan-change'
      && i.pendingReplacement.direction === 'upgrade'
      && !i.pendingReplacement.approvedAt,
  );
  const byStage = new Map<OpsStage, InstituteRow[]>();
  for (const inst of visible) {
    const stage = opsStage(inst);
    byStage.set(stage, [...(byStage.get(stage) ?? []), inst]);
  }

  const approveMutation = useApiMutation<{ institute: InstituteRow }, string>(
    (id) => api.post(`/institutes/admin/${id}/approve`),
    { successMessage: 'Institute approved — it can now sign in', invalidates: [queryKeys.admin.institutes()] }
  );
  const setPriceMutation = useApiMutation<{ institute: InstituteRow }, { id: string; adminSetPriceRupees: number }>(
    ({ id, adminSetPriceRupees }) => api.post(`/institutes/admin/${id}/set-price-and-approve`, { adminSetPriceRupees }),
    {
      successMessage: 'Priced — a payment link has been emailed to the point of contact',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: () => { setPriceTarget(null); setPriceDraft(''); },
    }
  );
  const approvePlanChangeMutation = useApiMutation<unknown, { id: string; adminSetPriceRupees: number; seatLimit?: number }>(
    ({ id, adminSetPriceRupees, seatLimit }) => api.post(`/institutes/admin/${id}/approve-plan-change`, { adminSetPriceRupees, seatLimit }),
    {
      successMessage: 'Priced — the institute-admin can now authorize the upgrade from their Billing page',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: () => { setPcTarget(null); setPcPrice(''); setPcSeats(''); },
    }
  );
  const setMobileCountryCodeMutation = useApiMutation<{ institute: InstituteRow }, { id: string; mobileCountryCode: string }>(
    ({ id, mobileCountryCode }) => api.patch(`/institutes/admin/${id}/mobile-country-code`, { mobileCountryCode }),
    {
      successMessage: 'SMS OTP country code saved',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: (data) => setDetailsTarget(data.institute),
    }
  );
  const rejectMutation = useApiMutation<{ institute: InstituteRow }, { id: string; reason: string }>(
    ({ id, reason }) => api.post(`/institutes/admin/${id}/reject`, { reason }),
    {
      successMessage: 'Institute request rejected',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: () => { setRejectTarget(null); setRejectReason(''); },
    }
  );
  const deleteMutation = useApiMutation<{ deleted: boolean }, string>(
    (id) => api.delete(`/institutes/admin/${id}`),
    { successMessage: 'Enrollment link deleted', invalidates: [queryKeys.admin.institutes()], onSuccess: () => setDeleteTarget(null) }
  );
  const sendResumeMutation = useApiMutation<{ resumeUrl: string; expiresAt: string }, string>(
    (id) => api.post(`/institutes/admin/${id}/send-resume-link`),
    { successMessage: 'Resume payment link emailed to the point of contact', invalidates: [queryKeys.admin.institutes()] }
  );
  const approveResumeMutation = useApiMutation<{ resumeUrl: string }, string>(
    (id) => api.post(`/institutes/admin/${id}/approve-resume`),
    { successMessage: 'Restore approved — payment link emailed', invalidates: [queryKeys.admin.institutes()] }
  );
  const dismissResumeMutation = useApiMutation<{ dismissed: boolean }, string>(
    (id) => api.post(`/institutes/admin/${id}/dismiss-resume`),
    { successMessage: 'Restore request dismissed', invalidates: [queryKeys.admin.institutes()] }
  );
  const grantExportMutation = useApiMutation<{ expiresAt: string }, string>(
    (id) => api.post(`/institutes/admin/${id}/grant-export`),
    { successMessage: 'Export access granted for 48 hours', invalidates: [queryKeys.admin.institutes()] }
  );
  const dismissExportMutation = useApiMutation<{ dismissed: boolean }, string>(
    (id) => api.post(`/institutes/admin/${id}/dismiss-export`),
    { successMessage: 'Export request dismissed', invalidates: [queryKeys.admin.institutes()] }
  );
  const dnsBypassMutation = useApiMutation<{ institute: InstituteRow }, string>(
    (id) => api.post(`/institutes/admin/${id}/dns-bypass`),
    { successMessage: 'DNS verification bypassed', invalidates: [queryKeys.admin.institutes()] }
  );

  const openDetails = (inst: InstituteRow) => {
    setDetailsTarget(inst);
    setMobileCountryCodeDraft(inst.mobileCountryCode ?? '');
  };

  const counts = {
    inbox: inbox.length,
    funnel: (byStage.get('awaiting-price')?.length ?? 0) + (byStage.get('awaiting-payment')?.length ?? 0) + (byStage.get('awaiting-dns')?.length ?? 0),
    live: (byStage.get('active')?.length ?? 0) + (byStage.get('overdue')?.length ?? 0),
    locked: (byStage.get('locked')?.length ?? 0) + (byStage.get('purged')?.length ?? 0),
  };

  return (
    <PageRoot>
      <PageHeader
        title="Enrolments"
        icon={<Building2 className="w-6 h-6" />}
        iconVariant="bare"
      />

      <AdminPageBody fill className="space-y-8">
          <OnboardingMasterSwitch />

          {institutes.length > 0 && (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="relative max-w-sm flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textSecondary" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or domain" className="pl-9" />
              </div>
              <p className="text-sm text-textSecondary">
                {counts.inbox} request{counts.inbox === 1 ? '' : 's'} · {counts.funnel} in funnel · {counts.live} live · {counts.locked} locked
              </p>
            </div>
          )}

          {institutesQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-72" />
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : institutesQuery.isError ? (
            <PageEmptyRegion variant="belowHeader" className="flex-1">
              <EmptyState variant="error" title="Couldn't load institutes" description="Something went wrong while fetching enrolments." action={<Button onClick={() => institutesQuery.refetch()}>Retry</Button>} />
            </PageEmptyRegion>
          ) : institutes.length === 0 ? (
            <PageEmptyRegion variant="belowHeader" className="flex-1">
              <DashedEmptyRegion title="No institutes yet" description="Institutes appear here once someone enrols at /enroll." />
            </PageEmptyRegion>
          ) : visible.length === 0 ? (
            <PageEmptyRegion variant="belowHeader" className="flex-1">
              <DashedEmptyRegion variant="filtered-out" title="No matches" description={`No institute matches "${search}".`} />
            </PageEmptyRegion>
          ) : (
            <>
              {inbox.length > 0 && (
                <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Inbox</p>
                  <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text">Pending restore and export</h2>
                  <p className="mt-1 text-sm text-textSecondary">Approve sends a payment link or opens Exports for 48 hours. Dismiss clears the request.</p>
                  <ul className="mt-5 divide-y divide-border">
                    {inbox.map((inst) => (
                      <li key={inst._id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-text">{inst.submittedAt ? inst.name : 'Unnamed enrollment'}</p>
                          <p className="mt-0.5 text-sm text-textSecondary">
                            {inst.resumeRequestedAt && `Restore requested ${formatDate(inst.resumeRequestedAt)}`}
                            {inst.resumeRequestedAt && inst.exportRequestedAt && ' · '}
                            {inst.exportRequestedAt && `Export requested ${formatDate(inst.exportRequestedAt)}`}
                          </p>
                          {inst.pointOfContact && (
                            <p className="mt-0.5 text-sm text-textSecondary">{inst.pointOfContact.name} · {inst.pointOfContact.email}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {inst.resumeRequestedAt && (
                            <>
                              <Button size="sm" onClick={() => approveResumeMutation.mutate(inst._id)} disabled={approveResumeMutation.isPending}>Approve restore</Button>
                              <Button size="sm" variant="outline" onClick={() => dismissResumeMutation.mutate(inst._id)} disabled={dismissResumeMutation.isPending}>Dismiss</Button>
                            </>
                          )}
                          {inst.exportRequestedAt && (
                            <>
                              <Button size="sm" onClick={() => grantExportMutation.mutate(inst._id)} disabled={grantExportMutation.isPending}>Grant export</Button>
                              <Button size="sm" variant="outline" onClick={() => dismissExportMutation.mutate(inst._id)} disabled={dismissExportMutation.isPending}>Dismiss</Button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {upgradeRequests.length > 0 && (
                <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Upgrade requests</p>
                  <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text">Standard &rarr; Institution</h2>
                  <p className="mt-1 text-sm text-textSecondary">Set a custom monthly price and seat limit. The institute-admin then authorizes the new mandate from their own Billing page.</p>
                  <ul className="mt-5 divide-y divide-border">
                    {upgradeRequests.map((inst) => (
                      <li key={inst._id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-text">{inst.name}</p>
                          <p className="mt-0.5 text-sm text-textSecondary">
                            Wants {inst.pendingReplacement?.targetSeatLimit?.toLocaleString('en-IN') ?? '—'} seats
                          </p>
                          {inst.pendingReplacement?.note && (
                            <p className="mt-0.5 text-sm text-textSecondary">&ldquo;{inst.pendingReplacement.note}&rdquo;</p>
                          )}
                          {inst.pointOfContact && (
                            <p className="mt-0.5 text-sm text-textSecondary">{inst.pointOfContact.name} · {inst.pointOfContact.email}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" onClick={() => { setPcTarget(inst); setPcPrice(''); setPcSeats(String(inst.pendingReplacement?.targetSeatLimit ?? '')); }}>
                            Set price &amp; approve
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {STAGE_ORDER.filter((s) => (byStage.get(s)?.length ?? 0) > 0).map((stage) => (
                <section key={stage}>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{STAGE_LABEL[stage]}</p>
                  <div className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
                    {byStage.get(stage)!.map((inst) => (
                      <InstituteOpsRow
                        key={inst._id}
                        inst={inst}
                        stage={stage}
                        onDetails={openDetails}
                        onPrice={(row) => { setPriceTarget(row); setPriceDraft(''); }}
                        onApprove={(row) => setApproveTarget(row)}
                        onReject={(row) => setRejectTarget(row)}
                        onDelete={(row) => setDeleteTarget(row)}
                        onSendResume={(row) => sendResumeMutation.mutate(row._id)}
                        onGrantExport={(row) => grantExportMutation.mutate(row._id)}
                        onDnsBypass={(row) => dnsBypassMutation.mutate(row._id)}
                        busy={{
                          resume: sendResumeMutation.isPending,
                          export: grantExportMutation.isPending,
                          dns: dnsBypassMutation.isPending,
                        }}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
      </AdminPageBody>

      <Modal
        isOpen={!!detailsTarget}
        onClose={() => setDetailsTarget(null)}
        title={detailsTarget?.name}
        size="lg"
        bodyClassName="space-y-5"
      >
        {detailsTarget && (
          <>
            {detailsTarget.expectedContactEmail && detailsTarget.pointOfContact?.email
              && detailsTarget.expectedContactEmail.toLowerCase() !== detailsTarget.pointOfContact.email.toLowerCase() && (
              <div className="rounded-lg border border-error/30 bg-error/10 px-4 py-3 text-sm font-medium text-error">
                Contact mismatch: enrollment was started for {detailsTarget.expectedContactEmail}, but the form was
                submitted with {detailsTarget.pointOfContact.email}. Verify before approving.
              </div>
            )}

            <EnrolmentDetailSection title="Institute" icon={<Building2 className="h-4 w-4" />}>
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailRow label="Short name" value={detailsTarget.shortName} />
                <DetailRow label="Website" value={detailsTarget.website} />
                <DetailRow label="Email domains" value={detailsTarget.emailDomains.join(', ')} className="sm:col-span-2" />
                <DetailRow label="Timezone" value={detailsTarget.timezone} />
                <DetailRow label="Seats" value={typeof detailsTarget.seatLimit === 'number' ? detailsTarget.seatLimit.toLocaleString('en-IN') : undefined} />
                {detailsTarget.expectedStudentCount && (
                  <DetailRow label="Expected students" value={formatCountRange(detailsTarget.expectedStudentCount)} />
                )}
                {detailsTarget.expectedFacultyCount && (
                  <DetailRow label="Expected faculty" value={formatCountRange(detailsTarget.expectedFacultyCount)} />
                )}
              </div>
            </EnrolmentDetailSection>

            <EnrolmentDetailSection title="Point of contact" icon={<Mail className="h-4 w-4" />}>
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailRow label="Name" value={detailsTarget.pointOfContact?.name} />
                <DetailRow label="Email" value={detailsTarget.pointOfContact?.email} />
                <DetailRow label="Phone" value={detailsTarget.pointOfContact?.phone} className="sm:col-span-2" />
              </div>
            </EnrolmentDetailSection>

            {detailsTarget.requestedTier && (
              <EnrolmentDetailSection title="Billing" icon={<IndianRupee className="h-4 w-4" />}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailRow label="Tier" value={detailsTarget.requestedTier === 'standard' ? 'Standard' : 'Institution'} />
                  <DetailRow label="Price" value={detailsTarget.requestedTier === 'institution' ? formatPaise(detailsTarget.adminSetPrice) ?? 'Not set yet' : '₹40,000/month'} />
                  <DetailRow label="Access state" value={detailsTarget.accessState ?? 'not paid yet'} />
                  <DetailRow label="Billing status" value={detailsTarget.billingStatus ?? 'none'} />
                </div>
              </EnrolmentDetailSection>
            )}

            <EnrolmentDetailSection title="ID formats">
              <div className="space-y-3">
                <IdFormatDetail label="Student registration number" format={detailsTarget.studentIdFormat} />
                <IdFormatDetail label="Faculty employee ID" format={detailsTarget.facultyIdFormat} />
              </div>
            </EnrolmentDetailSection>

            {detailsTarget.requireDnsVerification && (
              <EnrolmentDetailSection title="DNS verification" icon={<ShieldCheck className="h-4 w-4" />}>
                <ul className="space-y-2">
                  {detailsTarget.emailDomains.map((domain) => {
                    const verified = (detailsTarget.dnsVerifications ?? []).some((v) => v.domain === domain);
                    return (
                      <li key={domain} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
                        <ShieldCheck className={`h-3.5 w-3.5 shrink-0 ${verified ? 'text-success' : 'text-textSecondary'}`} />
                        <span className="min-w-0 flex-1 truncate font-mono text-sm text-text">{domain}</span>
                        <span className={`text-xs font-medium ${verified ? 'text-success' : 'text-warning'}`}>
                          {verified ? 'Verified' : 'Pending'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </EnrolmentDetailSection>
            )}

            <EnrolmentDetailSection title="SMS OTP">
              <p className="mb-3 text-sm leading-relaxed text-textSecondary">
                Prepended to every student and faculty mobile number when sending verification codes.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input value={mobileCountryCodeDraft} onChange={(e) => setMobileCountryCodeDraft(e.target.value)} placeholder="+91" className="max-w-[120px]" />
                <Button
                  size="sm"
                  disabled={!mobileCountryCodeDraft.trim() || mobileCountryCodeDraft === (detailsTarget.mobileCountryCode ?? '') || setMobileCountryCodeMutation.isPending}
                  onClick={() => setMobileCountryCodeMutation.mutate({ id: detailsTarget._id, mobileCountryCode: mobileCountryCodeDraft.trim() })}
                >
                  {setMobileCountryCodeMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save country code'}
                </Button>
              </div>
            </EnrolmentDetailSection>
          </>
        )}
      </Modal>

      <Modal isOpen={!!priceTarget} onClose={() => { setPriceTarget(null); setPriceDraft(''); }} title="Price this institute" size="sm">
        <p className="mb-3 text-sm text-textSecondary">
          Sets the monthly price and emails {priceTarget?.pointOfContact?.email ?? 'the point of contact'} a payment link.
        </p>
        <div>
          <Label className="mb-1 block">Monthly price (₹, excl. GST)</Label>
          <div className="relative">
            <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-textSecondary" />
            <Input type="number" min="1" value={priceDraft} onChange={(e) => setPriceDraft(e.target.value)} placeholder="e.g. 150000" className="pl-8" autoFocus />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setPriceTarget(null); setPriceDraft(''); }}>Cancel</Button>
          <Button
            disabled={!priceDraft || Number(priceDraft) <= 0 || setPriceMutation.isPending}
            onClick={() => priceTarget && setPriceMutation.mutate({ id: priceTarget._id, adminSetPriceRupees: Number(priceDraft) })}
            className="gap-2"
          >
            {setPriceMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Price & send payment link
          </Button>
        </div>
      </Modal>

      <Modal isOpen={!!pcTarget} onClose={() => { setPcTarget(null); setPcPrice(''); setPcSeats(''); }} title="Price this upgrade" size="sm">
        <p className="mb-3 text-sm text-textSecondary">
          {pcTarget?.name} — Standard &rarr; Institution. The institute-admin authorizes the new mandate from Billing after this.
        </p>
        <div className="space-y-3">
          <div>
            <Label className="mb-1 block">Monthly price (₹, excl. GST)</Label>
            <div className="relative">
              <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-textSecondary" />
              <Input type="number" min="1" value={pcPrice} onChange={(e) => setPcPrice(e.target.value)} placeholder="e.g. 90000" className="pl-8" autoFocus />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">Seat limit (more than 3,000)</Label>
            <Input type="number" min="3001" value={pcSeats} onChange={(e) => setPcSeats(e.target.value)} placeholder="e.g. 6000" />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setPcTarget(null); setPcPrice(''); setPcSeats(''); }}>Cancel</Button>
          <Button
            disabled={!pcPrice || Number(pcPrice) <= 0 || (!!pcSeats && Number(pcSeats) <= 3000) || approvePlanChangeMutation.isPending}
            onClick={() => pcTarget && approvePlanChangeMutation.mutate({
              id: pcTarget._id,
              adminSetPriceRupees: Number(pcPrice),
              seatLimit: pcSeats ? Number(pcSeats) : undefined,
            })}
            className="gap-2"
          >
            {approvePlanChangeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Price &amp; approve
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!approveTarget}
        onOpenChange={(open) => !open && setApproveTarget(null)}
        title="Approve this institute?"
        description={`${approveTarget?.name} becomes login-capable immediately for ${approveTarget?.emailDomains.join(', ')}.`}
        confirmText="Approve"
        onConfirm={() => approveTarget && approveMutation.mutate(approveTarget._id)}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this enrollment link?"
        description={`${deleteTarget?.name}'s link will stop working. Nobody has submitted it yet, so there's nothing else to lose.`}
        confirmText="Delete"
        destructive
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
      />
      <Modal isOpen={!!rejectTarget} onClose={() => { setRejectTarget(null); setRejectReason(''); }} title="Reject this institute?">
        <p className="mb-3 text-sm text-textSecondary">
          {rejectTarget?.name}&apos;s link will deactivate. Give a reason — it isn&apos;t shown to them automatically today, but keeps the record clear.
        </p>
        <Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for rejection" maxLength={1000} rows={3} />
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setRejectTarget(null); setRejectReason(''); }}>Cancel</Button>
          <Button variant="destructive" disabled={!rejectReason.trim() || rejectMutation.isPending} onClick={() => rejectTarget && rejectMutation.mutate({ id: rejectTarget._id, reason: rejectReason.trim() })}>
            Reject
          </Button>
        </div>
      </Modal>
    </PageRoot>
  );
}

interface OnboardingSwitchState {
  enabled: boolean;
  note?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

/**
 * Global-admin master switch for the self-serve institute-onboarding funnel. Flipping it off
 * makes the public entry points (`/enroll`, the token wizard) render a paused state and the
 * funnel's start/OTP/submit/checkout routes return 403 `ONBOARDING_DISABLED` — routes that
 * settle a payment already taken (`checkout/confirm`), unlock a paid-but-frozen institute
 * (`verify-dns`), and every admin ops action here stay live. Turning it *off* is confirmed
 * (outward-facing); turning it back on is immediate.
 */
function OnboardingMasterSwitch() {
  const statusQuery = useApiQuery<OnboardingSwitchState>(
    queryKeys.admin.onboardingEnabled(),
    () => api.get('/admin/onboarding-enabled'),
  );
  const [pauseConfirm, setPauseConfirm] = useState(false);

  const toggleMutation = useApiMutation<OnboardingSwitchState, boolean>(
    (enabled) => api.put('/admin/onboarding-enabled', { enabled }),
    {
      invalidates: [queryKeys.admin.onboardingEnabled()],
      successMessage: (data) => (data.enabled ? 'Onboarding resumed' : 'Onboarding paused'),
      onSuccess: () => setPauseConfirm(false),
      onError: () => setPauseConfirm(false),
    },
  );

  const enabled = statusQuery.data?.enabled ?? true;
  const busy = toggleMutation.isPending;

  return (
    <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Self-serve onboarding</p>
          <h2 className="mt-2 flex items-center gap-2 font-heading text-2xl font-bold tracking-tight text-text">
            <Power className={`h-5 w-5 ${enabled ? 'text-primary' : 'text-textSecondary'}`} />
            {statusQuery.isLoading ? 'Checking…' : enabled ? 'Onboarding is open' : 'Onboarding is paused'}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-textSecondary">
            {enabled
              ? 'New institutes can pick a tier, run the wizard, and pay. Pause this to close the funnel — Standard and Institution both go unavailable, and every onboarding route stops accepting new work. In-flight payments, domain verification, and everything on this page keep working.'
              : 'The public funnel is closed. Visitors to /enroll and the wizard see a paused notice; start, verification, and checkout routes return an error. Nothing already in progress is affected.'}
          </p>
          {statusQuery.data?.updatedAt && (
            <p className="mt-2 text-xs text-textSecondary">
              {enabled ? 'Last resumed' : 'Paused'} {formatDate(statusQuery.data.updatedAt)}
              {statusQuery.data.updatedByEmail ? ` · ${statusQuery.data.updatedByEmail}` : ''}
            </p>
          )}
          {statusQuery.isError && (
            <p className="mt-2 text-xs text-error">Couldn&apos;t load the current state — showing the default (open).</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {busy && <Loader2 className="h-4 w-4 animate-spin text-textSecondary" />}
          <Switch
            checked={enabled}
            disabled={busy || statusQuery.isLoading}
            onCheckedChange={(next) => {
              if (next) toggleMutation.mutate(true);
              else setPauseConfirm(true);
            }}
            aria-label={enabled ? 'Pause self-serve onboarding' : 'Resume self-serve onboarding'}
          />
        </div>
      </div>

      <ConfirmDialog
        open={pauseConfirm}
        onOpenChange={(open) => { if (!open && !busy) setPauseConfirm(false); }}
        title="Pause self-serve onboarding?"
        description="New institutes won't be able to start, verify, or pay through the funnel until you turn this back on. Anything already in progress — payments mid-flight, domain verification, deals you're pricing — is unaffected."
        confirmText="Pause onboarding"
        destructive
        loading={busy}
        onConfirm={() => toggleMutation.mutate(false)}
      />
    </section>
  );
}

function InstituteOpsRow({
  inst, stage, onDetails, onPrice, onApprove, onReject, onDelete, onSendResume, onGrantExport, onDnsBypass, busy,
}: {
  inst: InstituteRow;
  stage: OpsStage;
  onDetails: (inst: InstituteRow) => void;
  onPrice: (inst: InstituteRow) => void;
  onApprove: (inst: InstituteRow) => void;
  onReject: (inst: InstituteRow) => void;
  onDelete: (inst: InstituteRow) => void;
  onSendResume: (inst: InstituteRow) => void;
  onGrantExport: (inst: InstituteRow) => void;
  onDnsBypass: (inst: InstituteRow) => void;
  busy: { resume: boolean; export: boolean; dns: boolean };
}) {
  const received = inst.status === 'pending' && !!inst.submittedAt;
  const unnamed = !inst.submittedAt;
  const dnsPending = dnsStatusFor(inst) === 'pending';

  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className={`text-base font-semibold ${unnamed ? 'italic text-textSecondary' : 'text-text'}`}>
            {unnamed ? 'Unnamed enrollment' : inst.name}
          </h3>
          {inst.requestedTier && (
            <span className="text-sm text-textSecondary">{inst.requestedTier === 'standard' ? 'Standard' : 'Institution'}</span>
          )}
          {inst.adminSetPrice !== undefined && inst.requestedTier === 'institution' && (
            <span className="text-sm text-textSecondary">{formatPaise(inst.adminSetPrice)}</span>
          )}
        </div>
        {inst.emailDomains.length > 0 && (
          <p className="mt-1 text-sm text-textSecondary">{inst.emailDomains.join(', ')}</p>
        )}
        {inst.pointOfContact && (
          <p className="mt-0.5 text-sm text-textSecondary">{inst.pointOfContact.name} · {inst.pointOfContact.email}</p>
        )}
        {stage === 'locked' && inst.dataRetentionEndsAt && (
          <p className="mt-1 text-sm text-textSecondary">Data held until {formatDate(inst.dataRetentionEndsAt)}</p>
        )}
        {stage === 'awaiting-submission' && inst.enrollmentToken && (
          <button
            type="button"
            onClick={() => copyLink(`${window.location.origin}/institute-onboarding/${inst.enrollmentToken}`)}
            className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <Copy className="h-3.5 w-3.5" /> Copy enrollment link
          </button>
        )}
        {stage === 'rejected' && inst.rejectionReason && (
          <p className="mt-1 text-sm text-error">Reason: {inst.rejectionReason}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {inst.submittedAt && (
          <Button size="sm" variant="ghost" onClick={() => onDetails(inst)} className="gap-1.5">
            <Info className="h-3.5 w-3.5" /> Details
          </Button>
        )}
        {stage === 'awaiting-price' && (
          <Button size="sm" onClick={() => onPrice(inst)}>Set price</Button>
        )}
        {canBypassDns(inst) && (
          <Button size="sm" variant="outline" onClick={() => onDnsBypass(inst)} disabled={busy.dns} className="gap-1.5">
            {busy.dns ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            Bypass DNS
          </Button>
        )}
        {canResumeUntilPurge(inst) && (
          <>
            <Button size="sm" variant="outline" onClick={() => onSendResume(inst)} disabled={busy.resume} className="gap-1.5">
              {busy.resume ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
              Send resume link
            </Button>
            <Button size="sm" variant="outline" onClick={() => onGrantExport(inst)} disabled={busy.export} className="gap-1.5">
              {busy.export ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Grant export
            </Button>
          </>
        )}
        {received && (
          <>
            <Button size="sm" variant="outline" onClick={() => onReject(inst)} className="gap-1.5">
              <X className="h-3.5 w-3.5" /> Reject
            </Button>
            <Button size="sm" onClick={() => onApprove(inst)} disabled={dnsPending} title={dnsPending ? 'Waiting on DNS TXT verification' : undefined} className="gap-1.5">
              <Check className="h-3.5 w-3.5" /> Approve
            </Button>
          </>
        )}
        {stage === 'awaiting-submission' && (
          <Button size="sm" variant="ghost" onClick={() => onDelete(inst)} className="gap-1.5 text-error hover:text-error">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        )}
      </div>
    </div>
  );
}

function EnrolmentDetailSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-background/60 p-4">
      <div className="mb-3 flex items-center gap-2">
        {icon && <span className="text-textSecondary">{icon}</span>}
        <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-textSecondary">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function DetailRow({ label, value, className }: { label: string; value?: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-textSecondary">{label}</dt>
      <dd className="mt-0.5 text-sm text-text">{value || '—'}</dd>
    </div>
  );
}

function IdFormatDetail({ label, format }: { label: string; format?: IdFormat }) {
  return (
    <div>
      <dt className="text-xs font-medium text-textSecondary">{label}</dt>
      <dd className="mt-0.5 text-sm text-text">{format ? `${format.mask} (e.g. ${format.example})` : '—'}</dd>
    </div>
  );
}

function formatCountRange(range?: CountRange): string | undefined {
  if (!range) return undefined;
  return `${range.min.toLocaleString()}–${range.max.toLocaleString()}`;
}
