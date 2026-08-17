import { useState } from 'react';
import { Building2, Link as LinkIcon, Copy, Check, X, Loader2, Info, Trash2, Search, ShieldCheck, IndianRupee, CreditCard, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/Textarea';
import { Input } from '../../components/ui/Input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';

// GD12: the owner's last-used Generate Link toggle choice, so a link doesn't
// silently default back to "off" every session — most owners stay in one
// growth phase's posture for a while, not flip per-link.
const DNS_TOGGLE_STORAGE_KEY = 'institute-enrolments:require-dns-verification-default';

interface IdFormat {
  mask: string;
  pattern: string;
  example: string;
}

interface CountRange {
  min: number;
  max: number;
}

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
  // M2: tier-aware self-serve/admin-mediated funnel.
  requestedTier?: 'standard' | 'institution';
  plan?: 'standard' | 'institution';
  accessState?: 'frozen-pending-dns' | 'active' | 'overdue' | 'suspended-non-payment';
  billingStatus?: string;
  adminSetPrice?: number;
}

function dnsStatusFor(inst: InstituteRow): 'not-required' | 'pending' | 'verified' {
  if (!inst.requireDnsVerification) return 'not-required';
  const verifiedDomains = new Set((inst.dnsVerifications ?? []).map((v) => v.domain));
  const allVerified = inst.emailDomains.length > 0 && inst.emailDomains.every((d) => verifiedDomains.has(d));
  return allVerified ? 'verified' : 'pending';
}

const STATUS_VARIANT: Record<InstituteRow['status'], 'default' | 'success' | 'warning' | 'error'> = {
  pending: 'warning',
  approved: 'success',
  active: 'success',
  rejected: 'error',
  suspended: 'default',
};

// M2: MONETIZATION_PLAN.md's M2 funnel — Institution: Awaiting Price -> Awaiting Payment ->
// Awaiting DNS -> Active; Standard: Awaiting Payment -> Awaiting DNS -> Active; both: Suspended /
// Rejected. "Awaiting Submission" isn't in the plan's list but is real (a self-serve row from
// /onboarding/start that never got past the wizard) — surfaced so it isn't silently invisible.
type FunnelStage = 'awaiting-submission' | 'awaiting-price' | 'awaiting-payment' | 'awaiting-dns' | 'active' | 'suspended' | 'rejected';

const STAGE_ORDER: FunnelStage[] = ['awaiting-submission', 'awaiting-price', 'awaiting-payment', 'awaiting-dns', 'active', 'suspended', 'rejected'];
const STAGE_LABEL: Record<FunnelStage, string> = {
  'awaiting-submission': 'Awaiting submission',
  'awaiting-price': 'Awaiting price',
  'awaiting-payment': 'Awaiting payment',
  'awaiting-dns': 'Awaiting DNS verification',
  active: 'Active',
  suspended: 'Suspended',
  rejected: 'Rejected',
};

function funnelStage(inst: InstituteRow): FunnelStage {
  if (inst.status === 'rejected') return 'rejected';
  if (inst.accessState === 'suspended-non-payment') return 'suspended';
  if (inst.accessState === 'frozen-pending-dns') return 'awaiting-dns';
  if (inst.accessState === 'active' || inst.status === 'active' || inst.status === 'approved') return 'active';
  if (!inst.submittedAt) return 'awaiting-submission';
  if (inst.requestedTier === 'institution' && !inst.adminSetPrice) return 'awaiting-price';
  return 'awaiting-payment';
}

function formatPaise(paise?: number): string | undefined {
  if (!paise) return undefined;
  return `₹${(paise / 100).toLocaleString('en-IN')}/month`;
}

export function InstituteEnrolmentsPage() {
  const institutesQuery = useApiQuery<{ institutes: InstituteRow[] }>(
    queryKeys.admin.institutes(),
    () => api.get('/institutes/admin')
  );
  const institutes = institutesQuery.data?.institutes ?? [];

  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<InstituteRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approveTarget, setApproveTarget] = useState<InstituteRow | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<InstituteRow | null>(null);
  const [mobileCountryCodeDraft, setMobileCountryCodeDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InstituteRow | null>(null);
  const [priceTarget, setPriceTarget] = useState<InstituteRow | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [search, setSearch] = useState('');

  const visibleInstitutes = search.trim()
    ? institutes.filter((inst) => {
        const q = search.trim().toLowerCase();
        return inst.name.toLowerCase().includes(q)
          || inst.shortName?.toLowerCase().includes(q)
          || inst.emailDomains.some((d) => d.toLowerCase().includes(q));
      })
    : institutes;

  const standardRows = visibleInstitutes.filter((i) => i.requestedTier === 'standard');
  const institutionRows = visibleInstitutes.filter((i) => i.requestedTier === 'institution');
  const legacyRows = visibleInstitutes.filter((i) => !i.requestedTier);

  // G2 UX fix: a blank "Generate Link" would create an untitled row —
  // there was no way to tell which outstanding link belonged to which
  // university. Now the admin names it up front.
  const [generateFormOpen, setGenerateFormOpen] = useState(false);
  const [generateName, setGenerateName] = useState('');
  const [generateContactEmail, setGenerateContactEmail] = useState('');
  const [requireDnsVerification, setRequireDnsVerification] = useState(
    () => localStorage.getItem(DNS_TOGGLE_STORAGE_KEY) === 'true'
  );

  const generateLinkMutation = useApiMutation<{ institute: InstituteRow; link: string }, { name: string; expectedContactEmail?: string; requireDnsVerification: boolean }>(
    (payload) => api.post('/institutes/admin/generate-link', payload),
    {
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: (data) => {
        setGenerateFormOpen(false);
        setGenerateName('');
        setGenerateContactEmail('');
        setGeneratedLink(data.link);
      },
    }
  );

  const approveMutation = useApiMutation<{ institute: InstituteRow }, string>(
    (id) => api.post(`/institutes/admin/${id}/approve`),
    {
      successMessage: 'Institute approved — it can now sign in',
      invalidates: [queryKeys.admin.institutes()],
    }
  );

  const setPriceMutation = useApiMutation<{ institute: InstituteRow }, { id: string; adminSetPriceRupees: number }>(
    ({ id, adminSetPriceRupees }) => api.post(`/institutes/admin/${id}/set-price-and-approve`, { adminSetPriceRupees }),
    {
      successMessage: 'Priced — a payment link has been emailed to the point of contact',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: () => { setPriceTarget(null); setPriceDraft(''); },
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
    {
      successMessage: 'Enrollment link deleted',
      invalidates: [queryKeys.admin.institutes()],
      onSuccess: () => setDeleteTarget(null),
    }
  );

  const copyLink = (link: string) => {
    navigator.clipboard.writeText(link).then(
      () => toast.success('Link copied'),
      () => toast.error('Could not copy — copy it manually')
    );
  };

  const [linkJustCopied, setLinkJustCopied] = useState(false);
  const copyGeneratedLink = () => {
    if (!generatedLink) return;
    copyLink(generatedLink);
    setLinkJustCopied(true);
    setTimeout(() => setLinkJustCopied(false), 2000);
  };

  return (
    <>
      <PageHeader
        title="Institute Enrolments"
        icon={<Building2 className="w-6 h-6" />}
        actions={
          <Button onClick={() => setGenerateFormOpen(true)} className="gap-2">
            <LinkIcon className="w-4 h-4" />
            Generate Link
          </Button>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {institutes.length > 0 && (
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textSecondary" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or domain"
                className="pl-9"
              />
            </div>
          )}
          {institutesQuery.isLoading ? (
            <div className="py-12 text-center text-textSecondary">Loading...</div>
          ) : institutesQuery.isError ? (
            <EmptyState
              variant="error"
              title="Couldn't load institutes"
              description="Something went wrong while fetching institute enrolments."
              action={<Button onClick={() => institutesQuery.refetch()}>Retry</Button>}
            />
          ) : institutes.length === 0 ? (
            <EmptyState
              variant="empty"
              title="No institutes yet"
              description="Institutes appear here once someone self-enrolls at /enroll, or you generate a shareable link below."
            />
          ) : visibleInstitutes.length === 0 ? (
            <EmptyState
              variant="empty"
              title="No matches"
              description={`No institute matches "${search}".`}
            />
          ) : (
            <>
              <TierSection
                title="Standard"
                subtitle="Fixed-price, self-serve"
                rows={standardRows}
                onDetails={(inst) => { setDetailsTarget(inst); setMobileCountryCodeDraft(inst.mobileCountryCode ?? ''); }}
                onPrice={undefined}
              />
              <TierSection
                title="Institution"
                subtitle="Custom-priced, admin-mediated"
                rows={institutionRows}
                onDetails={(inst) => { setDetailsTarget(inst); setMobileCountryCodeDraft(inst.mobileCountryCode ?? ''); }}
                onPrice={(inst) => { setPriceTarget(inst); setPriceDraft(''); }}
              />

              {legacyRows.length > 0 && (
                <div>
                  <h2 className="font-heading text-sm font-bold text-text mb-1">Admin-generated links</h2>
                  <p className="text-xs text-textSecondary mb-3">Pre-monetization enrollment links — manually vetted, no payment involved.</p>
                  <div className="space-y-3">
                    {legacyRows.map((inst) => {
                      const received = inst.status === 'pending' && !!inst.submittedAt;
                      const awaitingSubmission = inst.status === 'pending' && !inst.submittedAt;
                      return (
                        <div key={inst._id} className="rounded-xl border border-border bg-surface p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-text">{inst.name}</h3>
                                <Badge variant={STATUS_VARIANT[inst.status]} size="sm">
                                  {received ? 'received' : inst.status}
                                </Badge>
                                {inst.requireDnsVerification && (
                                  <Badge variant={dnsStatusFor(inst) === 'verified' ? 'success' : 'warning'} size="sm" className="gap-1">
                                    <ShieldCheck className="w-3 h-3" />
                                    DNS {dnsStatusFor(inst) === 'verified' ? 'verified' : 'pending'}
                                  </Badge>
                                )}
                              </div>
                              {inst.emailDomains.length > 0 && (
                                <p className="text-xs text-textSecondary mt-1">{inst.emailDomains.join(', ')}</p>
                              )}
                              {inst.pointOfContact && (
                                <p className="text-xs text-textSecondary mt-0.5">
                                  {inst.pointOfContact.name} · {inst.pointOfContact.email}
                                </p>
                              )}
                              {inst.status === 'rejected' && inst.rejectionReason && (
                                <p className="text-xs text-error mt-1">Reason: {inst.rejectionReason}</p>
                              )}
                              {awaitingSubmission && inst.expectedContactEmail && (
                                <p className="text-xs text-textSecondary mt-0.5">Sent to {inst.expectedContactEmail}</p>
                              )}
                              {awaitingSubmission && inst.enrollmentToken && (
                                <button
                                  type="button"
                                  onClick={() => copyLink(`${window.location.origin}/institute-onboarding/${inst.enrollmentToken}`)}
                                  className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                  <Copy className="w-3 h-3" /> Copy enrollment link
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {inst.submittedAt && (
                                <Button size="sm" variant="ghost" onClick={() => { setDetailsTarget(inst); setMobileCountryCodeDraft(inst.mobileCountryCode ?? ''); }} className="gap-1.5">
                                  <Info className="w-3.5 h-3.5" /> Details
                                </Button>
                              )}
                              {received && (
                                <>
                                  <Button size="sm" variant="outline" onClick={() => setRejectTarget(inst)} className="gap-1.5">
                                    <X className="w-3.5 h-3.5" /> Reject
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => setApproveTarget(inst)}
                                    disabled={dnsStatusFor(inst) === 'pending'}
                                    title={dnsStatusFor(inst) === 'pending' ? 'Waiting on DNS TXT verification — the server refuses Approve until every domain is verified' : undefined}
                                    className="gap-1.5"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Approve
                                  </Button>
                                </>
                              )}
                              {awaitingSubmission && (
                                <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(inst)} className="gap-1.5 text-error hover:text-error">
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <Modal isOpen={!!detailsTarget} onClose={() => setDetailsTarget(null)} title={detailsTarget?.name} size="lg">
        {detailsTarget && (
          <dl className="space-y-3 text-sm">
            {detailsTarget.expectedContactEmail && detailsTarget.pointOfContact?.email &&
              detailsTarget.expectedContactEmail.toLowerCase() !== detailsTarget.pointOfContact.email.toLowerCase() && (
              <div className="rounded-lg border border-error/30 bg-error/10 p-3 text-error text-xs font-semibold">
                Contact mismatch: this link was generated for {detailsTarget.expectedContactEmail}, but the form was
                submitted with contact email {detailsTarget.pointOfContact.email}. Verify before approving.
              </div>
            )}
            <DetailRow label="Link sent to" value={detailsTarget.expectedContactEmail} />
            <DetailRow label="Short name" value={detailsTarget.shortName} />
            <DetailRow label="Website" value={detailsTarget.website} />
            <DetailRow label="Email domains" value={detailsTarget.emailDomains.join(', ')} />
            <div className="grid grid-cols-2 gap-3">
              <DetailRow label="Timezone" value={detailsTarget.timezone} />
              <DetailRow label="Expected students" value={formatCountRange(detailsTarget.expectedStudentCount)} />
              <DetailRow label="Expected faculty" value={formatCountRange(detailsTarget.expectedFacultyCount)} />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
              <DetailRow label="Point of contact" value={detailsTarget.pointOfContact?.name} />
              <DetailRow label="Contact email" value={detailsTarget.pointOfContact?.email} />
              <DetailRow label="Contact phone" value={detailsTarget.pointOfContact?.phone} />
            </div>
            {detailsTarget.requestedTier && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
                <DetailRow label="Tier" value={detailsTarget.requestedTier === 'standard' ? 'Standard' : 'Institution'} />
                <DetailRow label="Price" value={detailsTarget.requestedTier === 'institution' ? formatPaise(detailsTarget.adminSetPrice) ?? 'Not set yet' : '₹40,000/month'} />
                <DetailRow label="Access state" value={detailsTarget.accessState ?? 'not paid yet'} />
                <DetailRow label="Billing status" value={detailsTarget.billingStatus ?? 'none'} />
              </div>
            )}
            <div className="pt-2 border-t border-border">
              <IdFormatDetail label="Student registration number" format={detailsTarget.studentIdFormat} />
            </div>
            <div>
              <IdFormatDetail label="Faculty employee ID" format={detailsTarget.facultyIdFormat} />
            </div>
            {detailsTarget.requireDnsVerification && (
              <div className="pt-2 border-t border-border">
                <dt className="text-xs font-semibold text-textSecondary mb-1.5">DNS TXT verification</dt>
                <dd className="space-y-1">
                  {detailsTarget.emailDomains.map((domain) => {
                    const verified = (detailsTarget.dnsVerifications ?? []).some((v) => v.domain === domain);
                    return (
                      <div key={domain} className="flex items-center gap-2 text-text">
                        <ShieldCheck className={`w-3.5 h-3.5 ${verified ? 'text-success' : 'text-textSecondary'}`} />
                        <span className="font-mono text-xs">{domain}</span>
                        <Badge variant={verified ? 'success' : 'warning'} size="sm">{verified ? 'verified' : 'pending'}</Badge>
                      </div>
                    );
                  })}
                </dd>
              </div>
            )}
            <div className="pt-3 border-t border-border">
              <Label className="mb-1 block">SMS OTP country code</Label>
              <p className="text-xs text-textSecondary mb-2">
                Prepended to every student/faculty mobile number when sending verification codes. Not collected at enrollment for institutes approved before this feature — set it here.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  value={mobileCountryCodeDraft}
                  onChange={(e) => setMobileCountryCodeDraft(e.target.value)}
                  placeholder="+91"
                  className="max-w-[120px]"
                />
                <Button
                  size="sm"
                  disabled={!mobileCountryCodeDraft.trim() || mobileCountryCodeDraft === (detailsTarget.mobileCountryCode ?? '') || setMobileCountryCodeMutation.isPending}
                  onClick={() => setMobileCountryCodeMutation.mutate({ id: detailsTarget._id, mobileCountryCode: mobileCountryCodeDraft.trim() })}
                >
                  {setMobileCountryCodeMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
                </Button>
              </div>
            </div>
          </dl>
        )}
      </Modal>

      <Modal isOpen={generateFormOpen} onClose={() => setGenerateFormOpen(false)} title="Generate enrollment link">
        <p className="text-sm text-textSecondary mb-3">
          For a manual, payment-free override (pilots, comps, edge cases) — the self-serve funnel
          at /enroll is the default path for everyone else. Name it after the university you're
          sending this to.
        </p>
        <div className="space-y-3">
          <div>
            <Label className="mb-1 block">University name *</Label>
            <Input value={generateName} onChange={(e) => setGenerateName(e.target.value)} placeholder="e.g. Stanford University" autoFocus />
          </div>
          <div>
            <Label className="mb-1 block">Sending to (email, optional)</Label>
            <Input
              type="email"
              value={generateContactEmail}
              onChange={(e) => setGenerateContactEmail(e.target.value)}
              placeholder="the point of contact's email"
            />
            <p className="mt-1 text-xs text-textSecondary">
              Recorded so you can cross-check it against whoever actually submits the form.
            </p>
          </div>
          <label className="flex items-start gap-2 rounded-lg border border-border p-3 cursor-pointer">
            <Checkbox
              checked={requireDnsVerification}
              onCheckedChange={(v) => {
                const next = !!v;
                setRequireDnsVerification(next);
                localStorage.setItem(DNS_TOGGLE_STORAGE_KEY, String(next));
              }}
            />
            <span>
              <span className="block text-sm font-semibold text-text">Require DNS TXT verification for this institute</span>
              <span className="block text-xs text-textSecondary mt-0.5">
                Blocks Approve server-side until the point of contact proves domain ownership via a DNS TXT record.
                Adds real onboarding friction — leave off for low-volume, manually-vetted enrollment. Not editable after the link is generated.
              </span>
            </span>
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setGenerateFormOpen(false)}>Cancel</Button>
          <Button
            disabled={!generateName.trim() || generateLinkMutation.isPending}
            onClick={() => generateLinkMutation.mutate({
              name: generateName.trim(),
              expectedContactEmail: generateContactEmail.trim() || undefined,
              requireDnsVerification,
            })}
            className="gap-2"
          >
            {generateLinkMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Generate Link
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={!!generatedLink}
        onClose={() => { setGeneratedLink(null); setLinkJustCopied(false); }}
        title="Enrollment link generated"
        size="sm"
      >
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <LinkIcon className="w-6 h-6" />
          </div>
          <p className="text-sm text-textSecondary">
            Share this link with the institute's point of contact. It stays valid until they submit or an admin rejects it.
          </p>
          <Button onClick={copyGeneratedLink} size="lg" className="w-full gap-2">
            {linkJustCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {linkJustCopied ? 'Copied to clipboard' : 'Copy enrollment link'}
          </Button>
        </div>
      </Modal>

      <Modal isOpen={!!priceTarget} onClose={() => { setPriceTarget(null); setPriceDraft(''); }} title="Price this institute" size="sm">
        <p className="text-sm text-textSecondary mb-3">
          Sets the monthly price and emails {priceTarget?.pointOfContact?.email ?? 'the point of contact'} a payment
          link — the same enrollment link they already used, now resolving straight to checkout.
        </p>
        <div>
          <Label className="mb-1 block">Monthly price (₹, excl. GST)</Label>
          <div className="relative">
            <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-textSecondary" />
            <Input
              type="number"
              min="1"
              value={priceDraft}
              onChange={(e) => setPriceDraft(e.target.value)}
              placeholder="e.g. 150000"
              className="pl-8"
              autoFocus
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setPriceTarget(null); setPriceDraft(''); }}>Cancel</Button>
          <Button
            disabled={!priceDraft || Number(priceDraft) <= 0 || setPriceMutation.isPending}
            onClick={() => priceTarget && setPriceMutation.mutate({ id: priceTarget._id, adminSetPriceRupees: Number(priceDraft) })}
            className="gap-2"
          >
            {setPriceMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Price & send payment link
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
        <p className="text-sm text-textSecondary mb-3">
          {rejectTarget?.name}'s link will deactivate. Give a reason — it isn't shown to them automatically today, but keeps the record clear.
        </p>
        <Textarea
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Reason for rejection"
          maxLength={1000}
          rows={3}
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setRejectTarget(null); setRejectReason(''); }}>Cancel</Button>
          <Button
            variant="destructive"
            disabled={!rejectReason.trim() || rejectMutation.isPending}
            onClick={() => rejectTarget && rejectMutation.mutate({ id: rejectTarget._id, reason: rejectReason.trim() })}
          >
            Reject
          </Button>
        </div>
      </Modal>
    </>
  );
}

function TierSection({ title, subtitle, rows, onDetails, onPrice }: {
  title: string;
  subtitle: string;
  rows: InstituteRow[];
  onDetails: (inst: InstituteRow) => void;
  onPrice: ((inst: InstituteRow) => void) | undefined;
}) {
  if (rows.length === 0) return null;

  const byStage = new Map<FunnelStage, InstituteRow[]>();
  for (const inst of rows) {
    const stage = funnelStage(inst);
    byStage.set(stage, [...(byStage.get(stage) ?? []), inst]);
  }

  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="font-heading text-sm font-bold text-text">{title}</h2>
        <span className="text-xs text-textSecondary">{subtitle}</span>
        <Badge variant="default" size="sm">{rows.length}</Badge>
      </div>
      <div className="space-y-5">
        {STAGE_ORDER.filter((s) => byStage.has(s)).map((stage) => (
          <div key={stage}>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-textSecondary">{STAGE_LABEL[stage]}</h3>
            <div className="space-y-3">
              {byStage.get(stage)!.map((inst) => (
                <InstituteFunnelRow key={inst._id} inst={inst} stage={stage} onDetails={onDetails} onPrice={onPrice} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function InstituteFunnelRow({ inst, stage, onDetails, onPrice }: {
  inst: InstituteRow;
  stage: FunnelStage;
  onDetails: (inst: InstituteRow) => void;
  onPrice: ((inst: InstituteRow) => void) | undefined;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {/* A self-serve row carries an internal placeholder until its form is submitted —
                rendered as neutral italic text rather than echoing that raw string. */}
            {inst.submittedAt ? (
              <h3 className="font-bold text-text">{inst.name}</h3>
            ) : (
              <h3 className="font-bold italic text-textSecondary">Unnamed enrollment</h3>
            )}
            {stage === 'awaiting-dns' && (
              <Badge variant="warning" size="sm" className="gap-1"><ShieldCheck className="w-3 h-3" /> DNS pending</Badge>
            )}
            {stage === 'suspended' && <Badge variant="error" size="sm" className="gap-1"><Lock className="w-3 h-3" /> Suspended</Badge>}
            {stage === 'active' && <Badge variant="success" size="sm">Active</Badge>}
            {inst.requestedTier === 'institution' && inst.adminSetPrice !== undefined && (
              <Badge variant="default" size="sm" className="gap-1"><IndianRupee className="w-3 h-3" /> {formatPaise(inst.adminSetPrice)}</Badge>
            )}
          </div>
          {inst.emailDomains.length > 0 && (
            <p className="text-xs text-textSecondary mt-1">{inst.emailDomains.join(', ')}</p>
          )}
          {inst.pointOfContact && (
            <p className="text-xs text-textSecondary mt-0.5">{inst.pointOfContact.name} · {inst.pointOfContact.email}</p>
          )}
          {stage === 'awaiting-submission' && inst.enrollmentToken && (
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(`${window.location.origin}/institute-onboarding/${inst.enrollmentToken}`).then(
                () => toast.success('Link copied'), () => toast.error('Could not copy — copy it manually')
              )}
              className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <Copy className="w-3 h-3" /> Copy enrollment link
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {inst.submittedAt && (
            <Button size="sm" variant="ghost" onClick={() => onDetails(inst)} className="gap-1.5">
              <Info className="w-3.5 h-3.5" /> Details
            </Button>
          )}
          {stage === 'awaiting-price' && onPrice && (
            <Button size="sm" onClick={() => onPrice(inst)} className="gap-1.5">
              <CreditCard className="w-3.5 h-3.5" /> Set Price & Approve
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-textSecondary">{label}</dt>
      <dd className="text-text">{value || '—'}</dd>
    </div>
  );
}

function IdFormatDetail({ label, format }: { label: string; format?: IdFormat }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-textSecondary">{label}</dt>
      <dd className="text-text">
        {format ? `${format.mask} (e.g. ${format.example})` : '—'}
      </dd>
    </div>
  );
}

function formatCountRange(range?: CountRange): string | undefined {
  if (!range) return undefined;
  return `${range.min.toLocaleString()}–${range.max.toLocaleString()}`;
}
