import { useEffect, useState } from 'react';
import { Bell, Save, Loader2, Mail, Lock } from 'lucide-react';
import { api } from '../../utils/api';
import { useApiQuery, useApiMutation } from '../../hooks/api/useApiQuery';
import { queryKeys, staleTimes } from '../../lib/queryKeys';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/layout/PageHeader';
import { DashboardPageSkeleton } from '../../components/common/DashboardSkeletons';
import { useInstituteScope, useDefaultInstituteSelection, InstituteScopeProvider } from '../../hooks/useInstituteScope';
import { useActiveInstitutes } from '../../hooks/useActiveInstitutes';
import { InstituteSelect } from '../../components/admin/InstituteSelect';

type ChannelRule = { inApp: boolean; email: boolean; lockInApp?: boolean; lockEmail?: boolean };

interface EmailVolume {
  monthly: Array<{ month: string; count: number }>;
  currentMonth: number;
}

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
}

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
    blurb: 'Scheduling, attendance, and minutes. Email is off by default to save Resend volume.',
    events: [
      { key: 'meeting.scheduled', title: 'Meeting scheduled', when: 'A meeting is placed on the calendar.' },
      { key: 'meeting.edited', title: 'Meeting updated', when: 'Time or details change.' },
      { key: 'meeting.cancelled', title: 'Meeting cancelled', when: 'A meeting is cancelled.' },
      { key: 'meeting-request.received', title: 'Meeting request received', when: 'A student asks for a meeting.' },
      { key: 'meeting-request.confirmed', title: 'Meeting request confirmed', when: 'Faculty confirms a request.' },
      { key: 'meeting-request.declined', title: 'Meeting request declined', when: 'A request is declined.' },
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
    blurb: 'Payment failures stay on email and in the portal. Receipts are in-app unless you turn email on.',
    events: [
      { key: 'billing.payment-failed', title: 'Payment failed', when: 'A scheduled charge fails. Locked on.' },
      { key: 'billing.suspended', title: 'Access locked', when: 'Grace ends and the institute is locked. Locked on.' },
      { key: 'billing.access-ending-soon', title: 'Access ending soon', when: 'Last seven days of a scheduled cancel. Locked on.' },
      { key: 'billing.access-revoked-dns', title: 'Access ended — DNS', when: 'Unverified domain at cycle end. Locked on.' },
      { key: 'billing.access-revoked-payment-method', title: 'Access ended — payment method', when: 'No usable payment method at cycle end. Locked on.' },
      { key: 'billing.data-purged', title: 'Academic data removed', when: 'The one-month hold ended. Locked on.' },
      { key: 'billing.payment-succeeded', title: 'Payment received', when: 'A charge succeeded. Invoice is already on Billing.' },
      { key: 'billing.upcoming-renewal', title: 'Upcoming renewal', when: 'Reminder before the next charge.' },
      { key: 'billing.subscription-cancelled', title: 'Subscription ended', when: 'The paid cycle finished after a cancel.' },
      { key: 'billing.subscription-continued', title: 'Subscription continued', when: 'They authorized Autopay during a scheduled cancel.' },
      { key: 'billing.resume-link', title: 'Resume payment link', when: 'The restore link itself. Email only.' },
    ],
  },
  {
    id: 'enrollment',
    title: 'Enrollment',
    blurb: 'OTP and payment links are email-only — there is no inbox yet.',
    events: [
      { key: 'onboarding.email-otp', title: 'Email verification code', when: 'POC confirms their email. Email only.' },
      { key: 'enrollment.payment-link', title: 'Payment link', when: 'Institution tier is priced. Email only.' },
      { key: 'enrollment.resume-link', title: 'Resume enrollment link', when: 'They can return to an unfinished form. Email only.' },
      { key: 'enrollment.welcome', title: 'Welcome after DNS', when: 'The institute unlocks after domain verification.' },
    ],
  },
  {
    id: 'deadlines',
    title: 'Deadlines & carry-forward',
    blurb: 'Window reminders and continuation requests.',
    events: [
      { key: 'reminder.deadline', title: 'Deadline reminder', when: 'A submission window is closing.' },
      { key: 'extension.decided', title: 'Extension decided', when: 'A group-size extension is approved or declined.' },
      { key: 'carry-forward.received', title: 'Continuation received', when: 'A carry-forward request arrives.' },
      { key: 'carry-forward.approved', title: 'Continuation approved', when: 'A carry-forward is approved.' },
      { key: 'carry-forward.declined', title: 'Continuation declined', when: 'A carry-forward is declined.' },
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
    { staleTime: staleTimes.standard }
  );
  const volume = volumeQuery.data ?? null;
  const loading = channelsQuery.isLoading;

  const [channels, setChannels] = useState<Record<string, ChannelRule>>({});
  const [dirty, setDirty] = useState(false);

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

  const known = new Set(EVENT_GROUPS.flatMap((g) => g.events.map((e) => e.key)));
  const otherKeys = Object.keys(channels).filter((k) => !known.has(k)).sort();

  const switchInstitute = (id: string) => {
    setInstituteId(id);
    setDirty(false);
  };

  const switchInstituteAction = isAdminScope ? (
    <InstituteSelect institutes={institutes} value={instituteId} onChange={switchInstitute} />
  ) : undefined;

  if (!instituteId) {
    if (institutesLoading) return <DashboardPageSkeleton />;
    return (
      <>
        <PageHeader title="Notifications" icon={<Bell className="w-6 h-6" />} />
        <div className="lg:px-6 lg:pb-6">
          <div className="mx-auto max-w-6xl">
            <EmptyState
              variant="empty"
              title="No active institutes yet"
              description="Approve an institute enrolment request first — see Institute Enrolments."
            />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Choose what lands in the portal and what also sends email. Billing failures and one-time links cannot be turned off."
        icon={<Bell className="w-6 h-6" />}
        mobileAction={
          <Button onClick={save} disabled={!dirty || saving} size="icon" aria-label="Save">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          </Button>
        }
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden md:block">{switchInstituteAction}</div>
            <Button onClick={save} disabled={!dirty || saving} className="hidden md:flex gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
            </Button>
          </div>
        }
      />

      <div className="lg:px-6 lg:pb-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex md:hidden">{switchInstituteAction}</div>
          {volume && (
            <div className="inline-flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2">
              <Mail className="h-4 w-4 shrink-0 text-chart-3" />
              <span className="text-sm font-semibold tabular-nums text-text">{volume.currentMonth.toLocaleString()}</span>
              <span className="text-sm text-textSecondary">emails sent this month</span>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-textSecondary">Loading…</div>
          ) : channelsQuery.isError ? (
            <EmptyState
              variant="error"
              title="Couldn't load notification settings"
              description="Something went wrong while fetching channels."
              action={<Button onClick={() => channelsQuery.refetch()}>Retry</Button>}
            />
          ) : (
            <div className="space-y-5">
              {EVENT_GROUPS.map((group) => {
                const rows = group.events.filter((e) => channels[e.key]);
                if (rows.length === 0) return null;
                return (
                  <section key={group.id} className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{group.title}</p>
                    <p className="mt-2 text-sm text-textSecondary">{group.blurb}</p>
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
                  </section>
                );
              })}
              {otherKeys.length > 0 && (
                <section className="rounded-lg border border-border bg-surface p-5 sm:p-6">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Other</p>
                  <p className="mt-2 text-sm text-textSecondary">Events without a dedicated group.</p>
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
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </>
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
