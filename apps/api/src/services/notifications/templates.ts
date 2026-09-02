/**
 * Notification template registry (D17).
 * Every feature registers its templates here; sendNotification() renders by key.
 * Templates receive a flat data object and must escape user-provided values.
 */

import { renderBrandedEmail, emailButton } from './layout';

export interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
}

export type TemplateData = Record<string, string | number | boolean | undefined>;
export type TemplateRenderer = (data: TemplateData) => RenderedTemplate;

const templates = new Map<string, TemplateRenderer>();

export function registerTemplate(key: string, renderer: TemplateRenderer): void {
  if (templates.has(key)) {
    throw new Error(`Notification template already registered: ${key}`);
  }
  templates.set(key, renderer);
}

export function hasTemplate(key: string): boolean {
  return templates.has(key);
}

/** Every registered template key — drives the D19 channel-matrix admin UI (P8). */
export function listTemplateKeys(): string[] {
  return [...templates.keys()].sort();
}

export function renderTemplate(key: string, data: TemplateData): RenderedTemplate {
  const renderer = templates.get(key);
  if (!renderer) {
    throw new Error(`Unknown notification template: ${key}`);
  }
  return renderer(data);
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Meeting/reschedule templates receive raw ISO timestamps (callers pass
 * `.toISOString()` so the value round-trips cleanly through TemplateData's
 * string type) — this renders them human-readable wherever they're
 * interpolated into notification text, instead of leaking the ISO literal
 * (e.g. "2026-07-23T05:29:00.000Z") into what the user reads.
 */
function formatDateTime(value: TemplateData[string]): string {
  if (typeof value !== 'string') return String(value ?? '');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function formatDate(value: TemplateData[string]): string {
  if (typeof value !== 'string' || !value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function billingLinkHtml(url: unknown, label: string): string {
  if (!url) return '';
  return emailButton(String(url), label);
}

/** Institute name off a template's flat data bag, when present. */
function instituteOf(data: TemplateData): string | undefined {
  return typeof data.instituteName === 'string' && data.instituteName ? data.instituteName : undefined;
}

// ---------------------------------------------------------------------------
// Built-in templates
// ---------------------------------------------------------------------------

// Generic passthrough template — for one-off messages until a feature ships
// its dedicated template. data: { subject, message, instituteName? }
registerTemplate('generic', (data) => {
  const subject = String(data.subject ?? 'Notification');
  const message = String(data.message ?? '');
  return {
    subject,
    text: message,
    html: renderBrandedEmail({
      heading: subject,
      contentHtml: `<p style="margin:0;">${escapeHtml(message)}</p>`,
      instituteName: instituteOf(data),
    }),
  };
});

// Smoke-test template used by P0 verification and health checks.
registerTemplate('system.test', (data) => ({
  subject: 'Notification service test',
  text: `Notification service is wired correctly. Marker: ${data.marker ?? 'none'}`,
  html: renderBrandedEmail({
    heading: 'Notification service test',
    contentHtml: `<p style="margin:0;">Notification service is wired correctly. Marker: <strong>${escapeHtml(data.marker ?? 'none')}</strong></p>`,
  }),
}));

const TEST_EMAIL_PROVIDER_LABEL: Record<string, string> = {
  ses: 'Amazon SES',
  resend: 'Resend',
  'log-only': 'Log-only (no real provider configured — this message was never actually sent)',
};

// POST /admin/test-email (D17 SES migration) — email-only by construction (see channelPolicy.ts's
// EMAIL_ONLY set), since the whole point is verifying the live email provider actually delivers.
// "Triggered by" is deliberately worded to not read as the envelope sender — the actual From
// address is always EMAIL_FROM (e.g. ColabHub <notifications@colabhub.in>); this is only naming
// which admin clicked the button, which may well be a personal address used to log into ColabHub.
registerTemplate('admin.test-email', (data) => {
  const providerLabel = TEST_EMAIL_PROVIDER_LABEL[String(data.provider ?? '')] ?? String(data.provider ?? 'unknown');
  const lines = [
    `Provider: ${providerLabel}`,
    `Triggered by admin: ${data.triggeredBy ?? 'unknown'}`,
    `Sent at: ${data.sentAt ?? 'unknown'}`,
  ];
  return {
    subject: 'ColabHub test email',
    text: `This is a test email from ColabHub, sent to verify the email provider is working.\n\n${lines.join('\n')}`,
    html: renderBrandedEmail({
      heading: 'Test email',
      contentHtml:
        `<p style="margin:0 0 12px;">This is a test email from ColabHub, sent to verify the email provider is working.</p>`
        + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;">`
        + lines.map(l => {
          const [label, value] = l.split(/: (.+)/);
          return `<tr><td style="padding:2px 12px 2px 0;font-weight:600;">${escapeHtml(label)}</td><td style="padding:2px 0;">${escapeHtml(value ?? '')}</td></tr>`;
        }).join('')
        + `</table>`,
    }),
  };
});

// ---------------------------------------------------------------------------
// P3 — application phase templates
// ---------------------------------------------------------------------------

/** Compact factory for subject + single-paragraph body templates. */
function registerSimple(key: string, subject: (d: TemplateData) => string, body: (d: TemplateData) => string): void {
  registerTemplate(key, (data) => {
    const s = subject(data);
    const b = body(data);
    return {
      subject: s,
      text: b,
      html: renderBrandedEmail({
        heading: s,
        contentHtml: `<p style="margin:0;">${escapeHtml(b)}</p>`,
        instituteName: instituteOf(data),
      }),
    };
  });
}

registerSimple('application.accepted',
  d => `Application accepted: ${d.projectTitle}`,
  d => `Congratulations! Your application for "${d.projectTitle}" was accepted by ${d.facultyName}. Your project ID is ${d.projectCode}.`);

registerSimple('application.rejected',
  d => `Application update: ${d.projectTitle}`,
  d => `Your application for "${d.projectTitle}" was not accepted${d.reason ? ` — ${d.reason}` : '.'} You can apply to other projects within your application quota.`);

registerSimple('application.released',
  d => `Project no longer available: ${d.projectTitle}`,
  d => `The project "${d.projectTitle}" has been assigned to another applicant, so your application was released. Your application slot has been freed — you can apply to another project.`);

registerSimple('application.revoked',
  d => `Application withdrawn: ${d.projectTitle}`,
  d => `The application for "${d.projectTitle}" was withdrawn by ${d.actorName}.`);

registerSimple('application.submitted',
  d => `Application submitted: ${d.projectTitles}`,
  d => `${d.submitterName} submitted your group's application to ${d.projectTitles}.`);

registerSimple('application.received',
  d => `New application: ${d.projectTitle}`,
  d => `${d.applicantLabel} applied to "${d.projectTitle}". Review it from your applications page.`);

registerSimple('join-request.received',
  d => `Action needed: ${d.kindLabel}`,
  d => `${d.initiatorName} sent you a ${d.kindLabel}${d.groupName ? ` for group "${d.groupName}"` : ''}. Review it on your application page.`);

registerSimple('join-request.accepted',
  d => `Request accepted: ${d.kindLabel}`,
  d => `Your ${d.kindLabel} was accepted. ${d.detail ?? ''}`);

registerSimple('join-request.declined',
  d => `Request declined: ${d.kindLabel}`,
  d => `Your ${d.kindLabel} was declined${d.deciderName ? ` by ${d.deciderName}` : ''}.`);

registerSimple('group.member-joined',
  d => `New member in your group`,
  d => `${d.memberName} joined ${d.groupName ? `group "${d.groupName}"` : 'your group'}.`);

registerSimple('group.member-left',
  d => `A member left your group`,
  d => `${d.memberName} left ${d.groupName ? `group "${d.groupName}"` : 'your group'}.`);

registerSimple('group.member-removed',
  d => `You were removed from a group`,
  d => `${d.actorName ?? 'The group leader'} removed you from ${d.groupName ? `group "${d.groupName}"` : 'the group'}. You can join or form another group from your application page.`);

registerSimple('group.leadership-transferred',
  d => d.isNewLeader ? `You are now the group leader` : `Your group has a new leader`,
  d => d.isNewLeader
    ? `${d.actorName ?? 'The previous leader'} made you the leader of ${d.groupName ? `group "${d.groupName}"` : 'your group'}. You can now submit the application, manage members and respond to requests.`
    : `${d.newLeaderName} is now the leader of ${d.groupName ? `group "${d.groupName}"` : 'your group'}.`);

registerSimple('group.dissolved',
  d => `Your group was disbanded`,
  d => `${d.groupName ? `Group "${d.groupName}"` : 'Your group'} was disbanded by ${d.actorName}. You can restart your application from the application page.`);

registerSimple('extension.decided',
  d => `Group size extension ${d.approved ? 'approved' : 'rejected'}`,
  d => `Your group-size extension request for project "${d.projectTitle}" was ${d.approved ? `approved — the new member cap is ${d.newMaxSize}` : 'rejected'}${d.note ? `. Note: ${d.note}` : '.'}`);

registerSimple('meeting-request.received',
  d => `Meeting request from ${d.requesterName}`,
  d => `${d.requesterName}${d.groupName ? ` (group "${d.groupName}")` : ''} requested a meeting${d.purpose ? `: ${d.purpose}` : ''}. Confirm a slot from your dashboard.`);

registerSimple('meeting-request.confirmed',
  d => `Meeting confirmed`,
  d => `${d.facultyName} confirmed your meeting for ${formatDateTime(d.slot)}.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.declined',
  d => `Meeting request declined`,
  d => `${d.facultyName} declined your meeting request.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.counter-proposed',
  () => `Faculty proposed a new time`,
  d => `Your faculty proposed a different time: ${formatDateTime(d.slot)}. Review and accept or decline from your dashboard.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting-request.counter-accepted',
  () => `Proposed time accepted`,
  d => `The student accepted your proposed meeting time${d.slot ? `: ${formatDateTime(d.slot)}` : ''}.`);

registerSimple('meeting-request.counter-declined',
  () => `Proposed time declined`,
  d => `${d.requesterName} declined your proposed meeting time. The original request is now closed.`);

// ---------------------------------------------------------------------------
// P4 — meeting lifecycle templates
// ---------------------------------------------------------------------------

registerSimple('meeting.scheduled',
  () => `Meeting scheduled`,
  d => `${d.facultyName} scheduled a meeting for ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.edited',
  () => `Meeting updated`,
  d => `Your meeting was rescheduled to ${formatDateTime(d.meetingDate)} by the faculty.`);

registerSimple('meeting.cancelled',
  () => `Meeting cancelled`,
  d => `Your meeting was cancelled.${d.reason ? ` Reason: ${d.reason}` : ''}`);

registerSimple('meeting.scheduled-internal',
  () => `Internal group meeting scheduled`,
  d => `${d.schedulerName} scheduled an internal group meeting for ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.edited-internal',
  () => `Internal group meeting updated`,
  d => `Your internal group meeting was rescheduled to ${formatDateTime(d.meetingDate)}.`);

registerSimple('meeting.ended-internal',
  () => `Internal group meeting ended`,
  () => `A group member marked your internal meeting as ended.`);

registerSimple('meeting.reschedule-requested',
  () => `Reschedule request`,
  d => `${d.requesterName} requested to reschedule to ${formatDateTime(d.proposedSlot)}. Reason: ${d.reason}`);

registerSimple('meeting.reschedule-approved',
  () => `Reschedule approved`,
  d => `Your reschedule request was approved. New time: ${formatDateTime(d.meetingDate)}.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting.reschedule-declined',
  () => `Reschedule declined`,
  d => `Your reschedule request was declined. The meeting stays at its original time.${d.note ? ` Note: ${d.note}` : ''}`);

registerSimple('meeting.attendance-marked',
  () => `Meeting attendance recorded`,
  () => `Your faculty recorded attendance for the meeting. The group leader can now submit the MoM.`);

registerSimple('meeting.mom-submitted',
  () => `MoM submitted for review`,
  () => `A minutes-of-meeting submission is waiting for your review.`);

registerSimple('meeting.mom-approved',
  () => `MoM approved`,
  () => `Your minutes-of-meeting submission was approved and signed. The signed PDF is available on the meeting.`);

registerSimple('meeting.mom-rejected',
  () => `MoM needs changes`,
  d => `Your minutes-of-meeting submission was rejected: ${d.reason}. You can resubmit.`);

// ---------------------------------------------------------------------------
// P5 — submissions & grading templates
// ---------------------------------------------------------------------------

registerSimple('submission.report-submitted',
  d => `New submission: ${d.componentName}`,
  d => `A student report for "${d.componentName}" was submitted and is ready for grading.`);

// ---------------------------------------------------------------------------
// P6 — external evaluation panel templates
// ---------------------------------------------------------------------------

// Deliberately carries panel + date/slot only — no student list, no exact times.
registerSimple('panel.duty-assigned',
  d => `External evaluation duty: Panel ${d.panelNumber}`,
  d => `You have been assigned to external evaluation Panel ${d.panelNumber}${d.department ? ` (${d.department})` : ''}. Schedule: ${d.schedule}. Details are available on your dashboard.`);

registerSimple('panel.duty-removed',
  d => `Removed from Panel ${d.panelNumber}`,
  d => `You are no longer a member of external evaluation Panel ${d.panelNumber}.`);

registerSimple('panel.published-student',
  () => `External evaluation scheduled`,
  d => `Your external evaluation is scheduled on ${d.date} (${d.slot}) before Panel ${d.panelNumber}. Panel details are on your home page.`);

// ---------------------------------------------------------------------------
// P7 — carry-forward & project continuity templates (D6/D7)
// ---------------------------------------------------------------------------

registerSimple('carry-forward.received',
  d => `Continuation request: ${d.projectTitle}`,
  d => `${d.requesterName} wants to continue "${d.projectTitle}" as a ${d.targetTypeLabel} project in ${d.termLabel}. Review it on your applications page.`);

registerSimple('carry-forward.member-notified',
  d => `Continuation requested: ${d.projectTitle}`,
  d => `${d.requesterName} asked to continue "${d.projectTitle}" (which you worked on) into ${d.termLabel}. You'll be notified once ${d.facultyName} decides.`);

registerSimple('carry-forward.approved',
  d => `Carry-forward approved: ${d.projectTitle}`,
  d => `${d.facultyName} approved your continuation request. Your new project ID is ${d.projectCode}.`);

registerSimple('carry-forward.declined',
  d => `Carry-forward declined: ${d.projectTitle}`,
  d => `${d.facultyName} declined your continuation request${d.reason ? ` — ${d.reason}` : '.'} You've been returned to the normal application flow.`);

registerSimple('carry-forward.member-dropped',
  d => `Not carried forward: ${d.projectTitle}`,
  d => `"${d.projectTitle}" was carried forward into ${d.termLabel} without you — you weren't eligible (${d.reason}). You can still join a group through the normal application flow.`);

// ---------------------------------------------------------------------------
// P8 — notification system: deadline reminders
// ---------------------------------------------------------------------------
// digest.daily and digestService.ts were removed by the billing-lockout-export redesign — email
// is immediate or off, never batched (Resend-thrifty channel policy, channelPolicy.ts).

registerSimple('reminder.deadline',
  d => `Deadline reminder: ${d.componentName}`,
  d => `You haven't submitted "${d.componentName}" yet. The window closes ${formatDateTime(d.deadline)}. Submit from your dashboard before it closes.`);

// ---------------------------------------------------------------------------
// M4 — billing/subscription templates. The failure-path templates are
// time-critical (2-day grace period, MD4) — SystemConfig must never route
// them through digest mode, or the warning can arrive after access is
// already suspended. Enforced by the caller (webhookService.ts /
// gracePeriodJob), not by the template itself.
// ---------------------------------------------------------------------------

// MD11: our own itemized invoice, always linked — never rely on Razorpay's own receipt.
// A dedicated (non-simple) template so the HTML body can carry a real link to invoiceUrl;
// registerSimple's escapeHtml-everything body can't express an <a href>.
registerTemplate('billing.payment-succeeded', (d) => {
  const subject = `Payment received — invoice ${d.invoiceNumber}`;
  const invoiceUrl = d.invoiceUrl ? String(d.invoiceUrl) : undefined;
  const text = `We've received your payment of ${d.amount}. Invoice ${d.invoiceNumber}${invoiceUrl ? ` (${invoiceUrl})` : ''} is on your billing page. Your next billing date is ${formatDateTime(d.nextBillingDate)}.`;
  const invoiceLine = invoiceUrl
    ? `Invoice <a href="${escapeHtml(invoiceUrl)}">${escapeHtml(d.invoiceNumber)}</a> is attached to your billing page.`
    : `Invoice ${escapeHtml(d.invoiceNumber)} is attached to your billing page.`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>We've received your payment of ${escapeHtml(d.amount)}. ${invoiceLine}</p>`
      + `<p>Your next billing date is ${escapeHtml(formatDateTime(d.nextBillingDate))}.</p>`
      ,
    }),
  };
});

registerTemplate('billing.payment-failed', (d) => {
  const graceEnds = formatDate(d.graceEndsAt) || `${d.graceDays ?? 2} days`;
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = 'Action needed: payment failed';
  const text =
    `Your scheduled payment of ${d.amount} could not be processed. Full portal access continues until ${graceEnds}. `
    + `Pay from the billing page${billingUrl ? ` (${billingUrl})` : ''} to keep access uninterrupted. `
    + `If the payment is still unresolved after this date, access is locked. We then keep academic data for one month. Restore after lockout is only through an approved ColabHub payment link.`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Your scheduled payment of ${escapeHtml(d.amount)} could not be processed. Full portal access continues until <strong>${escapeHtml(graceEnds)}</strong>.</p>`
      + `<p>Pay from the billing page to keep access uninterrupted.</p>`
      + billingLinkHtml(billingUrl, 'Open billing')
      + `<p>If the payment is still unresolved after this date, access is locked. We then keep academic data for one month. Restore after lockout is only through an approved ColabHub payment link.</p>`
      ,
    }),
  };
});

registerTemplate('billing.suspended', (d) => {
  const retention = formatDate(d.retentionEndsAt) || 'one month from today';
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = 'Institute access locked — payment overdue';
  const text =
    `Portal access for your institute is locked after ${d.graceDays ?? 2} days of an unresolved payment failure. `
    + `For seven days you can request restore or a data export from the billing page. ColabHub must approve those requests. `
    + `We keep academic data until ${retention}. After that date academic data is removed and cannot be restored. Invoices stay on file.`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Portal access for your institute is locked after ${escapeHtml(d.graceDays ?? 2)} days of an unresolved payment failure.</p>`
      + `<p>For seven days you can request restore or a data export from the billing page. ColabHub must approve those requests. We keep academic data until <strong>${escapeHtml(retention)}</strong>.</p>`
      + billingLinkHtml(billingUrl, 'Open billing')
      + `<p>After that date academic data is removed and cannot be restored. Invoices stay on file.</p>`
      ,
    }),
  };
});

registerSimple('billing.reactivated',
  () => `Institute access restored`,
  d => `Your payment succeeded and full access has been restored. Your next billing date is ${formatDateTime(d.nextBillingDate)}.`);

registerSimple('billing.subscription-completed',
  () => `Subscription cycle limit reached`,
  () => `Your institute's billing subscription has reached its cycle limit and will not auto-renew further. Contact support to set up continued billing.`);

registerSimple('billing.subscription-continued',
  () => `Your ColabHub subscription will continue`,
  d => `A payment method is on file. You will not be charged today. The next plan charge is ${formatDateTime(d.nextBillingDate)}.`);

registerSimple('billing.access-ending-soon',
  d => `Access to ${d.instituteName ?? 'your institute'} ends soon`,
  d => `This institute's subscription is set to end on ${formatDate(d.endDate) || formatDateTime(d.endDate)}. You keep full access until then. After that date the portal is locked.`);

registerSimple('billing.resume-requested',
  d => `Resume requested — ${d.instituteName}`,
  d => `${d.pocName || 'An institute admin'} asked to restore billing for ${d.instituteName}. Review the request on Institute Enrolments.`);

registerSimple('billing.export-requested',
  d => `Data export requested — ${d.instituteName}`,
  d => `${d.pocName || 'An institute admin'} asked for export access for ${d.instituteName}. Review the request on Institute Enrolments.`);

// MD17–MD20: tier-change lifecycle.
registerSimple('billing.plan-change-requested',
  d => `Upgrade requested — ${d.instituteName ?? 'an institute'}`,
  d => `${d.pocName || 'An institute admin'} requested an upgrade to the Institution plan${d.note ? ` — "${d.note}"` : ''}. Set a price and approve it on Institute Enrolments.`);

registerSimple('billing.plan-change-approved',
  () => `Your Institution upgrade is ready`,
  d => `Your upgrade to the Institution plan has been priced at ${d.amount}. Open Billing to authorize the new payment mandate — the switch takes effect ${d.effect === 'immediate' ? 'as soon as you authorize it' : `at your next renewal (${formatDate(d.nextBillingDate)})`}.`);

registerSimple('billing.plan-changed',
  d => `You're now on the ${d.targetPlan === 'institution' ? 'Institution' : 'Standard'} plan`,
  d => `Your subscription is now the ${d.targetPlan === 'institution' ? 'Institution' : 'Standard'} plan. Your next billing date is ${formatDateTime(d.nextBillingDate)}${d.amount ? ` and the recurring amount is ${d.amount}` : ''}.`);

registerSimple('billing.plan-change-aborted',
  () => `Your plan change did not go through`,
  d => `The scheduled change to the ${d.targetPlan === 'institution' ? 'Institution' : 'Standard'} plan was cancelled${d.reason ? ` — ${d.reason}` : ''}. Your current plan continues unchanged. You can start the change again from Billing.`);

registerSimple('billing.plan-downgraded-over-seats',
  () => `Downgrade complete — seat limit exceeded`,
  d => `Your plan is now Standard, but this institute has ${d.currentSeats} active users against the ${d.cap} Standard limit. You cannot add users until you reduce headcount or upgrade back to Institution. Existing users are unaffected.`);

registerTemplate('billing.subscription-cancelled', (d) => {
  const retention = formatDate(d.retentionEndsAt);
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = 'Your ColabHub subscription has ended';
  const retainLine = retention
    ? `We keep academic data until ${retention}. Restore and export after lockout are only available if ColabHub approves a request. After that date academic data is removed and cannot be restored.`
    : `We keep academic data for one month. Restore and export after lockout are only available if ColabHub approves a request. After that window, that data is removed and cannot be restored.`;
  const text =
    `Your ColabHub subscription has ended and portal access for this institute is locked. ${retainLine} Invoices stay on file.`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Your ColabHub subscription has ended and portal access for this institute is locked.</p>`
      + `<p>${escapeHtml(retainLine)}</p>`
      + billingLinkHtml(billingUrl, 'Open billing')
      + `<p>Invoices stay on file.</p>`
      ,
    }),
  };
});

registerSimple('billing.dns-unverified-ending',
  () => `Subscription will not renew — domain verification incomplete`,
  d => `Your first billing cycle was paid and is not refundable. Domain (DNS) verification is still incomplete, so this subscription will not renew. You can finish DNS setup until ${formatDateTime(d.endDate) || 'the end of the paid cycle'}. After that date, access is withdrawn. Completing verification before then unlocks the portal for the rest of this paid cycle.`);

registerSimple('billing.payment-method-removed',
  () => `Payment method removed — access continues until period end`,
  d => `The payment method on this subscription is no longer available, so the subscription will not renew. You keep access until ${formatDateTime(d.endDate) || 'the end of the cycle already paid'}. After that date, access is withdrawn. This is not a refund of the current cycle.`);

registerTemplate('billing.access-revoked-dns', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const retention = formatDate(d.retentionEndsAt);
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = `Access to ColabHub has ended — ${institute}`;
  const retainLine = retention
    ? `We keep any data already collected until ${retention}. Restore and export are only available if ColabHub approves a request. After that, academic data is removed and cannot be restored.`
    : `We keep any data already collected for one month. Restore and export are only available if ColabHub approves a request. After that, academic data is removed and cannot be restored.`;
  const text =
    `Dear ${name},\n\n`
    + `Thank you for starting with ColabHub for ${institute}.\n\n`
    + `Your first billing cycle was paid. Completing domain (DNS) verification was required to unlock the portal. That step was not finished by the end of the paid cycle, so the subscription has now ended and access is locked.\n\n`
    + `The amount already paid is not refundable. A successful payment shows intent to take that first cycle; DNS verification is an onboarding obligation, not a condition that reverses a completed charge. Please see our Refund Policy for the full terms.\n\n`
    + `${retainLine}${billingUrl ? ` Billing: ${billingUrl}` : ''}\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>Thank you for starting with ColabHub for <strong>${escapeHtml(institute)}</strong>.</p>`
      + `<p>Your first billing cycle was paid. Completing domain (DNS) verification was required to unlock the portal. That step was not finished by the end of the paid cycle, so the subscription has now ended and access is locked.</p>`
      + `<p>The amount already paid is not refundable. A successful payment shows intent to take that first cycle; DNS verification is an onboarding obligation, not a condition that reverses a completed charge. Please see our Refund Policy for the full terms.</p>`
      + `<p>${escapeHtml(retainLine)}</p>`
      + billingLinkHtml(billingUrl, 'Open billing')
      + `<p>The ColabHub team</p>`
      ,
    }),
  };
});

registerTemplate('billing.access-revoked-payment-method', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const retention = formatDate(d.retentionEndsAt);
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = `Access to ColabHub has ended — ${institute}`;
  const retainLine = retention
    ? `We keep academic data until ${retention}. Restore and export are only available if ColabHub approves a request. After that date academic data is removed and cannot be restored.`
    : `We keep academic data for one month. Restore and export are only available if ColabHub approves a request. After that window, academic data is removed and cannot be restored.`;
  const text =
    `Dear ${name},\n\n`
    + `Your ColabHub subscription for ${institute} has ended. The payment method on file was no longer available, so the subscription could not renew. Access is now locked.\n\n`
    + `The cycle already paid is not refunded. ${retainLine}${billingUrl ? ` Billing: ${billingUrl}` : ''}\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>Your ColabHub subscription for <strong>${escapeHtml(institute)}</strong> has ended. The payment method on file was no longer available, so the subscription could not renew. Access is now locked.</p>`
      + `<p>The cycle already paid is not refunded. ${escapeHtml(retainLine)}</p>`
      + billingLinkHtml(billingUrl, 'Open billing')
      + `<p>The ColabHub team</p>`
      ,
    }),
  };
});

registerTemplate('billing.upcoming-renewal', (d) => {
  const when = formatDate(d.nextBillingDate) || formatDateTime(d.nextBillingDate);
  const billingUrl = d.billingUrl ? String(d.billingUrl) : '';
  const subject = `Upcoming ColabHub renewal on ${when || 'your next billing date'}`;
  const text =
    `Your ColabHub subscription renews on ${when || 'the next billing date'} for ${d.amount}. `
    + `No action is needed if your payment method is current. You can review billing details${billingUrl ? ` at ${billingUrl}` : ' on the billing page'}.`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Your ColabHub subscription renews on <strong>${escapeHtml(when || 'the next billing date')}</strong> for ${escapeHtml(d.amount)}.</p>`
      + `<p>No action is needed if your payment method is current.</p>`
      + billingLinkHtml(billingUrl, 'Review billing')
      ,
    }),
  };
});

registerTemplate('billing.data-purged', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const subject = `Academic data removed — ${institute}`;
  const text =
    `Dear ${name},\n\n`
    + `The one-month retention window for ${institute} has ended. Academic data for this institute has been removed and cannot be restored. Issued invoices remain on file.\n\n`
    + `A new enrollment would start fresh. Write to support@colabhub.in if you want to subscribe again.\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>The one-month retention window for <strong>${escapeHtml(institute)}</strong> has ended. Academic data for this institute has been removed and cannot be restored. Issued invoices remain on file.</p>`
      + `<p>A new enrollment would start fresh. Write to <a href="mailto:support@colabhub.in">support@colabhub.in</a> if you want to subscribe again.</p>`
      + `<p>The ColabHub team</p>`
      ,
    }),
  };
});

registerTemplate('billing.resume-link', (d) => {
  const name = String(d.pocName || '').trim() || 'there';
  const institute = String(d.instituteName || 'your institution');
  const resumeUrl = String(d.resumeUrl || '');
  const expires = formatDate(d.expiresAt) || formatDateTime(d.expiresAt);
  const subject = `Resume ColabHub billing — ${institute}`;
  const text =
    `Dear ${name},\n\n`
    + `Use this link to set up payment and restore access for ${institute}: ${resumeUrl}\n\n`
    + `This link expires on ${expires || 'its expiry date'}. Paying restores the same institute and the academic data still on file.\n\n`
    + `The ColabHub team`;
  return {
    subject,
    text,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Dear ${escapeHtml(name)},</p>`
      + `<p>Use this link to set up payment and restore access for <strong>${escapeHtml(institute)}</strong>.</p>`
      + billingLinkHtml(resumeUrl, 'Resume payment')
      + `<p>This link expires on ${escapeHtml(expires || 'its expiry date')}. Paying restores the same institute and the academic data still on file.</p>`
      + `<p>The ColabHub team</p>`
      ,
    }),
  };
});

// ---------------------------------------------------------------------------
// M2 — self-serve/admin-mediated enrollment templates.
// ---------------------------------------------------------------------------

/** MD10: onboarding-form POC email verification. Not a "simple" template — a raw 6-digit code
 * benefits from monospaced/large rendering, which escapeHtml-wrapped plain text can't give it. */
registerTemplate('onboarding.email-otp', (d) => {
  const code = String(d.code ?? '');
  const subject = 'Your ColabHub verification code';
  return {
    subject,
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Your verification code is:</p>`
      + `<p style="font-size:28px;font-weight:700;letter-spacing:0.1em;margin:12px 0">${escapeHtml(code)}</p>`
      + `<p style="color:#666">It expires in 10 minutes. If you didn't request this, you can ignore it.</p>`
      ,
    }),
  };
});

/**
 * M2: fired the moment /onboarding/:token/submit succeeds, self-serve only. The wizard has no
 * per-step URL and no draft persistence — a tab closed, a browser-back gesture, or a lost
 * session between submitting and finishing payment would otherwise leave the point of contact
 * with no way back to their own submission except contacting support. This is that way back:
 * the same token URL every other stage of the flow already resolves correctly against
 * (checkout if unpaid, DNS challenge if paid, "already set up" if done) — sent once, not
 * repeated on every later stage transition.
 */
registerTemplate('enrollment.resume-link', (d) => {
  const link = String(d.link ?? '');
  const name = d.instituteName ? String(d.instituteName) : 'your institution';
  const subject = 'Your ColabHub enrollment link — save this';
  return {
    subject,
    text: `We've received your enrollment details for ${name}. Bookmark this link to pick up right where you left off, whether that's payment or verification: ${link}`,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>We've received your enrollment details for <strong>${escapeHtml(name)}</strong>.</p>`
      + `<p><a href="${escapeHtml(link)}">Continue your enrollment</a> — save this email, it's the way back if you close this tab before you're done.</p>`
      ,
    }),
  };
});

/** MD3: fired once the frozen-pending-dns -> active transition completes (DNS ownership
 * verified) — deliberately distinct from billing.payment-succeeded (fires earlier, at payment). */
registerSimple('enrollment.welcome',
  d => `${d.instituteName ?? 'Your institute'} is live on ColabHub`,
  () => `Domain ownership verified — your institute is fully active. Sign in to start adding term plans, uploading eligibility, and inviting your team.`);

/** MD3: Institution-tier "set price and approve" — emails the same enrollmentToken URL used
 * throughout onboarding, now resolving to a payment step instead of a review-pending screen. */
registerTemplate('enrollment.payment-link', (d) => {
  const link = String(d.link ?? '');
  const amount = String(d.amount ?? '');
  const subject = `${d.instituteName ?? 'Your institute'} — payment link ready`;
  return {
    subject,
    text: `Your Institution-tier plan is priced at ${amount}/month. Complete payment to unlock your institute: ${link}`,
    html: renderBrandedEmail({ heading: subject, instituteName: instituteOf(d), contentHtml:
        ''
      + `<p>Your Institution-tier plan is priced at <strong>${escapeHtml(amount)}/month</strong>.</p>`
      + `<p><a href="${escapeHtml(link)}">Complete payment to unlock your institute</a>.</p>`
      ,
    }),
  };
});

// ---------------------------------------------------------------------------
// Window lifecycle (Batch 2, point 4) — a track's proposal/application/
// submission/assessment window opening or closing, fanned out by
// windowTransitionNotifyService to that window's applicable audience only.
// ---------------------------------------------------------------------------

registerSimple('window.opened',
  d => d.reopened === 'true'
    ? `${d.trackLabel}: ${d.phaseLabel} window has reopened`
    : `${d.trackLabel}: ${d.phaseLabel} window is open`,
  d => `The ${d.phaseLabel} window for ${d.trackLabel} `
    + (d.reopened === 'true' ? 'has reopened and is accepting entries again' : 'is now open')
    + (d.closesAt ? `, closing ${formatDateTime(d.closesAt)}` : '')
    + `.`);

registerSimple('window.closed',
  d => `${d.trackLabel}: ${d.phaseLabel} window has closed`,
  d => `The ${d.phaseLabel} window for ${d.trackLabel} closed`
    + (d.closedAt ? ` on ${formatDateTime(d.closedAt)}` : '')
    + `. Contact your coordinator or administrator if you need assistance.`);

registerSimple('window.reschedule',
  d => d.extended === 'true'
    ? `${d.trackLabel}: ${d.phaseLabel} window extended`
    : `${d.trackLabel}: ${d.phaseLabel} deadline moved earlier`,
  d => `The ${d.phaseLabel} window for ${d.trackLabel} now closes `
    + `${formatDateTime(d.newEndAt)}`
    + (d.previousEndAt ? ` (was ${formatDateTime(d.previousEndAt)})` : '')
    + `.`);

// ---------------------------------------------------------------------------
// Account lifecycle (Batch 2, point 12) — sent once, when a user finishes the
// onboarding wizard (name set for the first time).
// ---------------------------------------------------------------------------

registerSimple('user.onboarding-complete',
  d => `Your ${d.instituteName ?? 'ColabHub'} account is ready`,
  d => `Hi ${d.name ?? 'there'}, your ${d.instituteName ? `${d.instituteName} ` : ''}account setup is complete. `
    + `You're all set — sign in any time to pick up where you left off.`);
