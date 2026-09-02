import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Save, Loader2, Mail, Lock, ChevronDown, Maximize2, Minimize2, AlertTriangle, Server, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Checkbox } from '../../components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { AdminPageBody, PageEmptyRegion, PageRoot } from '../../components/layout/PageEmptyRegion';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../components/admin/InstituteSelect';
import { cn } from '../../lib/utils';

type ChannelRule = { inApp: boolean; email: boolean; lockInApp?: boolean; lockEmail?: boolean };

interface EmailVolume {
  monthly: Array<{ month: string; count: number }>;
  currentMonth: number;
  failedCurrentMonth: number;
  /** Which adapter is actually live right now (emailAdapter.ts) — there's no
   * automatic SES->Resend fallback, so this is how a flipped-and-forgotten
   * EMAIL_PROVIDER override (or SES misconfiguration falling back to
   * log-only) gets noticed here instead of staying invisible. */
  provider: 'ses' | 'resend' | 'log-only';
}

const PROVIDER_LABEL: Record<EmailVolume['provider'], string> = {
  ses: 'Amazon SES',
  resend: 'Resend',
  'log-only': 'Log-only — no provider configured',
};

/** GET/PUT /admin/email-provider — the no-redeploy switch (emailAdapter.ts's
 * getEmailAdapter() precedence: this DB override beats EMAIL_PROVIDER beats
 * auto-detection). `override` is the admin's stored choice (null = none,
 * i.e. "Auto"); `live` is what's actually resolved right now, which can
 * differ from `override` if the chosen provider's credentials aren't
 * actually configured on Render (falls back to log-only). */
interface EmailProviderState {
  override: 'ses' | 'resend' | null;
  live: EmailVolume['provider'];
}

/** Radix's Select rejects an empty-string item value, so "no override" is
 * represented as this sentinel on the wire between the control and the API
 * call, not sent to the backend as a literal string. */
const AUTO_VALUE = 'auto';

interface EventMeta {
  key: string;
  title: string;
  when: string;
}

interface EventGroup {
  id: string;
  title: string;
  blurb: string;
  events: EventMeta[];
  /** These events only ever fire during the pre-account enrollment funnel that global admin
   * runs (link generation, pricing, DNS review) — an institute-admin has nothing to configure
   * here, so the group is only shown when a global admin is viewing this institute. */
  hiddenForInstituteAdmin?: boolean;
}

/** Never shown on this per-institute page, for either role: 'generic'/'system.test' are internal
 * fallbacks with no meaningful end-user setting, and the two resume/export-request keys notify
 * ColabHub's own global admins (not any institute) and are locked email + in-app in channelPolicy.ts
 * (FORCED_BOTH) — there is nothing to configure, so showing them here would only mislead. */
const HIDDEN_ALWAYS = new Set(['generic', 'system.test', 'billing.resume-requested', 'billing.export-requested']);

const EVENT_GROUPS: EventGroup[] = [
  {
    id: 'applications',
    title: 'Applications',
    blurb: 'When a student applies, is accepted, rejected, or a join request changes.',
    events: [
      { key: 'application.submitted', title: 'Application submitted', when: 'A student submits an application.' },
      { key: 'application.received', title: 'Application received', when: 'Faculty is notified of a new application.' },
      { key: 'application.accepted', title: 'Application accepted', when: 'A student is accepted onto a project.' },
      { key: 'application.rejected', title: 'Application declined', when: 'An application is declined.' },
      { key: 'application.released', title: 'Application released', when: 'A seat is released back to the pool.' },
      { key: 'application.revoked', title: 'Application revoked', when: 'An acceptance is withdrawn.' },
      { key: 'join-request.received', title: 'Join request received', when: 'Someone asks to join a group.' },
      { key: 'join-request.accepted', title: 'Join request accepted', when: 'A join request is approved.' },
      { key: 'join-request.declined', title: 'Join request declined', when: 'A join request is declined.' },
      { key: 'group.member-joined', title: 'Member joined group', when: 'A student is added to a group.' },
      { key: 'group.dissolved', title: 'Group dissolved', when: 'A group is closed.' },
    ],
  },
  {
    id: 'meetings',
    title: 'Meetings',
    blurb: 'Scheduling, attendance, and minutes. Email is off by default to save send volume.',
    events: [
      { key: 'meeting.scheduled', title: 'Meeting scheduled', when: 'A meeting is placed on the calendar.' },
      { key: 'meeting.edited', title: 'Meeting updated', when: 'Time or details change.' },
      { key: 'meeting.cancelled', title: 'Meeting cancelled', when: 'A meeting is cancelled.' },
      { key: 'meeting.scheduled-internal', title: 'Internal meeting scheduled', when: 'A group schedules its own internal meeting.' },
      { key: 'meeting.edited-internal', title: 'Internal meeting updated', when: 'An internal group meeting is rescheduled.' },
      { key: 'meeting.ended-internal', title: 'Internal meeting ended', when: 'A group member marks an internal meeting as ended.' },
      { key: 'meeting-request.received', title: 'Meeting request received', when: 'A student asks for a meeting.' },
      { key: 'meeting-request.confirmed', title: 'Meeting request confirmed', when: 'Faculty confirms a request.' },
      { key: 'meeting-request.declined', title: 'Meeting request declined', when: 'A request is declined.' },
      { key: 'meeting-request.counter-proposed', title: 'Meeting time proposed', when: 'Faculty proposes a different time.' },
      { key: 'meeting-request.counter-accepted', title: 'Proposed time accepted', when: 'A student accepts the proposed time.' },
      { key: 'meeting-request.counter-declined', title: 'Proposed time declined', when: 'A student declines the proposed time.' },
      { key: 'meeting.reschedule-requested', title: 'Reschedule requested', when: 'A reschedule is requested for a confirmed meeting.' },
      { key: 'meeting.reschedule-approved', title: 'Reschedule approved', when: 'A reschedule request is approved.' },
      { key: 'meeting.reschedule-declined', title: 'Reschedule declined', when: 'A reschedule request is declined.' },
      { key: 'meeting.attendance-marked', title: 'Attendance marked', when: 'Attendance is recorded.' },
      { key: 'meeting.mom-submitted', title: 'Minutes submitted', when: 'Minutes of meeting are submitted.' },
      { key: 'meeting.mom-approved', title: 'Minutes approved', when: 'Minutes are signed off.' },
      { key: 'meeting.mom-rejected', title: 'Minutes returned', when: 'Minutes need revision.' },
    ],
  },
  {
    id: 'panels',
    title: 'Panels',
    blurb: 'Review-panel duty and published panel lists.',
    events: [
      { key: 'panel.duty-assigned', title: 'Panel duty assigned', when: 'A faculty member is assigned to a panel.' },
      { key: 'panel.duty-removed', title: 'Panel duty removed', when: 'A faculty member is taken off a panel.' },
      { key: 'panel.published-student', title: 'Panel published', when: 'Students can see their panel.' },
      { key: 'submission.report-submitted', title: 'Report submitted', when: 'A report is uploaded for review.' },
    ],
  },
  {
    id: 'billing',
    title: 'Billing',
    blurb: 'Every billing event emails and shows in the portal by default. Failures and lockouts are locked on; the rest you can turn down per institute.',
    events: [
      { key: 'billing.payment-succeeded', title: 'Payment received', when: 'A charge succeeded. The email carries the itemized invoice, also on Billing.' },
      { key: 'billing.payment-failed', title: 'Payment failed', when: 'A scheduled charge fails. Locked on.' },
      { key: 'billing.upcoming-renewal', title: 'Upcoming renewal', when: 'Reminder before the next charge.' },
      { key: 'billing.reactivated', title: 'Access restored', when: 'A payment succeeds after being overdue or locked.' },
      { key: 'billing.suspended', title: 'Access locked', when: 'Grace ends and the institute is locked. Locked on.' },
      { key: 'billing.access-ending-soon', title: 'Access ending soon', when: 'Last seven days of a scheduled cancel. Locked on.' },
      { key: 'billing.subscription-continued', title: 'Subscription continued', when: 'They authorized Autopay during a scheduled cancel.' },
      { key: 'billing.subscription-cancelled', title: 'Subscription ended', when: 'The paid cycle finished after a cancel.' },
      { key: 'billing.subscription-completed', title: 'Cycle limit reached', when: 'The subscription hit its maximum renewal count.' },
      { key: 'billing.dns-unverified-ending', title: 'Ending — DNS unverified', when: 'The paid cycle is ending with domain verification still incomplete.' },
      { key: 'billing.access-revoked-dns', title: 'Access ended — DNS', when: 'Unverified domain at cycle end. Locked on.' },
      { key: 'billing.payment-method-removed', title: 'Payment method removed', when: 'The method on file was removed mid-cycle.' },
      { key: 'billing.access-revoked-payment-method', title: 'Access ended — payment method', when: 'No usable payment method at cycle end. Locked on.' },
      { key: 'billing.data-purged', title: 'Academic data removed', when: 'The one-month hold ended. Locked on.' },
      { key: 'billing.resume-link', title: 'Resume payment link', when: 'The restore link itself. Email only.' },
    ],
  },
  {
    id: 'enrollment',
    title: 'Enrollment',
    blurb: 'The pre-account signup funnel — link, OTP, pricing, and DNS welcome. Global admin runs this; nothing here is configurable.',
    hiddenForInstituteAdmin: true,
    events: [
      { key: 'onboarding.email-otp', title: 'Email verification code', when: 'POC confirms their email. Email only.' },
      { key: 'enrollment.payment-link', title: 'Payment link', when: 'Institution tier is priced. Email only.' },
      { key: 'enrollment.resume-link', title: 'Resume enrollment link', when: 'They can return to an unfinished form. Email only.' },
      { key: 'enrollment.welcome', title: 'Welcome after DNS', when: 'The institute unlocks after domain verification.' },
    ],
  },
  {
    id: 'deadlines',
    title: 'Deadlines & windows',
    blurb: 'Window openings and closings, deadline reminders, and continuation requests.',
    events: [
      { key: 'window.opened', title: 'Window opened', when: 'A track’s proposal, application, submission, or assessment window opens (or reopens) — sent only to that window’s applicable audience.' },
      { key: 'window.closed', title: 'Window closed', when: 'That window closes — same targeted audience.' },
      { key: 'window.reschedule', title: 'Window deadline changed', when: 'An open window’s end time is edited to another time.' },
      { key: 'reminder.deadline', title: 'Deadline reminder', when: 'A submission window is closing.' },
      { key: 'extension.decided', title: 'Extension decided', when: 'A group-size extension is approved or declined.' },
      { key: 'carry-forward.received', title: 'Continuation received', when: 'A carry-forward request arrives.' },
      { key: 'carry-forward.member-notified', title: 'Continuation involves you', when: 'A teammate requests carry-forward on a project you worked on.' },
      { key: 'carry-forward.approved', title: 'Continuation approved', when: 'A carry-forward is approved.' },
      { key: 'carry-forward.declined', title: 'Continuation declined', when: 'A carry-forward is declined.' },
      { key: 'carry-forward.member-dropped', title: 'Not carried forward', when: 'A teammate is left out of a carry-forward.' },
    ],
  },
  {
    id: 'account',
    title: 'Account',
    blurb: 'One-time messages tied to a user’s account setup.',
    events: [
      { key: 'user.onboarding-complete', title: 'Onboarding complete', when: 'A user finishes the setup wizard — sent once, to that user.' },
    ],
  },
];

export function NotificationChannelsPage() {
  return (
    <InstituteScopeProvider storageKey="notification-channels">
      <NotificationChannelsPageInner />
    </InstituteScopeProvider>
  );
}

function NotificationChannelsPageInner() {
  const scope = useInstituteScope();
  const { instituteId, setInstituteId, isAdminScope } = scope;
  const { institutes, loading: institutesLoading } = useActiveInstitutes(isAdminScope);
  useDefaultInstituteSelection(scope, institutes, institutesLoading);

  const channelsQuery = useApiQuery<{ channels: Record<string, ChannelRule> }>(
    queryKeys.admin.notificationChannels(instituteId),
    () => api.get('/admin/notification-channels', { instituteId }),
    { staleTime: staleTimes.config, enabled: !!instituteId }
  );
  const volumeQuery = useApiQuery<EmailVolume>(
    queryKeys.admin.emailVolume(),
    () => api.get('/admin/email-volume'),
    { staleTime: staleTimes.standard, enabled: isAdminScope }
  );
  const volume = volumeQuery.data ?? null;
  const loading = channelsQuery.isLoading;

  const providerQuery = useApiQuery<EmailProviderState>(
    queryKeys.admin.emailProvider(),
    () => api.get('/admin/email-provider'),
    { staleTime: staleTimes.live, enabled: isAdminScope } // a control surface another admin/tab may have just changed
  );
  const opsToolbarLoading = isAdminScope && (volumeQuery.isLoading || providerQuery.isLoading);
  const opsToolbarReady = isAdminScope && !!volume && !!providerQuery.data;
  const setProviderMutation = useApiMutation<EmailProviderState, { provider: 'ses' | 'resend' | null }>(
    (vars) => api.put('/admin/email-provider', vars),
    {
      invalidates: [queryKeys.admin.emailProvider(), queryKeys.admin.emailVolume()],
      onSuccess: (data) => {
        toast.success(
          data.override === null
            ? 'Email provider set to Auto'
            : `Email provider forced to ${PROVIDER_LABEL[data.override]}`
        );
      },
    }
  );
  // Tracks which of the three test-email buttons is in flight, since they all share one mutation
  // instance — without this, testEmailMutation.isPending going true for a "Test bounce" click would
  // also spin the "Send test email" button's own icon (it was the only one rendering one at all).
  const [testEmailKind, setTestEmailKind] = useState<'self' | 'bounce' | 'complaint' | null>(null);
  const testEmailMutation = useApiMutation<{ to: string; provider: EmailVolume['provider']; status: string; errors: string[] }, { to?: string }>(
    (vars) => api.post('/admin/test-email', vars),
    {
      invalidates: [queryKeys.admin.emailVolume()],
      errorToast: false,
      onSettled: () => setTestEmailKind(null),
      onSuccess: (data) => {
        if (data.status === 'failed' || data.errors.length > 0) {
          toast.error(`Test email failed via ${PROVIDER_LABEL[data.provider]}: ${data.errors[0] ?? 'unknown error'}`);
          return;
        }
        // AWS's mailbox simulator addresses accept the send immediately (so this always reports
        // "sent"), then generate the actual bounce/complaint event asynchronously via SNS a few
        // seconds later — there's nowhere in this UI to watch that arrive yet, so point at logs.
        const isSimulator = data.to.endsWith('@simulator.amazonses.com');
        toast.success(
          isSimulator
            ? `Sent to ${data.to} via ${PROVIDER_LABEL[data.provider]} — check Render's logs in ~10-30s for the SNS bounce/complaint event`
            : `Test email sent to ${data.to} via ${PROVIDER_LABEL[data.provider]} — check that inbox`
        );
      },
      onError: (err) => toast.error(err.message || 'Could not send test email'),
    }
  );

  // "Is MSG91 up" check — sends a real SMS to an admin-supplied number, straight
  // through the SMS adapter (POST /admin/test-sms-otp), bypassing the OTP ladder.
  const [showSmsTest, setShowSmsTest] = useState(false);
  const [smsCountryCode, setSmsCountryCode] = useState(() => {
    try {
      const v = localStorage.getItem('adminMobileCountryCode');
      if (v && /^\+\d{1,4}$/.test(v)) return v;
    } catch { /* ignore */ }
    return '+91';
  });
  const [smsNumber, setSmsNumber] = useState('');
  const testSmsMutation = useApiMutation<
    { phoneE164: string; mode: 'msg91' | 'log-only'; accepted: boolean; requestId: string | null; error: string | null },
    { countryCode: string; number: string }
  >(
    (vars) => api.post('/admin/test-sms-otp', vars),
    {
      errorToast: false,
      onSuccess: (data) => {
        if (data.mode === 'log-only') {
          toast.warning('SMS adapter is in log-only mode — MSG91 is not configured on the server');
        } else if (data.accepted) {
          toast.success(`MSG91 accepted the test SMS to ${data.phoneE164}${data.requestId ? ` (req ${data.requestId})` : ''} — check that phone`);
        } else {
          toast.error(`MSG91 rejected it: ${data.error ?? 'unknown error'}`);
        }
      },
      onError: (err) => toast.error(err.message || 'Could not send test SMS'),
    }
  );

  const [channels, setChannels] = useState<Record<string, ChannelRule>>({});
  const [dirty, setDirty] = useState(false);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [allExpanded, setAllExpanded] = useState(false);

  useEffect(() => {
    if (channelsQuery.data && !dirty) {
      setChannels(channelsQuery.data.channels ?? {});
    }
  }, [channelsQuery.data, dirty]);

  const toggle = (key: string, channel: 'inApp' | 'email') => {
    const row = channels[key];
    if (!row) return;
    if (channel === 'inApp' && row.lockInApp) return;
    if (channel === 'email' && row.lockEmail) return;
    setChannels((prev) => ({ ...prev, [key]: { ...prev[key], [channel]: !prev[key][channel] } }));
    setDirty(true);
  };

  const saveMutation = useApiMutation<{ channels: Record<string, ChannelRule> }, Record<string, ChannelRule>>(
    (payload) => api.put(
      `/admin/notification-channels${instituteId ? `?instituteId=${instituteId}` : ''}`,
      { channels: payload }
    ),
    {
      successMessage: 'Notification settings saved',
      invalidates: [queryKeys.admin.notificationChannels(instituteId)],
      onSuccess: () => {
        setDirty(false);
      },
    }
  );
  const save = () => saveMutation.mutate(channels);
  const saving = saveMutation.isPending;

  const visibleGroups = EVENT_GROUPS.filter((g) => isAdminScope || !g.hiddenForInstituteAdmin);
  const known = new Set(EVENT_GROUPS.flatMap((g) => g.events.map((e) => e.key)));
  const otherKeys = Object.keys(channels).filter((k) => !known.has(k) && !HIDDEN_ALWAYS.has(k)).sort();

  const toggleGroup = (id: string) => {
    setAllExpanded(false);
    setOpenGroupId((prev) => (prev === id ? null : id));
  };
  const toggleExpandAll = () => {
    setAllExpanded((prev) => !prev);
    setOpenGroupId(null);
  };

  const switchInstitute = (id: string) => {
    setInstituteId(id);
    setDirty(false);
    setOpenGroupId(null);
    setAllExpanded(false);
  };

  const switchInstituteAction = isAdminScope ? (
    institutesLoading ? (
      <SkeletonChip tall className="w-full sm:w-[220px]" />
    ) : (
      <InstituteSelect institutes={institutes} value={instituteId} onChange={switchInstitute} />
    )
  ) : undefined;

  const canEditChannels = !!instituteId;

  return (
    <PageRoot>
      <PageHeader
        title="Notifications"
        icon={<Bell className="w-6 h-6" />}
        iconVariant="bare"
        mobileAction={
          canEditChannels ? (
            loading ? (
              <SkeletonChip tall className="w-10 shrink-0 rounded-lg" />
            ) : (
              <Button onClick={save} disabled={!dirty || saving} size="icon" className="h-10 w-10" aria-label="Save">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              </Button>
            )
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden md:block">{switchInstituteAction}</div>
            {canEditChannels && (
              loading ? (
                <SkeletonChip tall className="hidden w-[5.25rem] md:block" />
              ) : (
                <Button onClick={save} disabled={!dirty || saving} size="md" className="hidden md:flex gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
                </Button>
              )
            )}
          </div>
        }
      />

      <AdminPageBody fill className="space-y-6">
          <div className="flex md:hidden">{switchInstituteAction}</div>
          <NotificationOpsToolbar
            isAdminScope={isAdminScope}
            opsToolbarLoading={opsToolbarLoading}
            opsToolbarReady={opsToolbarReady}
            volume={volume}
            providerState={providerQuery.data}
            onProviderChange={(provider) => setProviderMutation.mutate({ provider })}
            isProviderSaving={setProviderMutation.isPending}
            testEmailKind={testEmailKind}
            testEmailMutation={testEmailMutation}
            onTestEmailSelf={() => { setTestEmailKind('self'); testEmailMutation.mutate({}); }}
            onTestEmailBounce={() => { setTestEmailKind('bounce'); testEmailMutation.mutate({ to: 'bounce@simulator.amazonses.com' }); }}
            onTestEmailComplaint={() => { setTestEmailKind('complaint'); testEmailMutation.mutate({ to: 'complaint@simulator.amazonses.com' }); }}
            showSmsTest={showSmsTest}
            onShowSmsTest={setShowSmsTest}
            smsCountryCode={smsCountryCode}
            onSmsCountryCodeChange={setSmsCountryCode}
            smsNumber={smsNumber}
            onSmsNumberChange={setSmsNumber}
            testSmsMutation={testSmsMutation}
            expandAllAction={
              canEditChannels && !loading && !channelsQuery.isError ? (
                <Button variant="outline" size="sm" onClick={toggleExpandAll} className="gap-2">
                  {allExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {allExpanded ? 'Collapse all' : 'Expand all'}
                </Button>
              ) : canEditChannels && loading ? (
                <SkeletonChip className="w-[7.5rem]" />
              ) : null
            }
          />

          {!canEditChannels ? (
            institutesLoading ? (
              <div className="py-12 text-center text-textSecondary">Loading…</div>
            ) : (
              <PageEmptyRegion variant="belowHeader" className="flex-1">
                <EmptyState
                  variant="empty"
                  title="No active institutes yet"
                  description="Approve an institute enrolment request first — see Institute Enrolments."
                />
              </PageEmptyRegion>
            )
          ) : loading ? (
            <div className="py-12 text-center text-textSecondary">Loading…</div>
          ) : channelsQuery.isError ? (
            <PageEmptyRegion variant="belowHeader" className="flex-1">
              <EmptyState
                variant="error"
                title="Couldn't load notification settings"
                description="Something went wrong while fetching channels."
                action={<Button onClick={() => channelsQuery.refetch()}>Retry</Button>}
              />
            </PageEmptyRegion>
          ) : (
            <div className="space-y-3">
              {visibleGroups.map((group) => {
                const rows = group.events.filter((e) => channels[e.key]);
                if (rows.length === 0) return null;
                const isOpen = allExpanded || openGroupId === group.id;
                return (
                  <CollapsibleSection
                    key={group.id}
                    title={group.title}
                    blurb={group.blurb}
                    count={rows.length}
                    isOpen={isOpen}
                    onToggle={() => toggleGroup(group.id)}
                  >
                    <ul className="mt-5 divide-y divide-border">
                      {rows.map((event) => (
                        <EventRow
                          key={event.key}
                          event={event}
                          rule={channels[event.key]}
                          onToggle={toggle}
                        />
                      ))}
                    </ul>
                  </CollapsibleSection>
                );
              })}
              {otherKeys.length > 0 && (
                <CollapsibleSection
                  title="Other"
                  blurb="Events without a dedicated group."
                  count={otherKeys.length}
                  isOpen={allExpanded || openGroupId === '__other__'}
                  onToggle={() => toggleGroup('__other__')}
                >
                  <ul className="mt-5 divide-y divide-border">
                    {otherKeys.map((key) => (
                      <EventRow
                        key={key}
                        event={{ key, title: humanizeKey(key), when: 'Fires when this event happens.' }}
                        rule={channels[key]}
                        onToggle={toggle}
                      />
                    ))}
                  </ul>
                </CollapsibleSection>
              )}
            </div>
          )}
      </AdminPageBody>
    </PageRoot>
  );
}

function NotificationOpsToolbar({
  isAdminScope,
  opsToolbarLoading,
  opsToolbarReady,
  volume,
  providerState,
  onProviderChange,
  isProviderSaving,
  testEmailKind,
  testEmailMutation,
  onTestEmailSelf,
  onTestEmailBounce,
  onTestEmailComplaint,
  showSmsTest,
  onShowSmsTest,
  smsCountryCode,
  onSmsCountryCodeChange,
  smsNumber,
  onSmsNumberChange,
  testSmsMutation,
  expandAllAction,
}: {
  isAdminScope: boolean;
  opsToolbarLoading: boolean;
  opsToolbarReady: boolean;
  volume: EmailVolume | null;
  providerState: EmailProviderState | undefined;
  onProviderChange: (provider: 'ses' | 'resend' | null) => void;
  isProviderSaving: boolean;
  testEmailKind: 'self' | 'bounce' | 'complaint' | null;
  testEmailMutation: { isPending: boolean };
  onTestEmailSelf: () => void;
  onTestEmailBounce: () => void;
  onTestEmailComplaint: () => void;
  showSmsTest: boolean;
  onShowSmsTest: (open: boolean) => void;
  smsCountryCode: string;
  onSmsCountryCodeChange: (value: string) => void;
  smsNumber: string;
  onSmsNumberChange: (value: string) => void;
  testSmsMutation: { isPending: boolean; mutate: (vars: { countryCode: string; number: string }) => void };
  expandAllAction: ReactNode;
}) {
  if (!isAdminScope) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {opsToolbarLoading ? (
        <NotificationOpsToolbarSkeleton />
      ) : opsToolbarReady && volume && providerState ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-surface px-3">
            <Mail className="h-3.5 w-3.5 shrink-0 text-chart-3" />
            <span className="text-sm font-semibold tabular-nums text-text">{volume.currentMonth.toLocaleString()}</span>
            <span className="text-sm text-textSecondary">emails sent this month</span>
          </div>
          <EmailProviderControl
            state={providerState}
            onChange={onProviderChange}
            isSaving={isProviderSaving}
          />
          <Button
            variant="outline" size="sm" className="gap-2"
            onClick={onTestEmailSelf}
            disabled={testEmailMutation.isPending}
            title="Sends a real test email, through whichever provider is currently live, to your own account email"
          >
            {testEmailKind === 'self' && testEmailMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Send test email
          </Button>
          <Button
            variant="outline" size="sm" className="gap-2"
            onClick={onTestEmailBounce}
            disabled={testEmailMutation.isPending}
            title="Sends to AWS's SES mailbox simulator — generates a genuine hard-bounce SNS event without touching your real sending reputation. Only meaningful once SES is the live provider."
          >
            {testEmailKind === 'bounce' && testEmailMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test bounce
          </Button>
          <Button
            variant="outline" size="sm" className="gap-2"
            onClick={onTestEmailComplaint}
            disabled={testEmailMutation.isPending}
            title="Sends to AWS's SES mailbox simulator — generates a genuine spam-complaint SNS event without touching your real sending reputation. Only meaningful once SES is the live provider."
          >
            {testEmailKind === 'complaint' && testEmailMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Test complaint
          </Button>
          {!showSmsTest ? (
            <Button
              variant="outline" size="sm" className="gap-2"
              onClick={() => onShowSmsTest(true)}
              title="Sends a real SMS with a throwaway code to a number you enter, straight through MSG91 — a quick way to confirm SMS OTP delivery is working. Does not affect anyone's verification state."
            >
              <Send className="h-3.5 w-3.5" />
              Test SMS
            </Button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-1.5 py-1">
              <Input
                className="h-7 w-14 text-center text-sm"
                value={smsCountryCode}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d+]/g, '');
                  onSmsCountryCodeChange(v.startsWith('+') ? v : `+${v}`);
                }}
                aria-label="Country code"
              />
              <Input
                className="h-7 w-36 text-sm"
                inputMode="numeric"
                placeholder="mobile number"
                value={smsNumber}
                onChange={(e) => onSmsNumberChange(e.target.value.replace(/\D/g, '').slice(0, 15))}
              />
              <Button
                size="sm" className="h-7 gap-1.5"
                onClick={() => testSmsMutation.mutate({ countryCode: smsCountryCode, number: smsNumber })}
                disabled={testSmsMutation.isPending || !/^\+\d{1,4}$/.test(smsCountryCode) || !/^\d{6,15}$/.test(smsNumber)}
              >
                {testSmsMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send
              </Button>
              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => onShowSmsTest(false)}>Cancel</Button>
            </div>
          )}
          {volume.failedCurrentMonth > 0 && (
            <div className="inline-flex h-8 items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3" title="Emails that failed to send this month — check Render logs for the reason">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
              <span className="text-sm font-semibold tabular-nums text-warning">{volume.failedCurrentMonth.toLocaleString()}</span>
              <span className="text-sm text-warning">failed this month</span>
            </div>
          )}
        </div>
      ) : (
        <div />
      )}
      {expandAllAction}
    </div>
  );
}

function CollapsibleSection({
  title, blurb, count, isOpen, onToggle, children,
}: {
  title: string;
  blurb: string;
  count: number;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-4 p-5 text-left sm:p-6"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{title}</p>
          <p className={`mt-2 text-sm text-textSecondary ${isOpen ? '' : 'line-clamp-1'}`}>{blurb}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-xs font-medium text-textSecondary">{count} event{count === 1 ? '' : 's'}</span>
          <motion.span animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
            <ChevronDown className="h-4 w-4 text-textSecondary" />
          </motion.span>
        </div>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function EventRow({
  event, rule, onToggle,
}: {
  event: EventMeta;
  rule: ChannelRule;
  onToggle: (key: string, channel: 'inApp' | 'email') => void;
}) {
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-base font-medium text-text" title={event.key}>{event.title}</p>
        <p className="mt-0.5 text-sm text-textSecondary">{event.when}</p>
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <ChannelToggle
          label="In portal"
          checked={rule.inApp}
          locked={!!rule.lockInApp}
          onChange={() => onToggle(event.key, 'inApp')}
        />
        <ChannelToggle
          label="Email"
          checked={rule.email}
          locked={!!rule.lockEmail}
          onChange={() => onToggle(event.key, 'email')}
        />
      </div>
    </li>
  );
}

function ChannelToggle({
  label, checked, locked, onChange,
}: {
  label: string;
  checked: boolean;
  locked: boolean;
  onChange: () => void;
}) {
  return (
    <label className={`flex items-center gap-2 text-sm ${locked ? 'text-textSecondary' : 'text-text'}`}>
      <Checkbox checked={checked} disabled={locked} onCheckedChange={() => { if (!locked) onChange(); }} />
      <span>{label}</span>
      {locked && <Lock className="h-3.5 w-3.5" aria-label="Locked" />}
    </label>
  );
}

function humanizeKey(key: string): string {
  const last = key.split('.').pop() ?? key;
  return last.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Glassy pulse chip — same treatment as the sidebar institute name placeholder. */
function SkeletonChip({ className, tall = false }: { className?: string; tall?: boolean }) {
  return (
    <div
      className={cn(
        tall ? 'h-10' : 'h-8',
        'rounded-md border border-border bg-black/5 animate-pulse dark:bg-white/10',
        className,
      )}
      aria-hidden
    />
  );
}

function NotificationOpsToolbarSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy="true" aria-label="Loading email controls">
      <SkeletonChip className="w-[14rem]" />
      <SkeletonChip className="w-[11rem]" />
      <SkeletonChip className="w-[7.75rem]" />
      <SkeletonChip className="w-[6.5rem]" />
      <SkeletonChip className="w-[7.5rem]" />
    </div>
  );
}

/**
 * The no-redeploy provider switch (see GET/PUT /admin/email-provider and
 * emailAdapter.ts's getEmailAdapter()). Auto = no DB override, defers to
 * Render's EMAIL_PROVIDER env var / auto-detection — the normal state.
 * Forcing SES or Resend here takes effect on the very next email sent —
 * emailAdapter.ts reads this uncached, precisely so the switch is instant
 * on every server instance, not just whichever one served this PUT. No
 * Render redeploy and no service restart, so it's safe to flip during peak
 * traffic.
 */
function EmailProviderControl({
  state, onChange, isSaving,
}: {
  state: EmailProviderState;
  onChange: (provider: 'ses' | 'resend' | null) => void;
  isSaving: boolean;
}) {
  const selectValue = state.override ?? AUTO_VALUE;
  // The admin's chosen override may not match what's actually resolving right now — e.g. forcing
  // SES with no AWS_SES_* credentials on Render falls back to log-only. Flag that mismatch rather
  // than let the dropdown quietly disagree with the "emails sent this month" number next to it.
  const mismatch = state.override !== null && state.override !== state.live;

  return (
    <div className="inline-flex items-center gap-2">
      <Select
        value={selectValue}
        disabled={isSaving}
        onValueChange={(v) => onChange(v === AUTO_VALUE ? null : (v as 'ses' | 'resend'))}
      >
        <SelectTrigger
          className={cn(
            'h-8 w-auto min-w-[11rem] gap-2 bg-surface text-sm shadow-sm focus-visible:ring-primary',
            mismatch && 'border-warning/30 bg-warning/10',
          )}
          title="Switches which provider sends email — takes effect immediately, no redeploy needed"
        >
          <div className="flex min-w-0 items-center gap-2">
            {mismatch ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />
            ) : (
              <Server className="h-3.5 w-3.5 shrink-0 text-textSecondary" />
            )}
            <SelectValue />
          </div>
        </SelectTrigger>
        <SelectContent align="start">
          <SelectItem value={AUTO_VALUE}>Auto (recommended)</SelectItem>
          <SelectItem value="ses">Force Amazon SES</SelectItem>
          <SelectItem value="resend">Force Resend</SelectItem>
        </SelectContent>
      </Select>
      {isSaving && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-textSecondary" />}
      {mismatch && (
        <span className="text-xs font-medium text-warning">Actually live: {PROVIDER_LABEL[state.live]}</span>
      )}
    </div>
  );
}
